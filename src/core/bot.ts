// ── Bots do MVP (GDD §4). ───────────────────────────────────────────────────
// Helpers de fusão, compra e posicionamento parametrizados por perfil.
// Todos os perfis usam exclusivamente as ações validadas do Match — o bot não
// toca no estado diretamente, exatamente como a UI faz.
//
// Perfis (Frente 2): guloso (baseline), economista, rolador, colecionador —
// ver a definição de cada um em PROFILES; knobs numéricos em config.bots.

import { loadConfig, loadTraits, unitById } from './data.js';
import { boardLimit, copiesInvested, type BotFn, type Match } from './match.js';
import type { PlayerState, UnitInstance } from './types.js';

const COL_ORDER = [2, 1, 3, 0, 4]; // colunas centrais primeiro

function allUnits(p: PlayerState): UnitInstance[] {
  return [...p.bench, ...p.board.map((b) => b.unit)];
}

/** Funde pares repetidamente até não haver mais fusão possível. */
function mergeAllPairs(match: Match, playerId: number): void {
  const cfg = loadConfig();
  const p = match.player(playerId);
  for (;;) {
    // agrupa por unitId+stars (ordem determinística: unitId, depois stars)
    const groups = new Map<string, UnitInstance[]>();
    for (const u of allUnits(p)) {
      if (u.stars >= cfg.stars.max) continue;
      const k = `${u.unitId}|${u.stars}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(u);
    }
    const keys = [...groups.keys()].sort();
    const key = keys.find((k) => groups.get(k)!.length >= 2);
    if (!key) return;
    const pair = groups.get(key)!.sort((a, b) => a.uid - b.uid);
    // destino: instância em campo se houver (mantém a posição); origem: do banco se houver
    const onBoard = (u: UnitInstance) => p.board.some((b) => b.unit.uid === u.uid);
    const dst = pair.find(onBoard) ?? pair[0];
    const src = pair.find((u) => u.uid !== dst.uid && !onBoard(u)) ?? pair.find((u) => u.uid !== dst.uid)!;
    match.merge(playerId, src.uid, dst.uid);
  }
}

interface Offer {
  unitId: string;
  slot: number;
  custo: number;
  /** compra completaria um par 1★ (fusão imediata) */
  par: boolean;
}

function shopOffers(match: Match, playerId: number): Offer[] {
  const p = match.player(playerId);
  const owned1Star = new Set(allUnits(p).filter((u) => u.stars === 1).map((u) => u.unitId));
  return p.shop
    .map((unitId, slot) => ({ unitId, slot }))
    .filter((o): o is { unitId: string; slot: number } => o.unitId !== null)
    .filter((o) => match.state.pool[o.unitId] > 0)
    .map((o) => ({ ...o, custo: unitById(o.unitId).custo, par: owned1Star.has(o.unitId) }));
}

interface BuyPolicy {
  /** elixir que o perfil se recusa a gastar neste turno */
  reserve(p: PlayerState, round: number): number;
  maxRerolls: number;
  /** elixir mínimo que deve sobrar além do custo do reroll para valer rolar */
  rerollFloor: number;
  /** decide a compra entre as ofertas pagáveis; null = prefere reroll/parar */
  choose(options: Offer[], rerollsLeft: number): Offer | null;
}

/** Loop de compra compartilhado: funde → compra pela política → reroll se ela recusar. */
function buyPhase(match: Match, playerId: number, policy: BuyPolicy): void {
  const cfg = loadConfig();
  const p = match.player(playerId);
  let rerolls = 0;
  for (;;) {
    mergeAllPairs(match, playerId);
    if (p.bench.length >= cfg.player.benchSlots) return;

    const budget = p.elixir - policy.reserve(p, match.state.round);
    const canReroll =
      budget >= cfg.economy.rerollCost + policy.rerollFloor && rerolls < policy.maxRerolls;
    const options = shopOffers(match, playerId).filter((o) => o.custo <= budget);
    const pick = options.length > 0 ? policy.choose(options, canReroll ? policy.maxRerolls - rerolls : 0) : null;

    if (pick) {
      match.buy(playerId, pick.slot);
      continue;
    }
    // política recusou (ou nada pagável): tenta reroll dentro do orçamento
    if (canReroll) {
      match.reroll(playerId);
      rerolls++;
      continue;
    }
    return;
  }
}

/** Ordenação gulosa: completa par > mais cara > menor slot. */
function greedyChoose(options: Offer[]): Offer | null {
  if (options.length === 0) return null;
  const sorted = [...options].sort((a, b) => {
    if (a.par !== b.par) return a.par ? -1 : 1;
    if (a.custo !== b.custo) return b.custo - a.custo;
    return a.slot - b.slot;
  });
  return sorted[0];
}

type TeamSelector = (units: UnitInstance[], limit: number) => UnitInstance[];

/** Titulares por valor bruto: custo × cópias investidas, desempate por uid. */
const teamByCost: TeamSelector = (units, limit) => {
  const score = (u: UnitInstance) => unitById(u.unitId).custo * copiesInvested(u.stars);
  return [...units].sort((a, b) => score(b) - score(a) || a.uid - b.uid).slice(0, limit);
};

/** Posiciona os titulares: melee rows 0–1, ranged rows 3–2, centro primeiro. */
function positionPhase(match: Match, playerId: number, selectTeam: TeamSelector): void {
  const p = match.player(playerId);
  const limit = match.boardLimit;

  const desired = selectTeam(allUnits(p), limit);
  const desiredUids = new Set(desired.map((u) => u.uid));

  // tira do campo quem saiu do time titular (se o banco couber)
  const cfg = loadConfig();
  for (const placed of [...p.board]) {
    if (!desiredUids.has(placed.unit.uid) && p.bench.length < cfg.player.benchSlots) {
      match.bench(playerId, placed.unit.uid);
    }
  }

  // posiciona titulares que estão no banco
  const occupied = () => new Set(p.board.map((b) => `${b.cell.col},${b.cell.row}`));
  for (const u of desired) {
    if (p.board.some((b) => b.unit.uid === u.uid)) continue;
    if (p.board.length >= limit) break;
    const melee = unitById(u.unitId).alcance <= 1;
    const rowOrder = melee ? [0, 1, 2, 3] : [3, 2, 1, 0];
    const occ = occupied();
    let done = false;
    for (const row of rowOrder) {
      if (done) break;
      for (const col of COL_ORDER) {
        if (!occ.has(`${col},${row}`)) {
          match.place(playerId, u.uid, { col, row });
          done = true;
          break;
        }
      }
    }
  }
}

/** Turno completo do bot guloso (baseline do MVP). Assinatura BotFn. */
export function greedyBot(match: Match, playerId: number): void {
  const bots = loadConfig().bots;
  buyPhase(match, playerId, {
    reserve: () => 0,
    maxRerolls: bots.gulosoMaxRerolls,
    rerollFloor: 2,
    choose: greedyChoose,
  });
  mergeAllPairs(match, playerId);
  positionPhase(match, playerId, teamByCost);
}

// ── Perfis da Frente 2 ───────────────────────────────────────────────────────

export type BotProfile = 'guloso' | 'economista' | 'rolador' | 'colecionador';
export const PROFILES: readonly BotProfile[] = ['guloso', 'economista', 'rolador', 'colecionador'];

/**
 * Economista: preserva juros — guarda múltiplos de 5 (até o teto do config) e
 * só gasta o excedente; libera tudo na rodada de gatilho ou com HP baixo.
 */
function economistaBot(match: Match, playerId: number): void {
  const cfg = loadConfig();
  const bots = cfg.bots;
  buyPhase(match, playerId, {
    reserve: (p, round) => {
      if (round >= bots.economistaRodadaGastar || p.hp <= bots.economistaHpDesespero) return 0;
      // corpo em campo primeiro: só poupa depois de ter time para o limite atual
      if (allUnits(p).length < boardLimit(round)) return 0;
      return Math.min(
        bots.economistaTetoPoupanca,
        Math.floor(p.elixir / cfg.economy.interestPer) * cfg.economy.interestPer,
      );
    },
    maxRerolls: 0, // reroll corrói os juros — economista nunca rola
    rerollFloor: 0,
    choose: greedyChoose,
  });
  mergeAllPairs(match, playerId);
  positionPhase(match, playerId, teamByCost);
}

/**
 * Rolador: caça pares para fundir cedo — compra qualquer completador de par;
 * sem completador na loja, prefere reroll enquanto tiver fôlego; esgotado o
 * fôlego, compra como o guloso para não desperdiçar o turno.
 */
function roladorBot(match: Match, playerId: number): void {
  const bots = loadConfig().bots;
  buyPhase(match, playerId, {
    reserve: () => 0,
    maxRerolls: bots.roladorMaxRerolls,
    rerollFloor: bots.roladorReservaMin,
    choose: (options, rerollsLeft) => {
      const pares = options.filter((o) => o.par);
      if (pares.length > 0) return greedyChoose(pares);
      // sem base para caçar par, joga guloso; com base, gasta fôlego em reroll
      if (allUnits(match.player(playerId)).length < 3) return greedyChoose(options);
      return rerollsLeft > 0 ? null : greedyChoose(options);
    },
  });
  mergeAllPairs(match, playerId);
  positionPhase(match, playerId, teamByCost);
}

/**
 * Colecionador: maximiza traits ativos — pontua ofertas e escala o time pela
 * cobertura de unidades DISTINTAS rumo aos thresholds (lidos de traits.json).
 */
function colecionadorBot(match: Match, playerId: number): void {
  const cfg = loadConfig();
  const p = match.player(playerId);

  // pontos por adicionar a unidade `unitId` a um conjunto com `count` distintas do trait
  const thresholdCounts = new Map(loadTraits().map((t) => [t.id, t.thresholds.map((th) => th.count)]));
  const gain = (traitId: string, count: number): number =>
    (thresholdCounts.get(traitId) ?? []).includes(count + 1) ? 3 : 1;

  const distinctByTrait = (unitIds: Iterable<string>): Map<string, Set<string>> => {
    const map = new Map<string, Set<string>>();
    for (const id of unitIds) {
      for (const traitId of unitById(id).traits) {
        if (!map.has(traitId)) map.set(traitId, new Set());
        map.get(traitId)!.add(id);
      }
    }
    return map;
  };

  buyPhase(match, playerId, {
    reserve: () => 0,
    maxRerolls: cfg.bots.gulosoMaxRerolls,
    rerollFloor: 2,
    choose: (options) => {
      const owned = new Set(allUnits(p).map((u) => u.unitId));
      const counts = distinctByTrait(owned);
      const score = (o: Offer): number => {
        if (o.par) return 4; // fusão vale como ativar um threshold — não passar par
        if (owned.has(o.unitId)) return 1; // cópia sem par imediato
        return unitById(o.unitId).traits.reduce(
          (s, t) => s + gain(t, counts.get(t)?.size ?? 0),
          0,
        );
      };
      const sorted = [...options].sort(
        (a, b) => score(b) - score(a) || b.custo - a.custo || a.slot - b.slot,
      );
      return sorted[0];
    },
  });
  mergeAllPairs(match, playerId);

  // titulares por cobertura de traits (greedy marginal), completando por valor
  const teamByTraits: TeamSelector = (units, limit) => {
    const chosen: UnitInstance[] = [];
    const remaining = [...units].sort((a, b) => a.uid - b.uid);
    const counts = new Map<string, Set<string>>();
    const value = (u: UnitInstance) => unitById(u.unitId).custo * copiesInvested(u.stars);
    while (chosen.length < limit && remaining.length > 0) {
      let best: UnitInstance | null = null;
      let bestScore = -1;
      for (const u of remaining) {
        let marginal = 0;
        for (const traitId of unitById(u.unitId).traits) {
          const set = counts.get(traitId);
          if (!set || !set.has(u.unitId)) marginal += gain(traitId, set?.size ?? 0);
        }
        const s = marginal * 16 + value(u); // traits pesam bem mais; valor bruto desempata
        if (s > bestScore) {
          bestScore = s;
          best = u;
        }
      }
      if (!best) break;
      chosen.push(best);
      remaining.splice(remaining.indexOf(best), 1);
      for (const traitId of unitById(best.unitId).traits) {
        if (!counts.has(traitId)) counts.set(traitId, new Set());
        counts.get(traitId)!.add(best.unitId);
      }
    }
    return chosen;
  };
  positionPhase(match, playerId, teamByTraits);
}

export const botByProfile: Record<BotProfile, BotFn> = {
  guloso: greedyBot,
  economista: economistaBot,
  rolador: roladorBot,
  colecionador: colecionadorBot,
};

/** Perfil determinístico por seed+jogador (mesma seed → mesma partida). */
export function profileFor(seed: number, playerId: number): BotProfile {
  return PROFILES[Math.abs(seed + playerId) % PROFILES.length];
}

/** Bot com perfil variado por partida — os 3 bots de uma partida recebem perfis distintos. */
export function variedBot(match: Match, playerId: number): void {
  botByProfile[profileFor(match.state.seed, playerId)](match, playerId);
}
