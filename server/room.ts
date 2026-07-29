// ── Adaptador Colyseus (Fase 4b). ───────────────────────────────────────────
// A camada FINA sobre o Arena: liga sockets a chamadas de orquestração e
// emissões do Arena a broadcasts. Nenhuma regra de jogo nem timing de rodada
// mora aqui — tudo isso é do Arena (que tem testes). O room cuida só de:
//   • lobby: aceitar entradas, atribuir assentos, iniciar a partida;
//   • rotear mensagens do cliente (ação/pronto/iniciar) para o assento certo;
//   • reconexão: bot assume ao cair, humano retoma o assento ao voltar.

import { Room, type Client } from 'colyseus';
import { Arena, type ArenaHooks, type SeatInit } from './arena.js';
import { allReadyForNext, hostSeat } from './lobby.js';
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
  readyForNext: boolean; // pediu revanche (ou entrou já durante o lobby de revanche)
}

export class ArenaRoom extends Room {
  maxClients = 4;

  private seed = 0;
  private started = false;
  private matchNonce = 0; // partidas já iniciadas nesta sala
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
      // Só o host inicia cedo; assentos vazios viram bots. Host é o MENOR
      // assento conectado (ver lobby.ts) — o criador da sala pode ter saído.
      if (this.seatOfSession.get(client.sessionId) === this.host()) this.startMatch();
    });
    this.onMessage(C2S.rematch, (client) => {
      const seat = this.seatOfSession.get(client.sessionId);
      if (seat === undefined) return;
      // Só depois do fim: uma revanche no meio da partida seria resetar o jogo
      // dos outros. O cliente só mostra o botão no pódio, mas o servidor é a
      // autoridade e não confia nisso.
      if (this.started && this.arena?.currentPhase !== 'over') return;
      const slot = this.seats[seat];
      if (slot) slot.readyForNext = true;
      if (this.started) this.returnToLobby();
      else {
        this.broadcastLobby();
        this.maybeStartNext();
      }
    });
  }

  onJoin(client: Client, options: JoinOptions): void {
    // Assento livre = nunca ocupado OU abandonado (o dono saiu / caiu de vez).
    // O slot abandonado não é apagado no retorno ao lobby de propósito: uma
    // reconexão pendente ainda aponta para ele, e o nome de quem caiu continua
    // visível na sala até alguém assumir o lugar.
    const seatId = this.seats.findIndex((s) => s === null || s.client === null);
    if (seatId === -1) {
      client.leave();
      return;
    }
    this.seats[seatId] = {
      accountId: options?.accountId || `guest-${client.sessionId}`,
      displayName: (options?.displayName ?? '').trim() || `Jogador ${seatId + 1}`,
      client,
      // Quem entra durante um lobby de revanche veio para jogar: já conta como
      // pronto, senão travaria o auto-início de todo mundo esperando um botão
      // que só o pódio mostra.
      readyForNext: this.matchNonce > 0,
    };
    this.seatOfSession.set(client.sessionId, seatId);
    client.send(S2C.seat, { seatId });
    this.broadcastLobby();
    // Auto-início quando a sala enche de humanos.
    if (this.clients.length >= this.maxClients) this.startMatch();
    else this.maybeStartNext();
  }

  async onLeave(client: Client, consented?: boolean): Promise<void> {
    const seatId = this.seatOfSession.get(client.sessionId);
    if (seatId === undefined) return;

    // Fora de partida (lobby inicial ou de revanche): o assento volta a ficar
    // livre. Pode ter sido o último que faltava — quem sobrou não deve esperar
    // por quem foi embora.
    if (!this.started || !this.arena) {
      this.seats[seatId] = null;
      this.seatOfSession.delete(client.sessionId);
      this.broadcastLobby();
      this.maybeStartNext();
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
      // `?.` porque a espera acima é longa: a partida pode ter acabado e a sala
      // voltado ao lobby nesse meio-tempo, e aí não há mais arena. (O TS acha
      // que `arena` segue não-nulo por causa da guarda lá em cima — a narrowing
      // não sobrevive ao await na prática, só no tipo.)
      this.arena?.setConnected(seatId, true); // reenvia a visão atual e volta ao humano
      this.broadcastLobby();
      this.maybeStartNext();
    } catch {
      // Reconexão expirou: o bot fica com o assento até o fim.
      const slot = this.seats[seatId];
      if (slot) slot.client = null;
      this.broadcastLobby();
    }
  }

  /**
   * Fim da partida → sala de volta ao lobby, MESMO código.
   *
   * É o conserto do "sala = partida": antes daqui o `lock()` do startMatch nunca
   * era desfeito e `started` nunca voltava a false, então a sala continuava viva
   * mas fechada — e jogar de novo exigia criar outra e redistribuir o código.
   */
  private returnToLobby(): void {
    this.started = false;
    this.arena = null;
    this.unlock(); // quem caiu/saiu pode voltar pelo mesmo código
    this.broadcastLobby();
    this.maybeStartNext();
  }

  /** Começa a revanche quando todo mundo que está na sala já voltou. Nunca vale
   *  para a 1ª partida — ver allReadyForNext em lobby.ts. */
  private maybeStartNext(): void {
    if (this.started || this.matchNonce === 0) return;
    const connected = this.seats.map((s) => !!s?.client);
    const ready = this.seats.map((s) => !!s?.readyForNext);
    if (allReadyForNext(connected, ready)) this.startMatch();
  }

  /** Assento que pode iniciar a partida (menor conectado). */
  private host(): number | null {
    return hostSeat(this.seats.map((s) => !!s?.client));
  }

  private startMatch(): void {
    if (this.started) return;
    this.started = true;
    // Seed nova a cada revanche: repetir a seed repetiria loja e modificador, e
    // a segunda partida seria a primeira de novo. A 1ª usa a seed da criação
    // (que onCreate aceita por opção, e os testes usam).
    if (this.matchNonce > 0) this.seed = (this.seed * 1664525 + 1013904223) & 0x7fffffff;
    this.matchNonce++;
    for (const s of this.seats) if (s) s.readyForNext = false;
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
      matchNonce: this.matchNonce,
      seats: this.seats.map((s, i) => ({
        seatId: i,
        displayName: s?.displayName ?? `Bot ${i + 1}`,
        connected: !!s?.client,
        isBot: players ? players[i].isBot : !s,
        readyForNext: !!s?.readyForNext,
      })),
    };
    this.broadcast(S2C.lobby, state);
  }
}
