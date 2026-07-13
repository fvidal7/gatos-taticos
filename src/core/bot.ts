// ── Bot guloso do MVP (GDD §4). ─────────────────────────────────────────────
// Estratégia mínima e determinística, suficiente para validar o loop:
//  1. funde todos os pares disponíveis;
//  2. compra priorizando quem completa par, depois a mais cara que pagar;
//  3. reroll (limitado) se sobra elixir e nada comprável;
//  4. posiciona até o limite: melee na frente, ranged atrás, centro primeiro.
// Usa exclusivamente as ações validadas do Match — o bot não toca no estado
// diretamente, exatamente como a UI da Fase 2b fará.

import { loadConfig, unitById } from './data.js';
import { copiesInvested, type Match } from './match.js';
import type { PlayerState, UnitInstance } from './types.js';

const MAX_REROLLS_PER_TURN = 3;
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

/** Compra gulosa: completa pares > mais cara; reroll limitado se nada comprável. */
function buyPhase(match: Match, playerId: number): void {
  const cfg = loadConfig();
  const p = match.player(playerId);
  let rerolls = 0;
  for (;;) {
    mergeAllPairs(match, playerId);
    if (p.bench.length >= cfg.player.benchSlots) return;

    const owned1Star = new Set(allUnits(p).filter((u) => u.stars === 1).map((u) => u.unitId));
    const options = p.shop
      .map((unitId, slot) => ({ unitId, slot }))
      .filter((o): o is { unitId: string; slot: number } => o.unitId !== null)
      .filter((o) => match.state.pool[o.unitId] > 0)
      .map((o) => ({ ...o, custo: unitById(o.unitId).custo, par: owned1Star.has(o.unitId) }))
      .filter((o) => o.custo <= p.elixir);

    if (options.length === 0) {
      if (p.elixir >= cfg.economy.rerollCost + 2 && rerolls < MAX_REROLLS_PER_TURN) {
        match.reroll(playerId);
        rerolls++;
        continue;
      }
      return;
    }

    options.sort((a, b) => {
      if (a.par !== b.par) return a.par ? -1 : 1; // completa par primeiro
      if (a.custo !== b.custo) return b.custo - a.custo; // depois a mais cara
      return a.slot - b.slot; // desempate: menor slot
    });
    match.buy(playerId, options[0].slot);
  }
}

/** Posiciona os melhores até o limite: melee rows 0–1, ranged rows 3–2. */
function positionPhase(match: Match, playerId: number): void {
  const p = match.player(playerId);
  const limit = match.boardLimit;

  const score = (u: UnitInstance) => unitById(u.unitId).custo * copiesInvested(u.stars);
  const desired = allUnits(p)
    .sort((a, b) => score(b) - score(a) || a.uid - b.uid)
    .slice(0, limit);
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

/** Turno completo do bot guloso. Assinatura compatível com BotFn do Match. */
export function greedyBot(match: Match, playerId: number): void {
  buyPhase(match, playerId);
  mergeAllPairs(match, playerId);
  positionPhase(match, playerId);
}
