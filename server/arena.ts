// ── Orquestração de uma partida multiplayer (Fase 4b). ──────────────────────
// INDEPENDENTE de transporte — a mesma separação do projeto (sim/render), aqui
// como orquestração/rede. O Arena é dono do Match autoritativo, gerencia os
// assentos (humano/bot/desconectado), dirige o loop de rodadas por um RELÓGIO
// INJETADO e emite visões/resultados por callbacks. O adaptador Colyseus
// (room.ts) só liga sockets a isto; e os testes o dirigem com um relógio falso,
// sem esperar tempo real nem abrir socket.
//
// Regras do projeto preservadas: nenhuma lógica de jogo aqui (tudo vem do core
// via applyAction/resolveRound/viewFor); nenhum Math.random (o RNG mora no
// Match). O servidor é a única autoridade — o cliente manda ações, nunca estado.

import { createMatch, type Match } from '../src/core/match.js';
import { variedBot } from '../src/core/bot.js';
import { applyAction, type MatchAction } from '../src/core/actions.js';
import { viewFor, type MatchView } from '../src/core/view.js';
import type { RoundResult } from '../src/core/types.js';
import type { ArenaPhase } from './protocol.js';

export type { ArenaPhase };

/** Inicialização de um assento. `accountId === null` = assento de bot puro (não
 *  tem dono humano); do contrário é um convidado (identidade da §10). */
export interface SeatInit {
  accountId: string | null;
  displayName: string;
}

// Relógio injetável: produção usa o setTimeout global (envolvido em index.ts);
// testes usam um relógio falso que avança na mão (determinismo, sem tempo real).
export type TimerHandle = unknown;
export interface Clock {
  setTimeout(fn: () => void, ms: number): TimerHandle;
  clearTimeout(handle: TimerHandle): void;
}

export interface ArenaHooks {
  /** visão PRIVADA de um assento (loja/banco só do dono) — vai a quem o controla */
  onView(seatId: number, view: MatchView): void;
  /** resultado da rodada (com os BattleEvent[]) — vai a todos; boards já são públicos */
  onRoundResult(result: RoundResult): void;
  /** transição de fase da arena */
  onPhase(phase: ArenaPhase, round: number): void;
  /** ação recusada pelo core (fase errada, elixir insuficiente…) */
  onReject?(seatId: number, message: string): void;
  /** ready-up: quem já apertou Batalhar e quem esta prep ainda espera (o "1/2") */
  onReady?(ready: number[], humans: number[]): void;
}

export interface ArenaOptions {
  seed: number;
  seats: SeatInit[]; // exatamente 4
  clock: Clock;
  hooks: ArenaHooks;
  prepSeconds: number; // duração da preparação (regra de jogo: config.prep.seconds)
  summarySeconds: number; // exibição do resumo após o replay
  battleWindowCapSeconds: number; // teto do replay (evita esperas longas na cauda)
}

export class Arena {
  readonly match: Match;
  private phase: ArenaPhase = 'prep';
  private timer: TimerHandle | null = null;
  private readonly ready = new Set<number>();
  private readonly opts: ArenaOptions;

  constructor(opts: ArenaOptions) {
    if (opts.seats.length !== 4) throw new Error('Arena exige exatamente 4 assentos');
    this.opts = opts;
    this.match = createMatch(opts.seed, {
      nomes: opts.seats.map((s) => s.displayName),
      isBot: opts.seats.map((s) => s.accountId === null),
    });
  }

  /** Começa a partida na primeira preparação. */
  start(): void {
    this.enterPrep();
  }

  get currentPhase(): ArenaPhase {
    return this.phase;
  }

  /** Visão de um assento — usada pelo adaptador para responder um join/reconexão. */
  view(seatId: number): MatchView {
    return viewFor(this.match, seatId);
  }

  // ── Entradas do transporte ─────────────────────────────────────────────────

  /** Ação de um jogador. Quem valida a FASE é o core, não daqui: a loja segue
   *  comprável durante o playback (comprar/vender/rerolar/trancar aceitam
   *  ['prep','battle'] no actingPlayer) e só o tabuleiro é exclusivo da prep.
   *  Duplicar a regra aqui — como um `phase !== 'prep'` global — tirava do online
   *  a loja durante a batalha que o offline tem. Recusa = o throw do core. */
  action(seatId: number, action: MatchAction): void {
    try {
      applyAction(this.match, seatId, action);
    } catch (e) {
      this.reject(seatId, (e as Error).message);
      return;
    }
    // Ação válida pode ter mudado o board (público): rebroadcast a todos.
    this.broadcastViews();
  }

  /** Jogador pronto (pulou a preparação). Quando todos os humanos vivos estão
   *  prontos, a rodada resolve antes do timer — ninguém espera os bots. */
  setReady(seatId: number): void {
    if (this.phase !== 'prep') return;
    this.ready.add(seatId);
    // Conta ANTES do resolve: quem está olhando vê o 2/2 e só então a batalha.
    this.emitReady();
    if (this.allHumansReady()) this.resolve();
  }

  /** Conecta/desconecta um assento humano. Desconectado → o bot assume aquele
   *  assento (isBot=true) e joga como qualquer outro no resolveRound; reconectado
   *  → volta ao humano. Assento de bot puro ignora. */
  setConnected(seatId: number, connected: boolean): void {
    const p = this.match.state.players[seatId];
    if (!p) throw new Error(`Assento inexistente: ${seatId}`);
    if (this.opts.seats[seatId].accountId === null) return; // assento de bot puro
    p.isBot = !connected;
    if (!connected) this.ready.delete(seatId);
    else if (this.phase === 'prep' && p.alive) {
      this.opts.hooks.onView(seatId, this.view(seatId)); // reenvia o estado ao voltar
    }
    // Entrar/sair mexe no DENOMINADOR (humanSeats), não só no numerador: sem
    // reemitir, o contador de quem ficou travaria em "1/2" esperando um assento
    // que agora é bot.
    if (this.phase === 'prep') this.emitReady();
    // Uma saída pode ter destravado o resolve (o último humano faltante saiu).
    if (this.phase === 'prep' && this.allHumansReady()) this.resolve();
  }

  // ── Loop de rodadas ─────────────────────────────────────────────────────────

  private enterPrep(): void {
    this.phase = 'prep';
    this.ready.clear();
    this.broadcastViews();
    this.opts.hooks.onPhase('prep', this.match.state.round);
    this.emitReady(); // zera o contador da prep nova (0/N)
    this.arm(this.opts.prepSeconds * 1000, () => this.resolve());
  }

  private resolve(): void {
    if (this.phase !== 'prep') return;
    this.clearTimer();
    this.phase = 'battle';
    const result = this.match.resolveRound(variedBot); // bots (e assentos caídos) jogam aqui
    this.opts.hooks.onRoundResult(result);
    this.broadcastViews();
    this.opts.hooks.onPhase('battle', result.round);
    // A janela de replay toca em TODA rodada — inclusive na decisiva. Se a
    // partida acabou, ainda seguramos a fase 'battle' pela janela para o cliente
    // ver a última batalha; só então emitimos 'over'. Sem isso, prep→'over' no
    // mesmo tick fazia o cliente pular a batalha final direto para a classificação.
    const over = this.match.state.phase === 'over';
    this.arm(this.battleWindowMs(result), () => (over ? this.finish() : this.nextRound()));
  }

  private nextRound(): void {
    this.match.beginPrep(); // renda + loja nova (battle → prep)
    this.enterPrep();
  }

  private finish(): void {
    this.phase = 'over';
    this.clearTimer();
    this.opts.hooks.onPhase('over', this.match.state.round);
  }

  // ── Auxiliares ──────────────────────────────────────────────────────────────

  /** Assentos humanos ainda vivos (um desconectado vira bot e sai da conta). */
  private humanSeats(): number[] {
    return this.match.state.players.filter((p) => !p.isBot && p.alive).map((p) => p.id);
  }

  private allHumansReady(): boolean {
    const humans = this.humanSeats();
    return humans.length > 0 && humans.every((id) => this.ready.has(id));
  }

  /** Publica o ready-up (numerador e denominador). Filtra o numerador pelos
   *  esperados: um assento pronto que morreu/caiu não pode contar como "3/2". */
  private emitReady(): void {
    const humans = this.humanSeats();
    this.opts.hooks.onReady?.(humans.filter((id) => this.ready.has(id)), humans);
  }

  /** Janela de replay: o maior combate da rodada + o resumo, com teto. O cliente
   *  toca só a própria batalha; o teto apara a cauda (frenesi/partidas longas). */
  private battleWindowMs(result: RoundResult): number {
    const maxSeconds = result.battles.reduce((m, b) => Math.max(m, b.result.seconds), 0);
    const total = Math.min(maxSeconds + this.opts.summarySeconds, this.opts.battleWindowCapSeconds);
    return Math.max(total, this.opts.summarySeconds) * 1000;
  }

  private broadcastViews(): void {
    for (let id = 0; id < 4; id++) {
      if (this.opts.seats[id].accountId !== null) this.opts.hooks.onView(id, this.view(id));
    }
  }

  private reject(seatId: number, message: string): void {
    this.opts.hooks.onReject?.(seatId, message);
  }

  private arm(ms: number, fn: () => void): void {
    this.clearTimer();
    this.timer = this.opts.clock.setTimeout(fn, ms);
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      this.opts.clock.clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
