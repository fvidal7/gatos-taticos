// ── Adaptador Colyseus (Fase 4b). ───────────────────────────────────────────
// A camada FINA sobre o Arena: liga sockets a chamadas de orquestração e
// emissões do Arena a broadcasts. Nenhuma regra de jogo nem timing de rodada
// mora aqui — tudo isso é do Arena (que tem testes). O room cuida só de:
//   • lobby: aceitar entradas, atribuir assentos, iniciar a partida;
//   • rotear mensagens do cliente (ação/pronto/iniciar) para o assento certo;
//   • reconexão: bot assume ao cair, humano retoma o assento ao voltar.

import { Room, ServerError, type Client } from 'colyseus';
import { Arena, type ArenaHooks, type Clock, type SeatInit } from './arena.js';
import { hostSeat, sanitizeJoin, versionMismatch } from './lobby.js';
import { dataFingerprint, loadConfig } from '../src/core/data.js';
import { C2S, ERR_VERSION, S2C, type LobbyState } from './protocol.js';

// Pacing de orquestração do servidor (não é balance — não vai no config de jogo).
const SUMMARY_SECONDS = 4;
const BATTLE_WINDOW_CAP_SECONDS = 25;
const RECONNECT_SECONDS = 30;

/** O que chegou no canal de ação: só o envelope é tipado aqui — o conteúdo é
 *  conferido pelo parseAction do core. */
type ActionEnvelope = { action?: unknown } | null | undefined;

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
    // O slot abandonado não é apagado no retorno ao lobby de propósito: uma
    // reconexão pendente ainda aponta para ele, e o nome de quem caiu continua
    // visível na sala até alguém assumir o lugar.
    const seatId = this.seats.findIndex((s) => s === null || s.client === null);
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

    // Fora de partida (lobby inicial ou de revanche): o assento volta a ficar
    // livre. A próxima partida segue esperando o anfitrião — nada a disparar aqui.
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
      this.arena.abandon(seatId);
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
    } catch {
      // Reconexão expirou: o bot fica com o assento até o fim.
      const slot = this.seats[seatId];
      if (slot) slot.client = null;
      this.arena?.abandon(seatId);
      this.broadcastLobby();
    }
  }

  /** Sala descartada (o Colyseus faz isso quando o último cliente sai). */
  onDispose(): void {
    this.arena?.dispose();
    this.arena = null;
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
    };
  }

  private hooks(): ArenaHooks {
    return {
      onView: (seatId, view) => this.seats[seatId]?.client?.send(S2C.view, view),
      onRoundResult: (result) => this.broadcast(S2C.round, result),
      onPhase: (phase, round) => this.broadcast(S2C.phase, { phase, round }),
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
