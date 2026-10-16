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
import { applyAction, parseAction } from '../src/core/actions.js';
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

// Relógio injetável: produção usa o relógio da sala (room.ts); testes usam um
// relógio falso que avança na mão (determinismo, sem tempo real).
export type TimerHandle = unknown;
export interface Clock {
  setTimeout(fn: () => void, ms: number): TimerHandle;
  clearTimeout(handle: TimerHandle): void;
  /** agora, em ms (só diferenças importam: é para o "quanto falta") */
  time(): number;
}

/** Fase atual e quanto falta para ela virar (prep: o prazo; battle: a janela de
 *  replay) — o que o cliente precisa para contar o tempo certo, inclusive quem
 *  reconecta no meio. null em 'over' (não há próxima). */
export interface PhaseInfo {
  phase: ArenaPhase;
  round: number;
  msLeft: number | null;
}

export interface ArenaHooks {
  /** visão PRIVADA de um assento (loja/banco só do dono) — vai a quem o controla */
  onView(seatId: number, view: MatchView): void;
  /** resultado da rodada (com os BattleEvent[]) — vai a todos; boards já são públicos */
  onRoundResult(result: RoundResult): void;
  /** transição de fase da arena, com o tempo até a próxima */
  onPhase(info: PhaseInfo): void;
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
  /** quando o timer armado dispara (no relógio injetado); null sem timer */
  private deadline: number | null = null;
  private last: RoundResult | null = null;
  private readonly ready = new Set<number>();
  /** assentos humanos cujo dono não volta mais (saiu ou a reconexão expirou) */
  private readonly abandoned = new Set<number>();
  private disposed = false;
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

  /** Fase + tempo restante agora — para quem (re)entra no meio dela. */
  phaseInfo(): PhaseInfo {
    const msLeft =
      this.phase === 'over' || this.deadline === null ? null : Math.max(0, this.deadline - this.opts.clock.time());
    return { phase: this.phase, round: this.match.state.round, msLeft };
  }

  /** Última rodada resolvida (a que está em replay durante 'battle'). */
  get lastRound(): RoundResult | null {
    return this.last;
  }

  /** O ready-up atual: quem já apertou Batalhar e quem a prep espera. */
  readyState(): { ready: number[]; humans: number[] } {
    const humans = this.humanSeats();
    return { ready: humans.filter((id) => this.ready.has(id)), humans };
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
   *  a loja durante a batalha que o offline tem. Recusa = o throw do core.
   *
   *  `raw` é o que veio do fio, sem garantia de forma: o parseAction (core)
   *  confere o formato antes de qualquer regra. */
  action(seatId: number, raw: unknown): void {
    if (this.disposed) return;
    let notice: string | null;
    try {
      notice = applyAction(this.match, seatId, parseAction(raw));
    } catch (e) {
      this.reject(seatId, (e as Error).message);
      return;
    }
    // Ação válida pode ter mudado o board (público): rebroadcast a todos.
    this.broadcastViews();
    // Valeu com ressalva (comprou, mas a casa não recebeu): avisa pelo mesmo
    // canal da recusa — para o jogador é o mesmo toast.
    if (notice) this.reject(seatId, notice);
  }

  /** Jogador pronto (pulou a preparação). Quando todos os humanos vivos estão
   *  prontos, a rodada resolve antes do timer — ninguém espera os bots. */
  setReady(seatId: number): void {
    if (this.disposed || this.phase !== 'prep') return;
    this.ready.add(seatId);
    // Conta ANTES do resolve: quem está olhando vê o 2/2 e só então a batalha.
    this.emitReady();
    if (this.allHumansReady()) this.resolve();
  }

  /** Conecta/desconecta um assento humano. Desconectado → o bot assume aquele
   *  assento (isBot=true) e joga como qualquer outro no resolveRound; reconectado
   *  → volta ao humano. Assento de bot puro ignora. */
  setConnected(seatId: number, connected: boolean): void {
    if (this.disposed) return;
    const p = this.match.state.players[seatId];
    if (!p) throw new Error(`Assento inexistente: ${seatId}`);
    if (this.opts.seats[seatId].accountId === null) return; // assento de bot puro
    p.isBot = !connected;
    if (!connected) this.ready.delete(seatId);
    // reenvia o estado ao voltar, em qualquer fase (a fase e a rodada em
    // replay quem reenvia é o adaptador, que fala só com esse cliente)
    else this.opts.hooks.onView(seatId, this.view(seatId));
    // Entrar/sair mexe no DENOMINADOR (humanSeats), não só no numerador: sem
    // reemitir, o contador de quem ficou travaria em "1/2" esperando um assento
    // que agora é bot.
    if (this.phase === 'prep') this.emitReady();
    // Uma saída pode ter destravado o resolve (o último humano faltante saiu).
    if (this.phase === 'prep' && this.allHumansReady()) this.resolve();
  }

  /**
   * O dono do assento não volta mais: saiu de propósito ou a janela de
   * reconexão expirou. O bot segue jogando por ele (já assumiu no
   * setConnected), mas o assento deixa de contar como plateia — se não sobrar
   * ninguém assistindo, o resto da partida acelera (ver `nobodyWatching`).
   */
  abandon(seatId: number): void {
    if (this.disposed || this.opts.seats[seatId]?.accountId == null) return;
    this.abandoned.add(seatId);
    if (this.phase === 'prep' && this.nobodyWatching()) this.resolve();
  }

  /** Encerra a orquestração: cancela o timer pendente e ignora o que chegar
   *  depois. O adaptador chama quando a sala é descartada — sem isso, a partida
   *  seguia rodando entre bots, sem ninguém, até o fim. */
  dispose(): void {
    this.disposed = true;
    this.clearTimer();
  }

  // ── Loop de rodadas ─────────────────────────────────────────────────────────

  private enterPrep(): void {
    this.phase = 'prep';
    this.ready.clear();
    this.broadcastViews();
    // Sem plateia, a preparação não espera ninguém (só bots decidem).
    this.arm(this.nobodyWatching() ? 0 : this.opts.prepSeconds * 1000, () => this.resolve());
    this.opts.hooks.onPhase(this.phaseInfo()); // depois do arm: leva o prazo
    this.emitReady(); // zera o contador da prep nova (0/N)
  }

  private resolve(): void {
    if (this.disposed || this.phase !== 'prep') return;
    this.clearTimer();
    // Medido ANTES da rodada: na batalha que elimina o último humano ainda há
    // quem assista — ele vê a própria derrota na janela normal; as rodadas
    // seguintes, só entre bots, passam sem janela.
    const watched = !this.nobodyWatching();
    this.phase = 'battle';
    const result = this.match.resolveRound(variedBot); // bots (e assentos caídos) jogam aqui
    this.last = result;
    this.opts.hooks.onRoundResult(result);
    this.broadcastViews();
    // A janela de replay toca em TODA rodada assistida — inclusive na decisiva.
    // Se a partida acabou, ainda seguramos a fase 'battle' pela janela para o
    // cliente ver a última batalha; só então emitimos 'over'. Sem isso,
    // prep→'over' no mesmo tick fazia o cliente pular a batalha final direto
    // para a classificação.
    const over = this.match.state.phase === 'over';
    this.arm(watched ? this.battleWindowMs(result) : 0, () => (over ? this.finish() : this.nextRound()));
    // depois do arm: o msLeft é a janela de replay — a batalha que não couber
    // nela acelera no cliente, em vez de ser cortada no meio
    this.opts.hooks.onPhase(this.phaseInfo());
  }

  private nextRound(): void {
    if (this.disposed) return;
    this.match.beginPrep(); // renda + loja nova (battle → prep)
    this.enterPrep();
  }

  private finish(): void {
    if (this.disposed) return;
    this.phase = 'over';
    this.clearTimer();
    this.opts.hooks.onPhase(this.phaseInfo());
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

  /**
   * Nenhum assento humano VIVO que ainda possa assistir. Desconectado ainda
   * conta (pode voltar na janela de reconexão — acelerar ali faria quem trancou
   * a tela por 5 s voltar para uma partida acabada); só sai da conta quem
   * abandonou ou foi eliminado. Aí o resto é bot contra bot: os eliminados vão
   * direto ao pódio, como no offline, e uma sala vazia não fica rodando.
   */
  private nobodyWatching(): boolean {
    return !this.match.state.players.some(
      (p) => p.alive && this.opts.seats[p.id].accountId !== null && !this.abandoned.has(p.id),
    );
  }

  /** Publica o ready-up (numerador e denominador). Filtra o numerador pelos
   *  esperados: um assento pronto que morreu/caiu não pode contar como "3/2". */
  private emitReady(): void {
    const { ready, humans } = this.readyState();
    this.opts.hooks.onReady?.(ready, humans);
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
    this.deadline = this.opts.clock.time() + ms;
    this.timer = this.opts.clock.setTimeout(fn, ms);
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      this.opts.clock.clearTimeout(this.timer);
      this.timer = null;
    }
    this.deadline = null;
  }
}
