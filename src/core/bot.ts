// ── Bots do MVP (GDD §4). ───────────────────────────────────────────────────
// Helpers de fusão, compra e posicionamento parametrizados por perfil.
// Todos os perfis usam exclusivamente as ações validadas do Match — o bot não
// toca no estado diretamente, exatamente como a UI faz.
//
// Perfis (Frente 2): guloso (baseline), economista, rolador, colecionador —
// ver a definição de cada um em PROFILES; knobs numéricos em config.bots.

import { loadConfig, unitById } from './data.js';
import { copiesInvested, type Match } from './match.js';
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
  /** decide a compra entre as ofertas pagáveis; null = prefere reroll/parar */
  choose(options: Offer[]): Offer | null;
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
    const options = shopOffers(match, playerId).filter((o) => o.custo <= budget);
    const pick = options.length > 0 ? policy.choose(options) : null;

    if (pick) {
      match.buy(playerId, pick.slot);
      continue;
    }
    // política recusou (ou nada pagável): tenta reroll dentro do orçamento
    if (budget >= cfg.economy.rerollCost + 2 && rerolls < policy.maxRerolls) {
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
    choose: greedyChoose,
  });
  mergeAllPairs(match, playerId);
  positionPhase(match, playerId, teamByCost);
}
