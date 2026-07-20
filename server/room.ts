// ── Adaptador Colyseus (Fase 4b). ───────────────────────────────────────────
// A camada FINA sobre o Arena: liga sockets a chamadas de orquestração e
// emissões do Arena a broadcasts. Nenhuma regra de jogo nem timing de rodada
// mora aqui — tudo isso é do Arena (que tem testes). O room cuida só de:
//   • lobby: aceitar entradas, atribuir assentos, iniciar a partida;
//   • rotear mensagens do cliente (ação/pronto/iniciar) para o assento certo;
//   • reconexão: bot assume ao cair, humano retoma o assento ao voltar.

import { Room, type Client } from 'colyseus';
import { Arena, type ArenaHooks, type SeatInit } from './arena.js';
import { loadConfig } from '../src/core/data.js';
import { C2S, S2C, type ActionMsg, type JoinOptions, type LobbyState } from './protocol.js';

// Pacing de orquestração do servidor (não é balance — não vai no config de jogo).
const SUMMARY_SECONDS = 4;
const BATTLE_WINDOW_CAP_SECONDS = 25;
const RECONNECT_SECONDS = 30;

// Relógio de produção: envolve o setTimeout global (o Arena usa um relógio
// injetado para ser testável sem tempo real).
const REAL_CLOCK = {
  setTimeout: (fn: () => void, ms: number): unknown => setTimeout(fn, ms),
  clearTimeout: (h: unknown): void => clearTimeout(h as ReturnType<typeof setTimeout>),
};

interface SeatSlot {
  accountId: string;
  displayName: string;
  client: Client | null; // cliente ocupando o assento (null = vazio no lobby ou caído)
}

export class ArenaRoom extends Room {
  maxClients = 4;

  private seed = 0;
  private started = false;
  private arena: Arena | null = null;
  private seats: (SeatSlot | null)[] = [null, null, null, null];
  private seatOfSession = new Map<string, number>();

  onCreate(options: { seed?: number } = {}): void {
    this.seed = options.seed ?? (Date.now() & 0x7fffffff);

    this.onMessage(C2S.action, (client, msg: ActionMsg) => {
      const seat = this.seatOfSession.get(client.sessionId);
      if (seat !== undefined && this.arena) this.arena.action(seat, msg.action);
    });
    this.onMessage(C2S.ready, (client) => {
      const seat = this.seatOfSession.get(client.sessionId);
      if (seat !== undefined && this.arena) this.arena.setReady(seat);
    });
    this.onMessage(C2S.start, (client) => {
      // Só o host (assento 0) inicia cedo; assentos vazios viram bots.
      if (this.seatOfSession.get(client.sessionId) === 0) this.startMatch();
    });
  }

  onJoin(client: Client, options: JoinOptions): void {
    const seatId = this.seats.findIndex((s) => s === null);
    if (seatId === -1) {
      client.leave();
      return;
    }
    this.seats[seatId] = {
      accountId: options?.accountId || `guest-${client.sessionId}`,
      displayName: (options?.displayName ?? '').trim() || `Jogador ${seatId + 1}`,
      client,
    };
    this.seatOfSession.set(client.sessionId, seatId);
    client.send(S2C.seat, { seatId });
    this.broadcastLobby();
    // Auto-início quando a sala enche de humanos.
    if (this.clients.length >= this.maxClients) this.startMatch();
  }

  async onLeave(client: Client, consented?: boolean): Promise<void> {
    const seatId = this.seatOfSession.get(client.sessionId);
    if (seatId === undefined) return;

    // Antes de começar: o assento simplesmente volta a ficar livre.
    if (!this.started || !this.arena) {
      this.seats[seatId] = null;
      this.seatOfSession.delete(client.sessionId);
      this.broadcastLobby();
      return;
    }

    // Durante a partida: o bot assume o assento imediatamente.
    this.arena.setConnected(seatId, false);
    this.seatOfSession.delete(client.sessionId);
    this.broadcastLobby();

    // Saída intencional: não espera reconexão — o bot fica com o assento.
    if (consented) {
      const slot = this.seats[seatId];
      if (slot) slot.client = null;
      this.broadcastLobby();
      return;
    }

    // Queda: dá uma janela de reconexão antes de o bot ficar de vez.
    try {
      const back = await this.allowReconnection(client, RECONNECT_SECONDS);
      const slot = this.seats[seatId];
      if (slot) slot.client = back;
      this.seatOfSession.set(back.sessionId, seatId);
      back.send(S2C.seat, { seatId });
      this.arena.setConnected(seatId, true); // reenvia a visão atual e volta ao humano
      this.broadcastLobby();
    } catch {
      // Reconexão expirou: o bot fica com o assento até o fim.
      const slot = this.seats[seatId];
      if (slot) slot.client = null;
      this.broadcastLobby();
    }
  }

  private startMatch(): void {
    if (this.started) return;
    this.started = true;
    this.lock(); // trava novas entradas

    const seatInits: SeatInit[] = this.seats.map((s, i) =>
      s
        ? { accountId: s.accountId, displayName: s.displayName }
        : { accountId: null, displayName: `Bot ${i + 1}` }, // assento vazio = bot
    );

    const cfg = loadConfig();
    this.arena = new Arena({
      seed: this.seed,
      seats: seatInits,
      clock: REAL_CLOCK,
      hooks: this.hooks(),
      prepSeconds: cfg.prep.seconds,
      summarySeconds: SUMMARY_SECONDS,
      battleWindowCapSeconds: BATTLE_WINDOW_CAP_SECONDS,
    });
    this.broadcastLobby();
    this.arena.start();
  }

  private hooks(): ArenaHooks {
    return {
      onView: (seatId, view) => this.seats[seatId]?.client?.send(S2C.view, view),
      onRoundResult: (result) => this.broadcast(S2C.round, result),
      onPhase: (phase, round) => this.broadcast(S2C.phase, { phase, round }),
      onReject: (seatId, message) => this.seats[seatId]?.client?.send(S2C.reject, { message }),
    };
  }

  private broadcastLobby(): void {
    const players = this.arena?.match.state.players;
    const state: LobbyState = {
      code: this.roomId,
      started: this.started,
      seats: this.seats.map((s, i) => ({
        seatId: i,
        displayName: s?.displayName ?? `Bot ${i + 1}`,
        connected: !!s?.client,
        isBot: players ? players[i].isBot : !s,
      })),
    };
    this.broadcast(S2C.lobby, state);
  }
}
