// ── Fase 3: simulação em massa para balanceamento. ──────────────────────────
// Critério do GDD §7: nenhuma unidade/trait com winrate isolado > 60%.
//
//   npm run balance                     (padrão: 10000 batalhas, 1000 partidas)
//   npm run balance -- 20000 2000 7     (batalhas, partidas, seed-base)
//
// Duas medições complementares, ambas 100% derivadas de units.json/traits.json
// (funcionam sem alteração quando o elenco mudar):
//
//  1. BATALHA ISOLADA — confrontos aleatórios seedados (mesmo nº de unidades
//     dos dois lados). Winrate dos lados que contêm cada unidade / cada trait
//     ativo. Baseline 50%; bandeira em >60% ou <40%.
//
//  2. PARTIDA COMPLETA — partidas de 4 bots gulosos. Para cada jogador,
//     registramos o último tabuleiro que ele usou (antes da rodada em que
//     morreu, ou o final se venceu) e atribuímos a colocação às unidades e
//     traits ativos daquele tabuleiro. Baselines: colocação média 2,5 e
//     taxa de 1º lugar 25%.

import { initFromDisk } from './node-data.js';
import { simulateBattle } from '../core/battle.js';
import { resolveTraits } from '../core/traits.js';
import { createMatch } from '../core/match.js';
import { profileFor, variedBot } from '../core/bot.js';
import { loadTraits, loadUnits, unitById } from '../core/data.js';
import { randomBoard } from './gen.js';
import type { Side, UnitPlacement } from '../core/types.js';

initFromDisk();

const N_BATTLES = Number(process.argv[2] ?? 10_000);
const N_MATCHES = Number(process.argv[3] ?? 1_000);
const SEED_BASE = Number(process.argv[4] ?? 1);
const BOARD_SIZE = 6;

// ── Acumuladores ─────────────────────────────────────────────────────────────

interface Tally {
  n: number;
  wins: number; // batalhas: vitórias | partidas: 1º lugar
  placementSum: number; // só partidas
}

const tally = (map: Map<string, Tally>, key: string, won: boolean, placement?: number): void => {
  const t = map.get(key) ?? { n: 0, wins: 0, placementSum: 0 };
  t.n++;
  if (won) t.wins++;
  if (placement !== undefined) t.placementSum += placement;
  map.set(key, t);
};

/** Chaves de trait ativo de um tabuleiro: "protetor✓2", "protetor✓4"… */
function activeTraitKeys(board: UnitPlacement[]): string[] {
  return resolveTraits(board)
    .active.filter((t) => t.activeThreshold !== null)
    .map((t) => `${t.traitId}✓${t.activeThreshold}`);
}

// ── 1. Batalhas isoladas ─────────────────────────────────────────────────────

const battleUnit = new Map<string, Tally>();
const battleTrait = new Map<string, Tally>();

const t0 = performance.now();
let draws = 0;
for (let i = 0; i < N_BATTLES; i++) {
  const boards: Record<Side, UnitPlacement[]> = {
    A: randomBoard(SEED_BASE + i * 2, BOARD_SIZE),
    B: randomBoard(SEED_BASE + i * 2 + 1, BOARD_SIZE),
  };
  const result = simulateBattle({ boardA: boards.A, boardB: boards.B });
  if (result.winner === 'draw') {
    draws++;
    continue; // empate não conta para winrate (raro; reportado à parte)
  }
  for (const side of ['A', 'B'] as const) {
    const won = result.winner === side;
    for (const unitId of new Set(boards[side].map((p) => p.unitId))) {
      tally(battleUnit, unitId, won);
    }
    for (const key of activeTraitKeys(boards[side])) {
      tally(battleTrait, key, won);
    }
  }
}
const dtBattles = performance.now() - t0;

// ── 2. Partidas completas ────────────────────────────────────────────────────

const matchUnit = new Map<string, Tally>();
const matchTrait = new Map<string, Tally>();
const matchProfile = new Map<string, Tally>();

const t1 = performance.now();
let roundsSum = 0;
for (let i = 0; i < N_MATCHES; i++) {
  const m = createMatch(SEED_BASE + 1_000_000 + i);
  // último tabuleiro usado por jogador (registrado antes de cada rodada)
  const lastBoard = new Map<number, UnitPlacement[]>();
  let guard = 0;
  while (m.state.phase === 'prep' && guard++ < 60) {
    // bots agem dentro de playRound; capturamos o board após a rodada para os
    // vivos e preservamos o snapshot anterior para quem morreu nela
    m.playRound(variedBot);
    for (const p of m.state.players) {
      if (p.alive) {
        lastBoard.set(
          p.id,
          p.board.map((b) => ({ unitId: b.unit.unitId, stars: b.unit.stars, cell: { ...b.cell } })),
        );
      }
    }
  }
  roundsSum += m.state.history.length;
  for (const p of m.state.players) {
    const board = lastBoard.get(p.id);
    const placement = p.placement;
    if (placement !== null) {
      tally(matchProfile, profileFor(m.state.seed, p.id), placement === 1, placement);
    }
    if (!board || board.length === 0 || placement === null) continue;
    const won = placement === 1;
    for (const unitId of new Set(board.map((b) => b.unitId))) {
      tally(matchUnit, unitId, won, placement);
    }
    for (const key of activeTraitKeys(board)) {
      tally(matchTrait, key, won, placement);
    }
  }
}
const dtMatches = performance.now() - t1;

// ── Relatório ────────────────────────────────────────────────────────────────

const pct = (x: number): string => `${(x * 100).toFixed(1)}%`.padStart(6);
const flagWr = (wr: number): string => (wr > 0.6 ? ' ⚠ FORTE' : wr < 0.4 ? ' ⚠ FRACA' : '');

const traitLabel = (key: string): string => {
  const [id, th] = key.split('✓');
  return `${loadTraits().find((t) => t.id === id)?.nome ?? id} ✓${th}`;
};

console.log(`═══ MERGE ARENA — relatório de balanceamento (Fase 3) ═══`);
console.log(
  `Batalhas: ${N_BATTLES} (${draws} empates, ${(dtBattles / 1000).toFixed(1)}s) · Partidas: ${N_MATCHES} (${(dtMatches / 1000).toFixed(1)}s, média ${(roundsSum / N_MATCHES).toFixed(1)} rodadas) · seed-base ${SEED_BASE}`,
);

console.log(`\n── 1. Batalha isolada (baseline 50% · critério GDD: 40–60%) ──`);
console.log(`\nunidade            custo  amostras  winrate`);
for (const [unitId, t] of [...battleUnit].sort((a, b) => b[1].wins / b[1].n - a[1].wins / a[1].n)) {
  const wr = t.wins / t.n;
  const def = unitById(unitId);
  console.log(
    `${def.nome.padEnd(17)}  ${String(def.custo).padStart(4)}  ${String(t.n).padStart(8)}  ${pct(wr)}${flagWr(wr)}`,
  );
}
console.log(`\ntrait ativo         amostras  winrate`);
for (const [key, t] of [...battleTrait].sort((a, b) => b[1].wins / b[1].n - a[1].wins / a[1].n)) {
  const wr = t.wins / t.n;
  console.log(`${traitLabel(key).padEnd(18)}  ${String(t.n).padStart(8)}  ${pct(wr)}${flagWr(wr)}`);
}

console.log(`\n── 2. Partida completa (baselines: colocação 2,5 · 1º lugar 25%) ──`);
console.log(`\nunidade            custo  amostras  coloc.média  1º lugar`);
for (const [unitId, t] of [...matchUnit].sort((a, b) => a[1].placementSum / a[1].n - b[1].placementSum / b[1].n)) {
  const def = unitById(unitId);
  console.log(
    `${def.nome.padEnd(17)}  ${String(def.custo).padStart(4)}  ${String(t.n).padStart(8)}  ${(t.placementSum / t.n).toFixed(2).padStart(11)}  ${pct(t.wins / t.n)}`,
  );
}
console.log(`\ntrait ativo         amostras  coloc.média  1º lugar`);
for (const [key, t] of [...matchTrait].sort((a, b) => a[1].placementSum / a[1].n - b[1].placementSum / b[1].n)) {
  console.log(
    `${traitLabel(key).padEnd(18)}  ${String(t.n).padStart(8)}  ${(t.placementSum / t.n).toFixed(2).padStart(11)}  ${pct(t.wins / t.n)}`,
  );
}

console.log(`\nperfil de bot       amostras  coloc.média  1º lugar`);
for (const [key, t] of [...matchProfile].sort((a, b) => a[1].placementSum / a[1].n - b[1].placementSum / b[1].n)) {
  console.log(
    `${key.padEnd(18)}  ${String(t.n).padStart(8)}  ${(t.placementSum / t.n).toFixed(2).padStart(11)}  ${pct(t.wins / t.n)}`,
  );
}

const worst = [...battleUnit, ...battleTrait]
  .map(([, t]) => t.wins / t.n)
  .filter((wr) => wr > 0.6 || wr < 0.4).length;
console.log(
  `\nCritério da Fase 3 (batalha isolada 40–60%): ${worst === 0 ? 'ATENDIDO ✓' : `${worst} fora da faixa ⚠`}`,
);
