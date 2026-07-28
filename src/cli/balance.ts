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
//     ⚠ O winrate POR TRAIT desta medida é OBSERVACIONAL e confunde o bônus
//     com o custo dos membros: randomBoard sorteia unidades uniformemente, sem
//     olhar custo, então um tabuleiro com Dorminhoco ✓4 é por construção um
//     tabuleiro de 3×c3+1×c4. Em 10k batalhas, 84% da variação do winrate ✓4 é
//     explicada só pela soma de custo dos membros (r = 0,92) — ajustar
//     traits.json quase não move esses números. Para o efeito CAUSAL do bônus
//     (mesmo tabuleiro com e sem o trait), use `npm run ablation`. O winrate
//     por UNIDADE não sofre desse viés e segue válido aqui.
//
//  2. PARTIDA COMPLETA — partidas de 4 bots gulosos. Para cada jogador,
//     registramos o último tabuleiro que ele usou (antes da rodada em que
//     morreu, ou o final se venceu) e atribuímos a colocação às unidades e
//     traits ativos daquele tabuleiro. Baselines: colocação média 2,5 e
//     taxa de 1º lugar 25%. A coluna ATIVAÇÃO (% dos tabuleiros reais em que o
//     threshold saiu) mede se o breakpoint existe no jogo de verdade — um
//     efeito bem calibrado que quase nunca ativa é conteúdo morto.

import { initFromDisk } from './node-data.js';
import { simulateBattle } from '../core/battle.js';
import { resolveTraits } from '../core/traits.js';
import { createMatch } from '../core/match.js';
import { profileFor, variedBot } from '../core/bot.js';
import { loadTraits, loadUnits, unitById } from '../core/data.js';
import { randomBoard } from './gen.js';
import { seedBase } from './seeds.js';
import type { Side, UnitPlacement } from '../core/types.js';

initFromDisk();

const N_BATTLES = Number(process.argv[2] ?? 10_000);
const N_MATCHES = Number(process.argv[3] ?? 1_000);
const SEED_ARG = Number(process.argv[4] ?? 1);
const SEED_BASE = seedBase(SEED_ARG); // ver src/cli/seeds.ts: bases cruas se sobrepõem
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
// denominador da taxa de ativação: tabuleiros reais efetivamente contabilizados
let boardsRegistrados = 0;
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
    boardsRegistrados++;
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
  `Batalhas: ${N_BATTLES} (${draws} empates, ${(dtBattles / 1000).toFixed(1)}s) · Partidas: ${N_MATCHES} (${(dtMatches / 1000).toFixed(1)}s, média ${(roundsSum / N_MATCHES).toFixed(1)} rodadas) · seed-base ${SEED_ARG}`,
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
console.log(
  `\ntrait ativo         amostras  ativação  coloc.média  1º lugar   (ativação = % dos ${boardsRegistrados} tabuleiros reais)`,
);
for (const [key, t] of [...matchTrait].sort((a, b) => a[1].placementSum / a[1].n - b[1].placementSum / b[1].n)) {
  const ativacao = t.n / boardsRegistrados;
  console.log(
    `${traitLabel(key).padEnd(18)}  ${String(t.n).padStart(8)}  ${pct(ativacao)}${ativacao < 0.01 ? '☠' : ' '} ${(t.placementSum / t.n).toFixed(2).padStart(11)}  ${pct(t.wins / t.n)}`,
  );
}

// Conteúdo morto: breakpoint que quase nunca sai numa partida real. O efeito
// pode estar perfeitamente calibrado — ele simplesmente não acontece.
const mortos = [...matchTrait].filter(([, t]) => t.n / boardsRegistrados < 0.01);
if (mortos.length > 0) {
  console.log(
    `\n☠ Conteúdo morto — breakpoints ativos em <1% dos tabuleiros reais (${mortos.length} de ${matchTrait.size}):`,
  );
  console.log(
    `  ${mortos.map(([key]) => traitLabel(key)).join(' · ')}\n` +
      `  Estão no GDD e no traits.json, mas não existem no jogo. Calibrar o efeito\n` +
      `  deles não muda nada enquanto a ATIVAÇÃO não subir (alavancas: thresholds,\n` +
      `  limite de campo, distribuição de custo dos membros).`,
  );
}

// Teste 2 do §7 na redação da v0.19: o critério é sobre EIXOS, medidos pelo bot
// que joga MELHOR cada um. Guloso (baseline ingênuo) e colecionador (espalha
// cobertura pelos oito traits, comprando unidades ruins de traits que nunca
// fecha) jogam mal por construção: seguem no roster pela variedade de oponente,
// mas medir o critério contra eles é medir contra um espantalho.
const EIXO_DE: Record<string, string> = {
  capstone: 'trait',
  flex: 'fusão',
  streaker: 'economia',
};

console.log(`\nperfil de bot       amostras  coloc.média  1º lugar`);
for (const [key, t] of [...matchProfile].sort((a, b) => a[1].placementSum / a[1].n - b[1].placementSum / b[1].n)) {
  const eixo = EIXO_DE[key] ? `  ← eixo ${EIXO_DE[key]}` : '';
  console.log(
    `${key.padEnd(18)}  ${String(t.n).padStart(8)}  ${(t.placementSum / t.n).toFixed(2).padStart(11)}  ${pct(t.wins / t.n)}${eixo}`,
  );
}

const taxaEixo = (perfil: string): number | null => {
  const t = matchProfile.get(perfil);
  return t && t.n > 0 ? (t.wins / t.n) * 100 : null;
};
const eixos = Object.entries(EIXO_DE)
  .map(([perfil, eixo]) => ({ eixo, taxa: taxaEixo(perfil) }))
  .filter((e): e is { eixo: string; taxa: number } => e.taxa !== null);

if (eixos.length === Object.keys(EIXO_DE).length) {
  const alto = Math.max(...eixos.map((e) => e.taxa));
  const baixo = Math.min(...eixos.map((e) => e.taxa));
  const razao = alto / baixo;
  console.log(
    `\nTeste 2 (§7) — eixos:  ${eixos.map((e) => `${e.eixo} ${e.taxa.toFixed(1)}%`).join('  ·  ')}` +
      `   → ${razao.toFixed(2)}×  ${razao <= 2 ? 'ATENDIDO ✓' : 'reprovado ⚠ (limite 2×)'}`,
  );
  console.log('  guloso e colecionador são INSTRUMENTOS (jogam mal por construção) e ficam fora.');
}

// O critério do GDD §7 (40–60% em batalha isolada) é aplicável às UNIDADES,
// cujo winrate a medida 1 estima sem viés. Para TRAITS a mesma medida é
// observacional (ver nota no topo), então reportamos os dois separadamente em
// vez de somar tudo num número que mistura sinal com viés.
const fora = (m: Map<string, Tally>): number =>
  [...m].map(([, t]) => t.wins / t.n).filter((wr) => wr > 0.6 || wr < 0.4).length;
const foraUnidades = fora(battleUnit);
const foraTraits = fora(battleTrait);

console.log(
  `\nCritério da Fase 3 — unidades (batalha isolada 40–60%): ${
    foraUnidades === 0 ? 'ATENDIDO ✓' : `${foraUnidades} fora da faixa ⚠`
  }`,
);
console.log(
  `Traits: ${foraTraits} fora da faixa nesta medida — número OBSERVACIONAL, não conclua daqui.\n` +
    `  84% da variação do winrate ✓4 vem do custo dos membros, não do bônus.\n` +
    `  Para o efeito causal de cada trait: npm run ablation`,
);
