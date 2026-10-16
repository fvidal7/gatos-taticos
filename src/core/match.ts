// ── Loop de partida (Fase 2a — GDD §3.3, §3.6 e §4). ───────────────────────
// Estado dos 4 jogadores, rodadas, economia (renda + juros), loja sorteando
// do pool compartilhado, ações de preparação validadas, pareamento
// round-robin com fantasma, dano ao jogador, eliminação e colocação final.
//
// TS puro, determinístico: toda aleatoriedade (loja) passa pelo RNG seedado
// do match. A batalha em si já é determinística por construção.
//
// Bots ficam em bot.ts e são injetados em playRound(botFn) — o match não
// conhece estratégia de bot (e a UI da Fase 2b chamará as mesmas ações
// validadas que os bots usam).

import { simulateBattle, playerDamage } from './battle.js';
import { resolveTraits } from './traits.js';
import { loadConfig, loadUnits, unitById } from './data.js';
import { createRng, type Rng } from './rng.js';
import { createPool, rollShop, type Pool } from './shop.js';
import type {
  Cell,
  LootDrop,
  MatchModifier,
  MatchPhase,
  MatchState,
  Pairing,
  PairingBattle,
  PlacedUnit,
  PlayerState,
  RoundResult,
  UnitInstance,
  UnitPlacement,
} from './types.js';

// Fases em que a loja é comprável: prep e o playback da batalha.
const SHOP_PHASES: readonly MatchPhase[] = ['prep', 'battle'];

export type BotFn = (match: Match, playerId: number) => void;

const BYE = -1;

// Cópias-base investidas numa unidade: 1★ = 1, 2★ = 2, 3★ = 4.
export function copiesInvested(stars: number): number {
  return 2 ** (stars - 1);
}

/**
 * Valor de venda (GDD 3.3): investido − 1, com piso `sellMinRefund` (a unidade
 * de custo 1 e 1★ renderia 0; o piso a mantém em 1). A UI usa para preview.
 */
export function sellRefund(unitId: string, stars: number): number {
  const cfg = loadConfig();
  const bruto = unitById(unitId).custo * copiesInvested(stars) - cfg.economy.sellRefundPenalty;
  return Math.max(cfg.economy.sellMinRefund, bruto);
}

/**
 * Atualiza a sequência de resultados de um jogador (GDD v0.13). Vitória e
 * derrota estendem a sequência na sua direção; trocar de direção reinicia em 1;
 * empate preserva. O sinal indica a direção (+ vitórias, − derrotas).
 */
export function bumpStreak(current: number, outcome: 'win' | 'loss' | 'draw'): number {
  if (outcome === 'draw') return current;
  if (outcome === 'win') return current > 0 ? current + 1 : 1;
  return current < 0 ? current - 1 : -1;
}

/**
 * Bônus de renda pela magnitude da sequência (GDD v0.13): o maior `at` alcançado
 * vale. Vitórias e derrotas pagam igual — o lado da derrota é a válvula de
 * comeback (junta elixir para virar), não snowball.
 */
export function streakBonus(magnitude: number): number {
  let bonus = 0;
  for (const th of loadConfig().economy.streakThresholds) {
    if (magnitude >= th.at) bonus = th.bonus;
  }
  return bonus;
}

/** Limite de unidades em campo na rodada (GDD 3.1): base +1 em cada rodada de upgrade. */
export function boardLimit(round: number): number {
  const cfg = loadConfig();
  const ups = cfg.player.boardLimitUpRounds.filter((r) => round >= r).length;
  return Math.min(cfg.player.boardLimitBase + ups, cfg.player.boardLimitMax);
}

// Sentinela de oponente PvE (leva de creeps) no Pairing.b (GDD v0.17).
const CREEP = -2;

/** A rodada é PvE (contra creeps)? (GDD v0.17) */
export function isPveRound(round: number): boolean {
  return loadConfig().pve.rounds.includes(round);
}

/**
 * Pareamento round-robin (método do círculo), determinístico a partir SÓ do
 * estado público (ids vivos em ordem de id + número da rodada — zero RNG). Fica
 * fora do Match de propósito: o cliente online reconstrói o próximo oponente
 * a partir da MatchView sem pedir nada novo ao servidor (regra nº 1: a regra
 * nasce no core; a UI só a consome). `aliveIds` deve vir em ordem estável (a
 * mesma que `alivePlayers()` produz). Com nº ímpar de vivos entra um BYE: quem
 * cai nele enfrenta o fantasma de um dos outros, alternado por rodada.
 */
export function computePairings(aliveIds: number[], round: number): Pairing[] {
  const alive = aliveIds;
  if (alive.length === 2) return [{ a: alive[0], b: alive[1], ghost: false }];

  const seats = alive.length % 2 === 0 ? alive.slice() : [...alive, BYE];
  const n = seats.length;
  // método do círculo: fixa o primeiro, rotaciona o resto por (round - 1)
  const rest = seats.slice(1);
  const k = (round - 1) % (n - 1);
  const rotated = [...rest.slice(k), ...rest.slice(0, k)];
  const order = [seats[0], ...rotated];

  const out: Pairing[] = [];
  for (let i = 0; i < n / 2; i++) {
    const a = order[i];
    const b = order[n - 1 - i];
    if (a === BYE || b === BYE) {
      const solo = a === BYE ? b : a;
      const others = alive.filter((id) => id !== solo);
      const owner = others[(round - 1) % others.length]; // rotação do dono do fantasma
      out.push({ a: solo, b: owner, ghost: true });
    } else {
      out.push({ a, b, ghost: false });
    }
  }
  // ordem estável: pelo menor id da dupla
  out.sort((x, y) => Math.min(x.a, x.b) - Math.min(y.a, y.b));
  return out;
}

/** Leva de creeps da rodada PvE; lança se a rodada não tiver leva configurada. */
function waveFor(round: number): { nome: string; board: UnitPlacement[] } {
  const wave = loadConfig().pve.waves.find((w) => w.round === round);
  if (!wave) throw new Error(`Rodada PvE ${round} sem leva configurada em config.pve.waves`);
  return {
    nome: wave.nome,
    board: wave.board.map((c) => ({ unitId: c.unitId, stars: 1, cell: { ...c.cell } })),
  };
}

export interface MatchOptions {
  /** Nomes dos 4 jogadores (default: Jogador 1..4). */
  nomes?: string[];
  /** Quais jogadores são bots (default: todos). Índice = id do jogador. */
  isBot?: boolean[];
  /** Força um modificador por id (testes/demos); default = sorteado pela seed. */
  modifierId?: string;
}

// Separa o sorteio do modificador do RNG da loja/bots — mesma seed, sequências
// independentes.
const MODIFIER_RNG_SALT = 0x4d4f4446; // "MODF"

/** Modificador da partida: forçado por id (opts) ou sorteado pela seed. */
function pickModifier(seed: number, forcedId?: string): MatchModifier {
  const mods = loadConfig().matchModifiers;
  if (forcedId !== undefined) {
    const m = mods.find((x) => x.id === forcedId);
    if (!m) throw new Error(`Modificador desconhecido: "${forcedId}"`);
    return m;
  }
  return mods[createRng(seed ^ MODIFIER_RNG_SALT).int(mods.length)];
}

export class Match {
  readonly state: MatchState;
  private readonly rng: Rng;

  constructor(seed: number, opts: MatchOptions = {}) {
    const cfg = loadConfig();
    this.rng = createRng(seed);
    const pool: Pool = createPool();
    const modifier = pickModifier(seed, opts.modifierId); // regra global (v0.16)
    const slots = cfg.economy.shopSlots + (modifier.shopSlots ?? 0);
    const players: PlayerState[] = Array.from({ length: 4 }, (_, id) => ({
      id,
      nome: opts.nomes?.[id] ?? `Jogador ${id + 1}`,
      isBot: opts.isBot?.[id] ?? true,
      hp: cfg.player.startingHp + (modifier.playerHp ?? 0),
      elixir: cfg.economy.startingElixir + (modifier.startElixir ?? 0),
      alive: true,
      bench: [],
      board: [],
      shop: rollShop(this.rng, pool, 1, slots), // reserva do pool (v0.15)
      shopLocked: false,
      freeRerollsLeft: modifier.freeRerolls ?? 0,
      placement: null,
      streak: 0,
    }));
    this.state = { seed, round: 1, phase: 'prep', players, pool, nextUid: 1, history: [], modifier };
  }

  // ── Consultas ──────────────────────────────────────────────────────────────

  /** Limite de campo na rodada, com o bônus do modificador (v0.16). */
  get boardLimit(): number {
    return boardLimit(this.state.round) + (this.state.modifier.board ?? 0);
  }

  /** HP inicial efetivo (máximo), com o bônus do modificador (v0.16). */
  get maxHp(): number {
    return loadConfig().player.startingHp + (this.state.modifier.playerHp ?? 0);
  }

  /** Nº de ofertas da loja, com o bônus do modificador (v0.16). */
  get shopSlots(): number {
    return loadConfig().economy.shopSlots + (this.state.modifier.shopSlots ?? 0);
  }

  player(playerId: number): PlayerState {
    const p = this.state.players[playerId];
    if (!p) throw new Error(`Jogador inexistente: ${playerId}`);
    return p;
  }

  alivePlayers(): PlayerState[] {
    return this.state.players.filter((p) => p.alive);
  }

  /** Localiza uma instância do jogador (banco ou campo). */
  private findUnit(p: PlayerState, uid: number): { unit: UnitInstance; placed: PlacedUnit | null } {
    const benchUnit = p.bench.find((u) => u.uid === uid);
    if (benchUnit) return { unit: benchUnit, placed: null };
    const placed = p.board.find((b) => b.unit.uid === uid);
    if (placed) return { unit: placed.unit, placed };
    throw new Error(`${p.nome}: unidade uid=${uid} não encontrada`);
  }

  // A loja fica comprável durante o playback (fase 'battle'): comprar, vender e
  // rerolar aceitam ['prep', 'battle']; posicionar/fundir/mover ficam só em
  // 'prep', porque o tabuleiro está em combate na tela.
  private actingPlayer(playerId: number, phases: readonly MatchPhase[] = ['prep']): PlayerState {
    if (!phases.includes(this.state.phase)) {
      throw new Error('Ação indisponível nesta fase');
    }
    const p = this.player(playerId);
    if (!p.alive) throw new Error(`${p.nome} está eliminado`);
    return p;
  }

  // ── Ações de preparação (validadas) ────────────────────────────────────────

  /**
   * Compra a unidade do slot. Se já houver uma cópia idêntica de 1★ (banco ou
   * campo), a compra FUNDE automaticamente (estilo TFT) e cascateia até 3★ —
   * a unidade comprada nunca ocupa o banco, então funde mesmo com banco cheio.
   * Só rejeita por "banco cheio" quando a compra NÃO completa fusão.
   */
  buy(playerId: number, slotIdx: number): UnitInstance {
    const cfg = loadConfig();
    const p = this.actingPlayer(playerId, SHOP_PHASES);
    const unitId = p.shop[slotIdx];
    if (unitId === undefined) throw new Error(`Slot de loja inválido: ${slotIdx}`);
    if (unitId === null) throw new Error(`Slot ${slotIdx} está vazio`);
    const def = unitById(unitId);
    if (p.elixir < def.custo) throw new Error(`${p.nome}: elixir insuficiente (${p.elixir} < ${def.custo})`);
    // Sem checar estoque: a oferta já reservou a cópia do pool (v0.15).

    // cópia fundível: mesma unidade em 1★ (a comprada é 1★), menor uid
    const mergeTarget = this.instances(p)
      .filter((u) => u.unitId === unitId && u.stars === 1)
      .sort((a, b) => a.uid - b.uid)[0];

    if (!mergeTarget && p.bench.length >= cfg.player.benchSlots) {
      throw new Error(`${p.nome}: banco cheio`);
    }

    p.elixir -= def.custo;
    p.shop[slotIdx] = null; // consome a cópia já reservada (não devolve ao pool)

    if (mergeTarget) {
      mergeTarget.stars += 1; // fusão com a unidade comprada (1★+1★ → 2★)
      this.cascadeMerge(p, mergeTarget); // 2★ existente vira 3★, etc.
      return mergeTarget;
    }
    const unit: UnitInstance = { uid: this.state.nextUid++, unitId, stars: 1 };
    p.bench.push(unit);
    return unit;
  }

  /**
   * Compra e já posiciona: o gesto de arrastar da loja para uma casa, numa ação
   * só. Precisa existir no core porque no online o uid da compra nasce no
   * servidor — o cliente não tinha como mandar o `place` depois, e lá arrastar
   * para o tabuleiro só comprava. A compra vale mesmo que a casa não possa
   * receber a unidade (limite de campo, casa ocupada, fase de batalha): ela fica
   * no banco e o motivo volta como AVISO, não como erro. Se a compra fundiu com
   * uma cópia que já estava em campo, a unidade já está no lugar dela.
   */
  buyAndPlace(playerId: number, slotIdx: number, cell: Cell): { unit: UnitInstance; notice: string | null } {
    const unit = this.buy(playerId, slotIdx);
    if (!this.player(playerId).bench.some((u) => u.uid === unit.uid)) return { unit, notice: null };
    try {
      this.place(playerId, unit.uid, cell); // valida tudo antes de mutar
      return { unit, notice: null };
    } catch (e) {
      return { unit, notice: (e as Error).message };
    }
  }

  /** Devolve ao pool as ofertas ainda visíveis (não compradas) de um jogador —
   *  usado antes de trocar a loja (reroll, virada de rodada) ou ao eliminar. */
  private returnShopToPool(p: PlayerState): void {
    for (let i = 0; i < p.shop.length; i++) {
      const unitId = p.shop[i];
      if (unitId !== null) {
        this.state.pool[unitId] += 1;
        p.shop[i] = null;
      }
    }
  }

  /** Devolve a loja atual ao pool e sorteia uma nova (que reserva). */
  private rerollShop(p: PlayerState): void {
    this.returnShopToPool(p);
    p.shop = rollShop(this.rng, this.state.pool, this.state.round, this.shopSlots);
  }

  /** Todas as instâncias do jogador (banco + campo), para busca de fusão. */
  private instances(p: PlayerState): UnitInstance[] {
    return [...p.bench, ...p.board.map((b) => b.unit)];
  }

  private removeInstance(p: PlayerState, uid: number): void {
    p.bench = p.bench.filter((u) => u.uid !== uid);
    p.board = p.board.filter((b) => b.unit.uid !== uid);
  }

  /** Sobe `target` enquanto houver outra cópia de mesmo nível para consumir. */
  private cascadeMerge(p: PlayerState, target: UnitInstance): void {
    const max = loadConfig().stars.max;
    for (;;) {
      if (target.stars >= max) return;
      const other = this.instances(p)
        .filter((u) => u.uid !== target.uid && u.unitId === target.unitId && u.stars === target.stars)
        .sort((a, b) => a.uid - b.uid)[0];
      if (!other) return;
      this.removeInstance(p, other.uid);
      target.stars += 1;
    }
  }

  /** Venda devolve o investido − 1 (GDD 3.3) e devolve as cópias ao pool. */
  sell(playerId: number, uid: number): number {
    const p = this.actingPlayer(playerId, SHOP_PHASES);
    const { unit, placed } = this.findUnit(p, uid);
    const copies = copiesInvested(unit.stars);
    const refund = sellRefund(unit.unitId, unit.stars);
    p.elixir += refund;
    this.state.pool[unit.unitId] += copies;
    if (placed) p.board = p.board.filter((b) => b.unit.uid !== uid);
    else p.bench = p.bench.filter((u) => u.uid !== uid);
    return refund;
  }

  reroll(playerId: number): void {
    const cfg = loadConfig();
    const p = this.actingPlayer(playerId, SHOP_PHASES);
    const free = p.freeRerollsLeft > 0; // modificador Ronrom Livre (v0.16)
    if (!free && p.elixir < cfg.economy.rerollCost) {
      throw new Error(`${p.nome}: elixir insuficiente para reroll`);
    }
    if (free) p.freeRerollsLeft -= 1;
    else p.elixir -= cfg.economy.rerollCost;
    p.shopLocked = false; // pedir ofertas novas destrava (v0.15)
    this.rerollShop(p);
  }

  /** Trava/destrava a loja (GDD v0.15): travada, as ofertas persistem para a
   *  próxima rodada em vez de rerolar (seguem reservadas do pool). */
  setShopLock(playerId: number, locked: boolean): void {
    const p = this.actingPlayer(playerId, SHOP_PHASES);
    p.shopLocked = locked;
  }

  /** Posiciona (banco→campo) ou move (campo→campo) em célula LOCAL livre. */
  place(playerId: number, uid: number, cell: Cell): void {
    const cfg = loadConfig();
    const p = this.actingPlayer(playerId);
    // Inteiro antes do intervalo: NaN, fração e string passam pelos `<`/`>=`.
    // Do fio, `{col: NaN}` dava uma unidade que ninguém alcança (a batalha ia a
    // empate por tempo) e `{col: "2"}` empilhava dois gatos na mesma casa.
    if (
      !Number.isInteger(cell.col) ||
      !Number.isInteger(cell.row) ||
      cell.col < 0 ||
      cell.col >= cfg.grid.cols ||
      cell.row < 0 ||
      cell.row >= cfg.grid.rowsPerSide
    ) {
      throw new Error(`Célula local fora do campo: (${cell.col},${cell.row})`);
    }
    if (p.board.some((b) => b.cell.col === cell.col && b.cell.row === cell.row)) {
      throw new Error(`Célula (${cell.col},${cell.row}) ocupada`);
    }
    const { unit, placed } = this.findUnit(p, uid);
    if (placed) {
      placed.cell = { ...cell };
      return;
    }
    if (p.board.length >= this.boardLimit) {
      throw new Error(`${p.nome}: limite de campo atingido (${this.boardLimit})`);
    }
    p.bench = p.bench.filter((u) => u.uid !== uid);
    p.board.push({ unit, cell: { ...cell } });
  }

  /** Campo → banco. */
  bench(playerId: number, uid: number): void {
    const cfg = loadConfig();
    const p = this.actingPlayer(playerId);
    const { unit, placed } = this.findUnit(p, uid);
    if (!placed) throw new Error(`${p.nome}: unidade uid=${uid} já está no banco`);
    if (p.bench.length >= cfg.player.benchSlots) throw new Error(`${p.nome}: banco cheio`);
    p.board = p.board.filter((b) => b.unit.uid !== uid);
    p.bench.push(unit);
  }

  /**
   * Fusão manual (GDD 3.2): consome uidSrc, sobe a estrela de uidDst.
   * O resultado fica onde uidDst estava (banco ou campo).
   */
  merge(playerId: number, uidSrc: number, uidDst: number): UnitInstance {
    const cfg = loadConfig();
    const p = this.actingPlayer(playerId);
    if (uidSrc === uidDst) throw new Error('Fusão exige duas instâncias diferentes');
    const src = this.findUnit(p, uidSrc);
    const dst = this.findUnit(p, uidDst);
    if (src.unit.unitId !== dst.unit.unitId) throw new Error('Fusão exige cópias da mesma unidade');
    if (src.unit.stars !== dst.unit.stars) throw new Error('Fusão exige cópias do mesmo nível');
    if (dst.unit.stars >= cfg.stars.max) throw new Error(`Nível máximo é ${cfg.stars.max}★`);
    dst.unit.stars += 1;
    if (src.placed) p.board = p.board.filter((b) => b.unit.uid !== uidSrc);
    else p.bench = p.bench.filter((u) => u.uid !== uidSrc);
    return dst.unit;
  }

  /**
   * Troca a posição de duas instâncias, preservando as contagens de campo e
   * banco (logo nunca esbarra em limite):
   *  - ambas em campo → trocam as células;
   *  - uma em campo / outra no banco → a do campo vai ao banco e a do banco
   *    ocupa a célula liberada;
   *  - ambas no banco → sem efeito (o banco não tem posição).
   */
  swap(playerId: number, uidA: number, uidB: number): void {
    const p = this.actingPlayer(playerId);
    if (uidA === uidB) return;
    const a = this.findUnit(p, uidA);
    const b = this.findUnit(p, uidB);
    if (a.placed && b.placed) {
      const cellA = a.placed.cell;
      a.placed.cell = b.placed.cell;
      b.placed.cell = cellA;
      return;
    }
    if (a.placed && !b.placed) {
      this.moveToBoardSlot(p, b.unit, a.placed);
      return;
    }
    if (!a.placed && b.placed) {
      this.moveToBoardSlot(p, a.unit, b.placed);
      return;
    }
    // ambas no banco: nada a fazer
  }

  /** Move `incoming` (do banco) para a célula de `outgoing` (no campo), mandando
   *  `outgoing` de volta ao banco. Helper de swap. */
  private moveToBoardSlot(p: PlayerState, incoming: UnitInstance, outgoing: PlacedUnit): void {
    const cell = outgoing.cell;
    p.board = p.board.filter((b) => b.unit.uid !== outgoing.unit.uid);
    p.bench = p.bench.filter((u) => u.uid !== incoming.uid);
    p.bench.push(outgoing.unit);
    p.board.push({ unit: incoming, cell });
  }

  /**
   * Arrastar uma unidade sobre outra: funde se forem cópias fundíveis (mesma
   * unidade, mesmo nível, abaixo do teto); caso contrário, troca as posições.
   * A regra de "funde ou troca" mora no core (a UI não decide).
   */
  mergeOrSwap(playerId: number, srcUid: number, dstUid: number): void {
    const cfg = loadConfig();
    const p = this.actingPlayer(playerId);
    if (srcUid === dstUid) return;
    const src = this.findUnit(p, srcUid);
    const dst = this.findUnit(p, dstUid);
    const fundivel =
      src.unit.unitId === dst.unit.unitId &&
      src.unit.stars === dst.unit.stars &&
      dst.unit.stars < cfg.stars.max;
    if (fundivel) this.merge(playerId, srcUid, dstUid);
    else this.swap(playerId, srcUid, dstUid);
  }

  // ── Pareamento (GDD §4) ────────────────────────────────────────────────────
  // Round-robin pelo método do círculo sobre os vivos (ordenados por id),
  // rotacionado pelo número da rodada. Com 3 vivos entra um BYE: quem cai no
  // BYE enfrenta o fantasma de um dos outros dois, alternado por rodada.

  pairings(): Pairing[] {
    return computePairings(this.alivePlayers().map((p) => p.id), this.state.round);
  }

  // ── Resolução da rodada ────────────────────────────────────────────────────

  private toPlacements(p: PlayerState): UnitPlacement[] {
    return p.board.map((b) => ({ unitId: b.unit.unitId, stars: b.unit.stars, cell: { ...b.cell } }));
  }

  /**
   * Elixir extra de traits de economia (GDD v0.4, ex.: Gatos Burgueses).
   * O efeito é idêntico em todos os portadores em campo — max, não soma.
   */
  private traitIncome(p: PlayerState): number {
    if (p.board.length === 0) return 0;
    const ctx = resolveTraits(this.toPlacements(p));
    let bonus = 0;
    for (const b of p.board) {
      bonus = Math.max(bonus, ctx.effectsFor(b.unit.unitId).incomePerRound);
    }
    return bonus;
  }

  /**
   * Rerolls grátis vindos de trait (capstone do Burguês, GDD §3.10.4). Mesma
   * regra do traitIncome: idêntico em todos os portadores, então max e não soma.
   */
  private traitFreeRerolls(p: PlayerState): number {
    if (p.board.length === 0) return 0;
    const ctx = resolveTraits(this.toPlacements(p));
    let bonus = 0;
    for (const b of p.board) {
      bonus = Math.max(bonus, ctx.effectsFor(b.unit.unitId).freeRerollsPerRound);
    }
    return bonus;
  }

  /**
   * Completa o campo com unidades ALEATÓRIAS do banco quando ele está abaixo do
   * limite (rede de segurança ao iniciar a batalha). Determinístico via o RNG
   * do match. Cada unidade vai para a célula livre condizente com seu alcance:
   * melee (≤1) na frente, ranged (>1) no fundo; colunas do centro para a borda.
   */
  private autoFillBoard(p: PlayerState): void {
    const cfg = loadConfig();
    const limit = this.boardLimit; // inclui o bônus do modificador (v0.16)
    const occupied = (): Set<string> => new Set(p.board.map((b) => `${b.cell.col},${b.cell.row}`));

    while (p.board.length < limit && p.bench.length > 0) {
      const unit = p.bench[this.rng.int(p.bench.length)];
      const melee = unitById(unit.unitId).alcance <= 1;
      const front = Array.from({ length: cfg.grid.rowsPerSide }, (_, i) => i); // [0..rows-1]
      const rows = melee ? front : [...front].reverse(); // melee frente, ranged fundo
      const occ = occupied();
      let cell: Cell | null = null;
      for (const row of rows) {
        for (const col of [2, 1, 3, 0, 4].filter((c) => c < cfg.grid.cols)) {
          if (!occ.has(`${col},${row}`)) {
            cell = { col, row };
            break;
          }
        }
        if (cell) break;
      }
      if (!cell) break; // sem célula livre (não deveria ocorrer com board < limit)
      p.bench = p.bench.filter((u) => u.uid !== unit.uid);
      p.board.push({ unit, cell });
    }
  }

  /** Batalhas PvP da rodada (pareamento round-robin com fantasma). */
  private resolvePvpBattles(): PairingBattle[] {
    const battles: PairingBattle[] = [];
    for (const pairing of this.pairings()) {
      const pa = this.player(pairing.a);
      const pb = this.player(pairing.b);
      const result = simulateBattle({
        boardA: this.toPlacements(pa),
        boardB: this.toPlacements(pb),
      });
      const dmg = playerDamage(result, this.state.round);
      const damage = { a: dmg.A, b: pairing.ghost ? 0 : dmg.B }; // fantasma não recebe dano
      pa.hp -= damage.a;
      if (!pairing.ghost) pb.hp -= damage.b;
      // Streak segue a mesma regra do dano: o solo conta pelo fantasma; o dono do
      // fantasma só atualiza pela batalha real dele (por isso o `!ghost`).
      pa.streak = bumpStreak(pa.streak, result.winner === 'A' ? 'win' : result.winner === 'draw' ? 'draw' : 'loss');
      if (!pairing.ghost) {
        pb.streak = bumpStreak(pb.streak, result.winner === 'B' ? 'win' : result.winner === 'draw' ? 'draw' : 'loss');
      }
      battles.push({ pairing, result, damage });
    }
    return battles;
  }

  /**
   * Batalhas PvE (GDD v0.17): cada jogador vivo enfrenta a MESMA leva de creeps
   * (lado B). Onboarding-safe — perder tira `config.pve.damage` (0) de HP e NÃO
   * conta streak. O loot (unidade custo `winLootCost`) vai para TODOS,
   * vencendo ou não: atrelá-lo à vitória inflava o flex (board forte vence e
   * snowballa) e esmagava o streaker (board fraco perde e fica sem) — medido.
   */
  private resolvePveBattles(): PairingBattle[] {
    const cfg = loadConfig();
    const wave = waveFor(this.state.round);
    const battles: PairingBattle[] = [];
    for (const p of this.alivePlayers()) {
      const result = simulateBattle({ boardA: this.toPlacements(p), boardB: wave.board });
      const dmg = result.winner === 'A' ? 0 : cfg.pve.damage; // jogador é sempre o lado A
      p.hp -= dmg;
      // loot p/ todos, vencendo ou não (v0.17); o desfecho vai no PairingBattle
      const loot = cfg.pve.winLootCost > 0 ? this.grantLoot(p, cfg.pve.winLootCost) : null;
      battles.push({
        pairing: { a: p.id, b: CREEP, ghost: false, wave: wave.nome },
        result,
        damage: { a: dmg, b: 0 },
        loot: loot ?? undefined,
      });
    }
    return battles;
  }

  /** Dropa uma unidade jogável aleatória do custo `cost` (com estoque) ao
   *  jogador. Retorna o desfecho (ou null se o pool estiver sem estoque). */
  private grantLoot(p: PlayerState, cost: number): LootDrop | null {
    const candidates = loadUnits().filter((u) => !u.creep && u.custo === cost && this.state.pool[u.id] > 0);
    if (candidates.length === 0) return null; // sem estoque no pool: sem loot
    const unitId = candidates[this.rng.int(candidates.length)].id;
    this.state.pool[unitId] -= 1; // tira do pool (como uma compra)
    return this.grantUnit(p, unitId);
  }

  /** Entrega uma unidade (já tirada do pool): funde se completar par, senão vai
   *  ao banco; banco cheio sem fusão devolve a cópia (loot perdido). Retorna o
   *  desfecho para a UI revelar o prêmio. */
  private grantUnit(p: PlayerState, unitId: string): LootDrop {
    const cfg = loadConfig();
    const mergeTarget = this.instances(p)
      .filter((u) => u.unitId === unitId && u.stars === 1)
      .sort((a, b) => a.uid - b.uid)[0];
    if (mergeTarget) {
      mergeTarget.stars += 1;
      this.cascadeMerge(p, mergeTarget);
      return { unitId, kind: 'fusao', uid: mergeTarget.uid, stars: mergeTarget.stars };
    }
    if (p.bench.length < cfg.player.benchSlots) {
      const unit: UnitInstance = { uid: this.state.nextUid++, unitId, stars: 1 };
      p.bench.push(unit);
      return { unitId, kind: 'novo', uid: unit.uid, stars: 1 };
    }
    this.state.pool[unitId] += 1; // banco cheio, sem fusão: devolve ao pool
    return { unitId, kind: 'perdido', uid: null, stars: 1 };
  }

  /**
   * Resolve a rodada (prep → battle): bots agem, o campo é completado com o
   * banco, batalhas rodam, dano é aplicado, eliminações e colocações são
   * processadas. NÃO abre a próxima prep — a renda e a loja nova ficam para
   * beginPrep(), de modo que durante o playback a loja da rodada ainda vale.
   * Deixa a partida em 'battle' (ou 'over'); o par natural é beginPrep().
   */
  resolveRound(botFn?: BotFn): RoundResult {
    if (this.state.phase !== 'prep') throw new Error('A partida já terminou');

    if (botFn) {
      for (const p of this.state.players) {
        if (p.alive && p.isBot) botFn(this, p.id);
      }
    }

    // Rede de segurança: completa o campo com unidades aleatórias do banco.
    for (const p of this.alivePlayers()) this.autoFillBoard(p);

    const aliveBefore = this.alivePlayers().length;
    const preHp = new Map(this.state.players.map((p) => [p.id, p.hp]));

    // Rodada PvE (contra creeps) ou PvP (contra outro jogador/fantasma).
    const battles: PairingBattle[] = isPveRound(this.state.round)
      ? this.resolvePveBattles()
      : this.resolvePvpBattles();

    // ── Eliminações: processadas em bloco após todas as batalhas.
    // Pior colocação primeiro; desempate entre mortos simultâneos:
    // menor HP final → pior; depois menor HP pré-dano → pior; depois maior id → pior.
    const dead = this.state.players.filter((p) => p.alive && p.hp <= 0);
    dead.sort((x, y) => {
      if (x.hp !== y.hp) return x.hp - y.hp;
      const px = preHp.get(x.id)!;
      const py = preHp.get(y.id)!;
      if (px !== py) return px - py;
      return y.id - x.id;
    });
    const eliminated: number[] = [];
    let nextPlacement = aliveBefore;
    for (const p of dead) {
      p.alive = false;
      p.hp = 0;
      p.placement = nextPlacement--;
      eliminated.push(p.id);
      // unidades do eliminado voltam ao pool (proposta de GDD)
      for (const u of [...p.bench, ...p.board.map((b) => b.unit)]) {
        this.state.pool[u.unitId] += copiesInvested(u.stars);
      }
      this.returnShopToPool(p); // ofertas reservadas do eliminado voltam ao pool (v0.15)
      p.bench = [];
      p.board = [];
    }

    const roundResult: RoundResult = { round: this.state.round, battles, eliminated };
    this.state.history.push(roundResult);

    const alive = this.alivePlayers();
    if (alive.length <= 1) {
      if (alive.length === 1) alive[0].placement = 1;
      this.state.phase = 'over';
      return roundResult;
    }

    this.state.phase = 'battle';
    return roundResult;
  }

  /**
   * Abre a próxima preparação (battle → prep): incrementa a rodada e entrega
   * renda + juros + traits de economia e a loja nova. É aqui que as ofertas
   * trocam — durante 'battle' a loja da rodada anterior continua comprável.
   */
  beginPrep(): void {
    if (this.state.phase !== 'battle') {
      throw new Error('beginPrep só após resolveRound (fase battle)');
    }
    const cfg = loadConfig();
    this.state.round += 1;
    for (const p of this.alivePlayers()) {
      const interest = Math.min(Math.floor(p.elixir / cfg.economy.interestPer), cfg.economy.interestCap);
      p.elixir += cfg.economy.baseIncome + interest + this.traitIncome(p) + streakBonus(Math.abs(p.streak));
      // recarrega os grátis: modificador da partida (v0.16) + trait (v0.19)
      p.freeRerollsLeft = (this.state.modifier.freeRerolls ?? 0) + this.traitFreeRerolls(p);
      if (!p.shopLocked) this.rerollShop(p); // loja travada persiste (segue reservada)
    }
    this.state.phase = 'prep';
  }

  /**
   * Resolve a rodada e já abre a próxima prep, numa chamada. É o fluxo dos CLIs
   * e testes, que não têm playback entre as duas metades; a UI usa resolveRound
   * e beginPrep separadamente para manter a loja comprável durante a batalha.
   */
  playRound(botFn?: BotFn): RoundResult {
    const result = this.resolveRound(botFn);
    if (this.state.phase !== 'over') this.beginPrep();
    return result;
  }
}

export function createMatch(seed: number, opts?: MatchOptions): Match {
  return new Match(seed, opts);
}
