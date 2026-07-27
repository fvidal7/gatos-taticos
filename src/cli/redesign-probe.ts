// ── Experimento reversível: ✓3 e matriz de custos equalizada (GDD §8) ───────
// Mede, com o instrumento sem viés (v0.8), se tornar breakpoints ATINGÍVEIS
// revive o eixo trait. Quatro condições em memória (nada tocado em disco):
//   baseline · ✓3 (2/4→2/3) · matriz equalizada · ambos.
//
// A matriz move 8 unidades de tier (GDD §8 decisão 1) e REESCALA os stats por
// mediana de tier — custo e poder andam juntos, então mover só o custo (Fantasma
// c1 com HP 1350) contaminaria a medida. Pool e odds são por custo no config,
// então seguem o novo tier sozinhos.
//
// Sinais medidos por condição:
//   perfis   — colecionador 1º% (persegue trait); o meta se move?
//   comprometer — bot de tolerância λ vs flex; sacrificar valor por trait passa a pagar?
//   ativação — breakpoints com <1% de ativação (conteúdo morto)
//
// Uso: npm run redesign-probe -- <partidas> <seed-base>   (ou --preview)

import { initFromDisk } from './node-data.js';
import { initGameData, loadUnits, loadTraits, loadConfig, type GameData } from '../core/data.js';
import { createMatch, type Match } from '../core/match.js';
import { variedBot, profileFor, botByProfile, traitTolerantBot } from '../core/bot.js';
import { resolveTraits } from '../core/traits.js';
import { seedBase } from './seeds.js';
import type { BotFn } from '../core/match.js';
import type { UnitDef, TraitDef, UnitPlacement } from '../core/types.js';

initFromDisk();
const BASE: GameData = {
  units: structuredClone(loadUnits()),
  traits: structuredClone(loadTraits()),
  config: structuredClone(loadConfig()),
};

const N = Number(process.argv[2] ?? 1500);
const SEED_ARG = Number(process.argv[3] ?? 0);
const SEED = seedBase(SEED_ARG); // ver src/cli/seeds.ts: bases cruas se sobrepõem
const LAMBDAS = [0.1, 1, 2];

// ── Construtores de variante ────────────────────────────────────────────────

// ✓3: rebaixa o segundo threshold de cada trait de 4 para 3 distintas.
function traitsV3(base: TraitDef[]): TraitDef[] {
  const t = structuredClone(base);
  for (const tr of t) if (tr.thresholds[1]) tr.thresholds[1].count = 3;
  return t;
}

// Misto: segundo threshold em 3, EXCETO os ids em keepAtFour (ficam em 4).
function traitsMixed(base: TraitDef[], keepAtFour: string[]): TraitDef[] {
  const t = structuredClone(base);
  for (const tr of t) if (tr.thresholds[1]) tr.thresholds[1].count = keepAtFour.includes(tr.id) ? 4 : 3;
  return t;
}

// Buff do BÔNUS (parte acima da base) por fator F: mesma regra do experimento
// revertido da v0.9. Multiplicadores escalam o excesso sobre 1; frações
// aditivas, o valor. F=1 não muda nada.
function buffTraits(base: TraitDef[], F = 2.5): TraitDef[] {
  const t = structuredClone(base);
  for (const tr of t) {
    for (const th of tr.thresholds) {
      for (const e of th.effects as { type: string; value?: number }[]) {
        if (e.value === undefined) continue;
        if (e.type === 'lifesteal' || e.type === 'shieldPct') e.value = e.value * F;
        else if (['attackSpeedMult', 'hpMult', 'damageDealtMult', 'wakeMult'].includes(e.type))
          e.value = 1 + (e.value - 1) * F;
        else if (e.type === 'incomePerRound') e.value = Math.round(e.value * F);
        // backlineSpawn (sem value) e sleepTicks (duração) ficam
      }
    }
  }
  return t;
}

// Matriz equalizada (GDD §8 decisão 1) + stats reescalados por mediana de tier.
const COST_MOVES: Record<string, number> = {
  frajola: 2,
  telhado: 3,
  gato_do_mato: 3,
  savannah: 1,
  madame: 3,
  siames: 1,
  maneki: 2,
  gato_fantasma: 1,
};

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function matrixUnits(base: UnitDef[]): UnitDef[] {
  const byTier = new Map<number, UnitDef[]>();
  for (const u of base) (byTier.get(u.custo) ?? byTier.set(u.custo, []).get(u.custo)!).push(u);
  const medHp = new Map([...byTier].map(([c, us]) => [c, median(us.map((u) => u.hp))]));
  const medAtk = new Map([...byTier].map(([c, us]) => [c, median(us.map((u) => u.atk))]));
  return structuredClone(base).map((u) => {
    const novo = COST_MOVES[u.id];
    if (novo === undefined || novo === u.custo) return u;
    u.hp = Math.round(u.hp * (medHp.get(novo)! / medHp.get(u.custo)!));
    u.atk = Math.round(u.atk * (medAtk.get(novo)! / medAtk.get(u.custo)!));
    u.custo = novo;
    return u;
  });
}

// ── Preview ─────────────────────────────────────────────────────────────────
if (process.argv.includes('--preview')) {
  const m = matrixUnits(BASE.units);
  const byId = new Map(BASE.units.map((u) => [u.id, u]));
  console.log('Matriz equalizada — só as 8 movidas (custo · HP · ATK):\n');
  for (const u of m) {
    const o = byId.get(u.id)!;
    if (o.custo === u.custo) continue;
    console.log(`  ${u.nome.padEnd(14)} c${o.custo} ${o.hp}/${o.atk}  →  c${u.custo} ${u.hp}/${u.atk}`);
  }
  process.exit(0);
}

// ── Medições ─────────────────────────────────────────────────────────────────

function activeKeys(board: UnitPlacement[]): string[] {
  return resolveTraits(board)
    .active.filter((t) => t.activeThreshold !== null)
    .map((t) => `${t.traitId}✓${t.activeThreshold}`);
}

/** Uma passada de N partidas variedBot: 1º% por perfil + ativação de breakpoints. */
function perfisEAtivacao(): { first: Map<string, number>; n: Map<string, number>; deadBreakpoints: number } {
  const first = new Map<string, number>();
  const n = new Map<string, number>();
  const bpBoards = new Map<string, number>();
  let boards = 0;
  for (let i = 0; i < N; i++) {
    const m = createMatch(SEED + 2_000_000 + i);
    const lastBoard = new Map<number, UnitPlacement[]>();
    let guard = 0;
    while (m.state.phase === 'prep' && guard++ < 60) {
      m.playRound(variedBot);
      for (const p of m.state.players) {
        if (p.alive) {
          lastBoard.set(p.id, p.board.map((b) => ({ unitId: b.unit.unitId, stars: b.unit.stars, cell: { ...b.cell } })));
        }
      }
    }
    for (const p of m.state.players) {
      if (p.placement === null) continue;
      const prof = profileFor(m.state.seed, p.id);
      n.set(prof, (n.get(prof) ?? 0) + 1);
      if (p.placement === 1) first.set(prof, (first.get(prof) ?? 0) + 1);
      const board = lastBoard.get(p.id);
      if (!board || board.length === 0) continue;
      boards++;
      for (const key of new Set(activeKeys(board))) bpBoards.set(key, (bpBoards.get(key) ?? 0) + 1);
    }
  }
  // total de breakpoints possíveis = 8 traits × 2 thresholds
  const totalBreakpoints = loadTraits().reduce((s, t) => s + t.thresholds.length, 0);
  let alive = 0;
  for (const c of bpBoards.values()) if (c / boards >= 0.01) alive++;
  return { first, n, deadBreakpoints: totalBreakpoints - alive };
}

/**
 * Varredura de tolerância. O bot-λ fica SEMPRE no assento 0 (viés de assento
 * constante, cancela ao comparar λ entre si); reporta o 1º% ABSOLUTO dele por λ.
 * Se sobe com λ, sacrificar valor por trait passa a pagar. flex (assento 1) fica
 * de referência quase-constante.
 */
function tolerancia(): { lambda: number; botPct: number; flexPct: number }[] {
  const out: { lambda: number; botPct: number; flexPct: number }[] = [];
  for (const lambda of LAMBDAS) {
    const seats: BotFn[] = [traitTolerantBot(lambda), botByProfile.flex, botByProfile.rolador, botByProfile.guloso];
    let f0 = 0;
    let f1 = 0;
    for (let i = 0; i < N; i++) {
      const m: Match = createMatch(SEED + 3_000_000 + i);
      const dispatch: BotFn = (mm, pid) => seats[pid](mm, pid);
      let guard = 0;
      while (m.state.phase === 'prep' && guard++ < 60) m.playRound(dispatch);
      if (m.state.players[0].placement === 1) f0++;
      if (m.state.players[1].placement === 1) f1++;
    }
    out.push({ lambda, botPct: (f0 / N) * 100, flexPct: (f1 / N) * 100 });
  }
  return out;
}

// ── Condições ────────────────────────────────────────────────────────────────

const MTX = matrixUnits(BASE.units);

// carries ofensivas ficam no ✓4 (payoff grande exige comprometer); resto no ✓3.
const CARRIES = ['selvagem', 'cacador', 'dorminhoco'];
// inverso (utilitárias/defensivas no ✓4), só para checar sensibilidade à escolha.
const UTILS = ['rua', 'burgues', 'bola_de_pelo'];

// Comparação de ESTRUTURA de threshold, tudo sobre matriz equalizada + buff
// (--thresholds). O misto na matriz equalizada é escolha de design, não de custo.
const THRESHOLD_SET: { nome: string; data: GameData }[] = [
  { nome: '✓3 uniforme + buff + matriz', data: { units: MTX, traits: buffTraits(traitsV3(BASE.traits)), config: BASE.config } },
  { nome: 'misto (carries no ✓4) + buff + matriz', data: { units: MTX, traits: buffTraits(traitsMixed(BASE.traits, CARRIES)), config: BASE.config } },
  { nome: 'misto (utils no ✓4) + buff + matriz', data: { units: MTX, traits: buffTraits(traitsMixed(BASE.traits, UTILS)), config: BASE.config } },
  { nome: '✓4 uniforme + buff + matriz', data: { units: MTX, traits: buffTraits(BASE.traits), config: BASE.config } },
];

// Sweep amplo da v0.10 (default): isola cada alavanca e a conjunção.
const SWEEP_SET: { nome: string; data: GameData }[] = [
  { nome: 'baseline (2/4)', data: BASE },
  { nome: '✓3 (2/3)', data: { ...BASE, traits: traitsV3(BASE.traits) } },
  { nome: 'matriz eq.', data: { ...BASE, units: MTX } },
  { nome: '✓3 + matriz', data: { units: MTX, traits: traitsV3(BASE.traits), config: BASE.config } },
  { nome: '✓3 + buff', data: { ...BASE, traits: buffTraits(traitsV3(BASE.traits)) } },
  { nome: '✓3 + buff + matriz', data: { units: MTX, traits: buffTraits(traitsV3(BASE.traits)), config: BASE.config } },
];

// Varredura de MAGNITUDE do buff sobre ✓3 uniforme, matriz atual (--magnitude).
// F=1 é o ✓3 puro. Acha o menor F em que comprometer passa a pagar.
const MAGNITUDE_SET: { nome: string; data: GameData }[] = [1.0, 1.5, 2.0, 2.5].map((F) => ({
  nome: `✓3 + buff ×${F.toFixed(1)}`,
  data: { ...BASE, traits: buffTraits(traitsV3(BASE.traits), F) },
}));

const CONDITIONS = process.argv.includes('--thresholds')
  ? THRESHOLD_SET
  : process.argv.includes('--magnitude')
    ? MAGNITUDE_SET
    : SWEEP_SET;

// Termômetro de "swingy": magnitude de dois efeitos fortes no breakpoint alto.
function feelGauge(): string {
  const dmg = loadTraits().find((t) => t.id === 'cacador')?.thresholds[1]?.effects
    .find((e) => (e as { type: string }).type === 'damageDealtMult') as { value: number } | undefined;
  const hp = loadTraits().find((t) => t.id === 'bola_de_pelo')?.thresholds[1]?.effects
    .find((e) => (e as { type: string }).type === 'hpMult') as { value: number } | undefined;
  const pctOf = (v?: number) => (v ? `+${Math.round((v - 1) * 100)}%` : '—');
  return `dano ${pctOf(dmg?.value)} · HP ${pctOf(hp?.value)}`;
}

console.log(`Sonda de redesign — ${N} partidas/medida, seed base ${SEED_ARG}\n`);
const pct = (f: number, tot: number) => ((f / tot) * 100).toFixed(1);

for (const { nome, data } of CONDITIONS) {
  initGameData(structuredClone(data));
  const pa = perfisEAtivacao();
  const tol = tolerancia();
  const colec = `${pct(pa.first.get('colecionador') ?? 0, pa.n.get('colecionador') ?? 1)}%`;
  const flex = `${pct(pa.first.get('flex') ?? 0, pa.n.get('flex') ?? 1)}%`;
  const rol = `${pct(pa.first.get('rolador') ?? 0, pa.n.get('rolador') ?? 1)}%`;
  const tolStr = tol.map((t) => `λ${t.lambda}:${t.botPct.toFixed(1)}%`).join(' → ');
  const paga = tol[tol.length - 1].botPct > tol[0].botPct ? 'PAGA' : 'não paga';
  console.log(`■ ${nome}   [efeito no ✓ alto: ${feelGauge()}]`);
  console.log(`    colecionador ${colec}   (flex ${flex} · rolador ${rol})`);
  console.log(`    comprometer (1º% do bot-λ; flex≈${tol[0].flexPct.toFixed(0)}%):  ${tolStr}   → ${paga}`);
  console.log(`    breakpoints mortos (<1%):  ${pa.deadBreakpoints} de 16\n`);
}

console.log('Leitura: colecionador sobe e passa alguém → meta se move.');
console.log('         1º% do bot-λ SOBE conforme λ cresce → sacrificar valor por trait passa a pagar.');
