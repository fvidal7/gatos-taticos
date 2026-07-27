// ── Fase 3: ablação causal de traits. ───────────────────────────────────────
// Complementa o balance.ts, que mede o winrate OBSERVADO dos lados que têm um
// trait ativo. Aquela medida confunde o bônus do trait com o custo das
// unidades que o carregam: em 10k batalhas de tabuleiro aleatório, 84% da
// variação do winrate ✓4 é explicada só pela soma de custo dos membros
// (r = 0,92). Dorminhoco marca 77% porque seus membros somam 13 de custo
// (3×c3 + 1×c4), não porque o bônus seja forte; Arranhador marca 26% porque
// os seus somam 5 (3×c1 + 1×c2). Ajustar traits.json não move esses números.
//
// A ablação remove a confusão. Para cada trait e cada threshold, simulamos o
// MESMO tabuleiro duas vezes contra o MESMO oponente:
//   braço COM  → dados normais;
//   braço SEM  → dados com o trait neutralizado (thresholds vazios).
// Unidades, estrelas, posições, custo e demais traits são idênticos nos dois
// braços — só o bônus muda. O delta de winrate é o efeito CAUSAL do bônus.
//
//   npm run ablation
//   npm run ablation -- 4000 7    (pares por trait/threshold, seed-base)
//
// Design pareado: como os dois braços partem do mesmo tabuleiro, a variância
// entre tabuleiros cancela e o IC95 fica estreito com poucos milhares de pares.
//
// CONTROLE NEGATIVO embutido: Gato Burguês só produz `incomePerRound`, efeito
// de economia de partida que a batalha ignora por construção. Ele DEVE medir
// ~0 pp. Se medir outra coisa, o método está furado — não os dados.
//
// O core não é tocado: a neutralização acontece na camada de dados injetados
// (initGameData), o mesmo caminho que resetDataCache já prevê para testes.

import { initFromDisk } from './node-data.js';
import { initGameData, loadConfig, loadTraits, loadUnits } from '../core/data.js';
import { simulateBattle } from '../core/battle.js';
import { resolveTraits } from '../core/traits.js';
import { createRng, type Rng } from '../core/rng.js';
import { seedBase } from './seeds.js';
import type { BattleResult, UnitDef, UnitPlacement } from '../core/types.js';

initFromDisk();

const N_PAIRS = Number(process.argv[2] ?? 2_000);
const SEED_ARG = Number(process.argv[3] ?? 1);
const SEED_BASE = seedBase(SEED_ARG); // ver src/cli/seeds.ts: bases cruas se sobrepõem
const BOARD_SIZE = 6;

// Snapshot dos dados originais. initGameData nunca é chamado com um objeto
// mutado — sempre com uma cópia derivada destes.
const BASE_UNITS = loadUnits();
const BASE_TRAITS = loadTraits();
const BASE_CONFIG = loadConfig();

/**
 * Injeta os dados de jogo com `ablatedTraitId` neutralizado: thresholds vazios
 * fazem resolveTraits nunca registrar efeito para o trait (activeThreshold
 * permanece null), enquanto as unidades seguem idênticas — mesmos stats, mesmo
 * custo, demais traits intactos. `null` restaura os dados originais.
 */
function useData(ablatedTraitId: string | null): void {
  initGameData({
    units: BASE_UNITS,
    config: BASE_CONFIG,
    traits:
      ablatedTraitId === null
        ? BASE_TRAITS
        : BASE_TRAITS.map((t) => (t.id === ablatedTraitId ? { ...t, thresholds: [] } : t)),
  });
}

// ── Geração de tabuleiros controlados ────────────────────────────────────────

/** Distribui as unidades escolhidas em células locais livres (60% 1★, 30% 2★, 10% 3★, como gen.ts). */
function place(rng: Rng, picks: UnitDef[]): UnitPlacement[] {
  const cells = rng.shuffle(
    Array.from({ length: BASE_CONFIG.grid.rowsPerSide * BASE_CONFIG.grid.cols }, (_, i) => ({
      col: i % BASE_CONFIG.grid.cols,
      row: Math.floor(i / BASE_CONFIG.grid.cols),
    })),
  );
  return picks.map((u, i) => ({
    unitId: u.id,
    stars: rng.next() < 0.6 ? 1 : rng.next() < 0.75 ? 2 : 3,
    cell: cells[i],
  }));
}

/**
 * Tabuleiro com EXATAMENTE `count` membros distintos de `traitId`, completado
 * até BOARD_SIZE só com não-membros (senão a contagem passaria do threshold
 * alvo). O preenchimento pode ativar outros traits — inócuo, porque aparece
 * igual nos dois braços e cancela no delta.
 */
function boardWithTrait(seed: number, traitId: string, count: number): UnitPlacement[] {
  const rng = createRng(seed);
  const membros = BASE_UNITS.filter((u) => u.traits.includes(traitId));
  const outros = BASE_UNITS.filter((u) => !u.traits.includes(traitId));
  return place(rng, [
    ...rng.shuffle(membros).slice(0, count),
    ...rng.shuffle(outros).slice(0, BOARD_SIZE - count),
  ]);
}

/** Oponente sem nenhum membro de `traitId`: assim neutralizar o trait não mexe neste lado. */
function boardWithoutTrait(seed: number, traitId: string): UnitPlacement[] {
  const rng = createRng(seed);
  const outros = BASE_UNITS.filter((u) => !u.traits.includes(traitId));
  return place(rng, rng.shuffle(outros).slice(0, BOARD_SIZE));
}

/** Pontuação do lado A: vitória 1, empate 0,5, derrota 0. */
const scoreA = (r: BattleResult): number =>
  r.winner === 'A' ? 1 : r.winner === 'draw' ? 0.5 : 0;

const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

// ── Experimento ──────────────────────────────────────────────────────────────

interface Row {
  nome: string;
  threshold: number;
  custoMembros: number;
  wrCom: number;
  wrSem: number;
  efeito: number; // pontos percentuais
  ic95: number;
  decisivo: number; // fração de pares em que o bônus virou o resultado
  controle: boolean;
}

const rows: Row[] = [];
const t0 = performance.now();
let battles = 0;

for (const trait of BASE_TRAITS) {
  const membros = BASE_UNITS.filter((u) => u.traits.includes(trait.id));
  // Trait cujos efeitos são todos de economia de partida (incomePerRound) não
  // pode ter efeito em batalha — é o controle negativo do método.
  const controle = trait.thresholds.every((th) =>
    th.effects.every((e) => e.type === 'incomePerRound'),
  );

  for (const th of trait.thresholds) {
    if (membros.length < th.count) continue; // threshold inalcançável com o elenco atual

    const boards = Array.from({ length: N_PAIRS }, (_, i) => ({
      A: boardWithTrait(SEED_BASE + i * 2, trait.id, th.count),
      B: boardWithoutTrait(SEED_BASE + i * 2 + 1, trait.id),
    }));

    // Braço COM (dados normais). Valida a construção do experimento: A precisa
    // ativar o threshold alvo e B não pode carregar o trait — se isso não valer,
    // o delta mediria outra coisa em silêncio.
    useData(null);
    const scoresCom = boards.map(({ A, B }) => {
      const aTh = resolveTraits(A).active.find((t) => t.traitId === trait.id)?.activeThreshold;
      if (aTh !== th.count) {
        throw new Error(`${trait.id} ✓${th.count}: lado A resolveu ✓${aTh} — construção inválida`);
      }
      if (resolveTraits(B).active.some((t) => t.traitId === trait.id)) {
        throw new Error(`${trait.id} ✓${th.count}: lado B carrega o trait — construção inválida`);
      }
      return scoreA(simulateBattle({ boardA: A, boardB: B }));
    });

    // Braço SEM (trait neutralizado).
    useData(trait.id);
    const scoresSem = boards.map(({ A, B }) => scoreA(simulateBattle({ boardA: A, boardB: B })));
    battles += N_PAIRS * 2;

    // Delta pareado: cada par difere só pelo bônus.
    const deltas = scoresCom.map((c, i) => c - scoresSem[i]);
    const efeito = mean(deltas);
    const se = Math.sqrt(mean(deltas.map((d) => (d - efeito) ** 2)) / deltas.length);

    rows.push({
      nome: trait.nome,
      threshold: th.count,
      custoMembros: membros.reduce((s, u) => s + u.custo, 0),
      wrCom: mean(scoresCom),
      wrSem: mean(scoresSem),
      efeito: efeito * 100,
      ic95: 1.96 * se * 100,
      decisivo: deltas.filter((d) => d !== 0).length / deltas.length,
      controle,
    });
  }
}
// ── Efeito causal de +1 estrela (fusão) ──────────────────────────────────────
// Mesma técnica e MESMA MÉTRICA da tabela de traits: mesmo tabuleiro, mesmo
// oponente, muda só a estrela de UMA unidade. Serve para responder na unidade
// dos traits (pp de winrate) a afirmação que o GDD §4 carrega desde a Fase 2a
// — "a fusão domina o meta" — em vez de sustentá-la por argumento.
//
// Comparação honesta: uma fusão afeta 1 unidade; um trait ✓2 afeta 2 e um ✓4
// afeta 4. Por isso o relatório também normaliza por unidade afetada.

interface StarRow {
  from: number;
  efeito: number;
  ic95: number;
  decisivo: number;
}

const starRows: StarRow[] = [];
useData(null);

for (const from of [1, 2]) {
  const deltas: number[] = [];
  for (let i = 0; i < N_PAIRS; i++) {
    const rng = createRng(SEED_BASE + i * 2);
    const A = place(rng, rng.shuffle(BASE_UNITS).slice(0, BOARD_SIZE));
    A[0].stars = from; // a unidade que vai (ou não) subir de estrela
    const rngB = createRng(SEED_BASE + i * 2 + 1);
    const B = place(rngB, rngB.shuffle(BASE_UNITS).slice(0, BOARD_SIZE));

    const semFusao = scoreA(simulateBattle({ boardA: A, boardB: B }));
    const comFusao = scoreA(
      simulateBattle({
        boardA: A.map((p, idx) => (idx === 0 ? { ...p, stars: from + 1 } : p)),
        boardB: B,
      }),
    );
    deltas.push(comFusao - semFusao);
  }
  battles += N_PAIRS * 2;
  const efeito = mean(deltas);
  const se = Math.sqrt(mean(deltas.map((d) => (d - efeito) ** 2)) / deltas.length);
  starRows.push({
    from,
    efeito: efeito * 100,
    ic95: 1.96 * se * 100,
    decisivo: deltas.filter((d) => d !== 0).length / deltas.length,
  });
}

const dt = (performance.now() - t0) / 1000;

// ── Relatório ────────────────────────────────────────────────────────────────

const pct = (x: number): string => `${(x * 100).toFixed(1)}%`.padStart(6);
const pp = (x: number): string => `${x >= 0 ? '+' : ''}${x.toFixed(1)} pp`.padStart(8);

console.log(`═══ GATOS TÁTICOS — ablação causal de traits (Fase 3) ═══`);
console.log(
  `${N_PAIRS} pares por trait/threshold · ${battles} batalhas (${dt.toFixed(1)}s) · seed-base ${SEED_ARG}`,
);
console.log(
  `\nMesmo tabuleiro, mesmo oponente, com e sem o bônus. O "efeito" é causal:\n` +
    `o custo dos membros está controlado por construção e cancela no delta.\n`,
);
console.log(`trait                 th   custo   wr com   wr sem     efeito      IC95   decisivo`);
for (const r of [...rows].sort((a, b) => b.efeito - a.efeito)) {
  console.log(
    `${r.nome.padEnd(20)}  ✓${r.threshold}  ${String(r.custoMembros).padStart(5)}  ` +
      `${pct(r.wrCom)}   ${pct(r.wrSem)}   ${pp(r.efeito)}   ${`±${r.ic95.toFixed(1)}`.padStart(5)}   ` +
      `${pct(r.decisivo)}${r.controle ? '  ← controle negativo' : ''}`,
  );
}

console.log(
  `\ncusto     = soma do custo dos 4 membros do trait (a fonte do viés no balance.ts)\n` +
    `wr com/sem = winrate do lado que carrega o trait, com e sem o bônus\n` +
    `efeito    = wr com − wr sem, pareado — o quanto o BÔNUS vale, em pontos percentuais\n` +
    `decisivo  = % de tabuleiros em que ligar o bônus virou o resultado da batalha`,
);

// ── Fusão vs traits, na mesma métrica ────────────────────────────────────────

console.log(`\n── FUSÃO: efeito causal de +1 estrela em UMA unidade ──\n`);
console.log(`fusão              efeito      IC95   decisivo`);
for (const r of starRows) {
  console.log(
    `${`${r.from}★ → ${r.from + 1}★`.padEnd(16)}  ${pp(r.efeito)}   ${`±${r.ic95.toFixed(1)}`.padStart(5)}   ${pct(r.decisivo)}`,
  );
}

// Comparação: o efeito de UM trait é diluído entre os portadores; o de uma
// fusão se concentra numa unidade. As duas leituras estão abaixo.
const medTraits = (th: number): number => {
  const v = rows.filter((r) => r.threshold === th && !r.controle).map((r) => r.efeito).sort((a, b) => a - b);
  return v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
};
const thresholds = [...new Set(rows.map((r) => r.threshold))].sort((a, b) => a - b);
const fusao1 = starRows.find((r) => r.from === 1)!;

console.log(`\nFUSÃO vs TRAITS — o eixo que o GDD §4 diz dominar o meta, medido:\n`);
console.log(`  1 fusão (1★→2★), afetando 1 unidade ....... ${pp(fusao1.efeito)}`);
for (const th of thresholds) {
  const m = medTraits(th);
  console.log(
    `  trait ✓${th} mediano, afetando ${th} unidades ...... ${pp(m)}` +
      `   (${pp(m / th)}/unidade afetada)`,
  );
}
console.log(
  `\n  → por unidade afetada, uma fusão vale ${(fusao1.efeito / (medTraits(thresholds[0]) / thresholds[0])).toFixed(1)}× o trait ✓${thresholds[0]} mediano.` +
    `\n  Lembrando que fundir custa 2 cópias e ativar um ✓${thresholds[0]} custa 2 unidades distintas:\n` +
    `  mesmo preço em elixir, decisão oposta em composição.`,
);

// Validação do método: o controle negativo tem de ficar dentro do próprio IC.
const controles = rows.filter((r) => r.controle);
for (const c of controles) {
  const ok = Math.abs(c.efeito) <= Math.max(c.ic95, 0.5);
  console.log(
    `\nControle negativo (${c.nome} ✓${c.threshold}, efeito só de economia): ` +
      `${pp(c.efeito)} ± ${c.ic95.toFixed(1)} → ${ok ? 'método VÁLIDO ✓' : 'MÉTODO SUSPEITO ⚠'}`,
  );
}
