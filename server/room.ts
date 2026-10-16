// ── Adaptador Colyseus (Fase 4b). ───────────────────────────────────────────
// A camada FINA sobre o Arena: liga sockets a chamadas de orquestração e
// emissões do Arena a broadcasts. Nenhuma regra de jogo nem timing de rodada
// mora aqui — tudo isso é do Arena (que tem testes). O room cuida só de:
//   • lobby: aceitar entradas, atribuir assentos, iniciar a partida;
//   • rotear mensagens do cliente (ação/pronto/iniciar) para o assento certo;
//   • reconexão: bot assume ao cair, humano retoma o assento ao voltar.

import { randomInt } from 'node:crypto';
import { Room, ServerError, type Client } from 'colyseus';
import { Arena, type ArenaHooks, type Clock, type SeatInit } from './arena.js';
import { hostSeat, roomCode, sanitizeJoin, versionMismatch } from './lobby.js';
import { dataFingerprint, loadConfig } from '../src/core/data.js';
import { C2S, ERR_VERSION, S2C, type LobbyState } from './protocol.js';

// Pacing de orquestração do servidor (não é balance — não vai no config de jogo).
const SUMMARY_SECONDS = 4;
const BATTLE_WINDOW_CAP_SECONDS = 25;
const RECONNECT_SECONDS = 30;

/** O que chegou no canal de ação: só o envelope é tipado aqui — o conteúdo é
 *  conferido pelo parseAction do core. */
type ActionEnvelope = { action?: unknown } | null | undefined;

/** Conjunto (na presence) dos códigos de sala em uso, para não repetir. */
const CODES_KEY = 'arena:codes';

interface SeatSlot {
  accountId: string;
  displayName: string;
  client: Client | null; // cliente ocupando o assento (null = vazio no lobby ou caído)
  readyForNext: boolean; // pediu revanche (ou entrou já durante o lobby de revanche)
  /** caiu sem querer e a janela de reconexão está aberta: o assento é dele */
  awaiting: boolean;
}

export class ArenaRoom extends Room {
  maxClients = 4;

  private seed = 0;
  private started = false;
  private matchNonce = 0; // partidas já iniciadas nesta sala
  private arena: Arena | null = null;
  private seats: (SeatSlot | null)[] = [null, null, null, null];
  private seatOfSession = new Map<string, number>();

  async onCreate(options: { seed?: number } = {}): Promise<void> {
    this.seed = options.seed ?? (Date.now() & 0x7fffffff);
    // O código da sala É o roomId: 4 letras para ler em voz alta (protocol.ts).
    // O Colyseus aceita trocar o id aqui, antes de anunciar a sala.
    const used = new Set(await this.presence.smembers(CODES_KEY));
    this.roomId = roomCode((n) => randomInt(n), used);
    await this.presence.sadd(CODES_KEY, this.roomId);

    this.onMessage(C2S.action, (client, msg: ActionEnvelope) => {
      const seat = this.seatOfSession.get(client.sessionId);
      // `msg?.`: um `send('action')` sem corpo chegava como undefined e o
      // `msg.action` derrubava o PROCESSO — todas as salas de uma vez.
      if (seat !== undefined && this.arena) this.arena.action(seat, msg?.action);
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
      // Volta ao lobby (não reinicia): a próxima partida começa quando o
      // anfitrião tocar Iniciar (ou a sala encher), igual à primeira. `started`
      // só é falso se outro jogador já trouxe a sala de volta — aí só rebroadcast.
      if (this.started) this.returnToLobby();
      else this.broadcastLobby();
    });
  }

  /**
   * Porta da sala: cliente e servidor precisam estar na MESMA versão (contrato
   * de fio + dados de jogo). Com versões diferentes os dois simulariam regras
   * diferentes sem erro nenhum — foi o que aconteceu quando o servidor no ar
   * rodava thresholds antigos. Recusar aqui vira uma mensagem clara na tela do
   * jogador (com o botão de recarregar), em vez de um bug fantasma.
   */
  onAuth(_client: Client, options: unknown): boolean {
    const erro = versionMismatch(options, dataFingerprint());
    if (erro) throw new ServerError(ERR_VERSION, erro);
    return true;
  }

  onJoin(client: Client, options: unknown): void {
    // Assento livre = nunca ocupado OU abandonado (o dono saiu / caiu de vez).
    // Quem caiu e ainda pode voltar (`awaiting`) segura o lugar: sem isso, quem
    // entrasse pelo código tomava o assento de quem foi ao WhatsApp mandá-lo.
    const seatId = this.seats.findIndex((s) => s === null || (s.client === null && !s.awaiting));
    if (seatId === -1) {
      client.leave();
      return;
    }
    this.seats[seatId] = {
      ...sanitizeJoin(options, client.sessionId, seatId),
      client,
      // Quem entra durante um lobby de revanche veio para jogar: já conta como
      // pronto, senão travaria o auto-início de todo mundo esperando um botão
      // que só o pódio mostra.
      readyForNext: this.matchNonce > 0,
      awaiting: false,
    };
    this.seatOfSession.set(client.sessionId, seatId);
    client.send(S2C.seat, { seatId });
    this.broadcastLobby();
    // Auto-início só quando a sala enche de humanos (vale para o lobby inicial e
    // o de revanche). Fora disso, quem inicia é o anfitrião pelo botão.
    if (this.clients.length >= this.maxClients) this.startMatch();
  }

  async onLeave(client: Client, consented?: boolean): Promise<void> {
    const seatId = this.seatOfSession.get(client.sessionId);
    if (seatId === undefined) return;
    this.seatOfSession.delete(client.sessionId);
    const slot = this.seats[seatId];
    if (slot) slot.client = null;
    // Em partida, o bot assume o assento já (volta ao humano se ele voltar).
    this.arena?.setConnected(seatId, false);

    // Saída intencional: não espera reconexão.
    if (consented) {
      this.release(seatId);
      return;
    }

    // Queda — em partida OU no lobby: o lugar fica guardado pela janela de
    // reconexão. No lobby importa tanto quanto: o caso clássico é trocar de app
    // para mandar o código no WhatsApp, e o celular derruba o socket.
    if (slot) slot.awaiting = true;
    this.broadcastLobby();
    try {
      const back = await this.allowReconnection(client, RECONNECT_SECONDS);
      const atual = this.seats[seatId];
      if (atual) {
        atual.client = back;
        atual.awaiting = false;
      }
      this.seatOfSession.set(back.sessionId, seatId);
      back.send(S2C.seat, { seatId });
      // A espera acima é longa: a partida pode ter começado, acabado ou voltado
      // ao lobby nesse meio-tempo — por isso a arena é lida de novo aqui.
      const arena = this.arena;
      if (arena) {
        arena.setConnected(seatId, true); // reenvia a visão atual e volta ao humano
        // Quem volta precisa saber ONDE a partida está: a fase com o tempo que
        // falta, a rodada em replay (o cliente descarta se já a tocou) e o
        // ready-up da prep. Sem isso, a tela ficava presa no que viu antes de cair.
        const info = arena.phaseInfo();
        back.send(S2C.phase, info);
        if (info.phase === 'battle' && arena.lastRound) back.send(S2C.round, arena.lastRound);
        if (info.phase === 'prep') back.send(S2C.ready, arena.readyState());
      }
      this.broadcastLobby();
    } catch {
      // Reconexão expirou: o dono não volta.
      const atual = this.seats[seatId];
      if (atual) atual.awaiting = false;
      this.release(seatId);
    }
  }

  /** O dono do assento não volta: no lobby o lugar fica livre; em partida, o bot
   *  fica com ele até o fim (e a arena para de contá-lo como plateia). */
  private release(seatId: number): void {
    if (this.started && this.arena) this.arena.abandon(seatId);
    else this.seats[seatId] = null;
    this.broadcastLobby();
  }

  /** Sala descartada (o Colyseus faz isso quando o último cliente sai). */
  async onDispose(): Promise<void> {
    this.arena?.dispose();
    this.arena = null;
    await this.presence.srem(CODES_KEY, this.roomId); // o código volta a ficar livre
  }

  /**
   * Rede de segurança: com este método definido, o Colyseus passa a capturar o
   * que escapar de handlers de mensagem, do relógio da sala e dos ciclos de vida
   * — sem ele, um throw num handler subia até o socket e derrubava o processo.
   * A recusa de versão no onAuth passa por aqui também, mas é esperada.
   */
  onUncaughtException(err: Error & { cause?: unknown }, methodName: string): void {
    if (err.cause instanceof ServerError && err.cause.code === ERR_VERSION) return;
    console.error(`[sala ${this.roomId}] erro em ${methodName}:`, err.cause ?? err);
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
      clock: this.roomClock(),
      hooks: this.hooks(),
      prepSeconds: cfg.prep.seconds,
      summarySeconds: SUMMARY_SECONDS,
      battleWindowCapSeconds: BATTLE_WINDOW_CAP_SECONDS,
    });
    this.broadcastLobby();
    // Assento com dono mas sem cliente: quem caiu e pode voltar (o bot joga
    // enquanto isso) ou quem já tinha ido de vez numa partida anterior (bot até
    // o fim). Sem isso o assento contava como humano presente, e a preparação
    // esperava o prazo inteiro por ninguém.
    this.seats.forEach((s, i) => {
      if (!s || s.client) return;
      this.arena!.setConnected(i, false);
      if (!s.awaiting) this.arena!.abandon(i);
    });
    this.arena.start();
  }

  /**
   * Relógio de produção: o da PRÓPRIA sala, e não o setTimeout global. O da
   * sala é zerado quando ela é descartada (a partida não segue rodando sem
   * ninguém) e passa pelo onUncaughtException (um erro na resolução da rodada
   * não derruba o processo). Granularidade de ~50 ms (o tique da sala), que
   * sobra para timers de segundos.
   */
  private roomClock(): Clock {
    return {
      setTimeout: (fn, ms) => this.clock.setTimeout(fn, ms),
      clearTimeout: (h) => (h as { clear(): void }).clear(),
      time: () => Date.now(),
    };
  }

  private hooks(): ArenaHooks {
    return {
      onView: (seatId, view) => this.seats[seatId]?.client?.send(S2C.view, view),
      onRoundResult: (result) => this.broadcast(S2C.round, result),
      onPhase: (info) => this.broadcast(S2C.phase, info),
      onReject: (seatId, message) => this.seats[seatId]?.client?.send(S2C.reject, { message }),
      onReady: (ready, humans) => this.broadcast(S2C.ready, { ready, humans }),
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
