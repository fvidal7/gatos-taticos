// ── Onde a HABILIDADE deve morar? (GDD §3.10, pergunta do Felipe) ───────────
// Hoje a mecânica está no ✓4, que ativa em 0,1–0,8% dos tabuleiros: oito
// habilidades construídas e praticamente invisíveis. Esta sonda compara três
// arranjos de threshold, todos em memória (nada tocado em disco):
//
//   A. hoje ......... 2/3/4, habilidade no ✓4
//   B. proposta ..... 2/4,   habilidade no ✓2, stat melhor no ✓4
//   C. intermediária  2/3/4, habilidade no ✓3, amplificada no ✓4
//
// A régua é o teste 2 do §7 na redação nova — EIXOS, não bots: trait (capstone)
// vs fusão (flex) vs economia (streaker). Guloso e colecionador são instrumentos
// (jogam mal por construção) e ficam fora do critério.
//
// A métrica que motivou a pergunta é a última coluna: em que fração dos
// tabuleiros o jogador vê ALGUMA habilidade ativa.
//
// CUIDADO que as três variantes respeitam: o threshold maior SUBSTITUI o menor
// (§3.4). Um tier acima do que carrega a habilidade precisa repeti-la, senão
// avançar de tier TIRA a mecânica.
//
// Uso: npm run threshold-probe -- <partidas> <seed-base>

import { initFromDisk } from './node-data.js';
import { initGameData, loadUnits, loadTraits, loadConfig, type GameData } from '../core/data.js';
import { createMatch } from '../core/match.js';
import { variedBot, profileFor } from '../core/bot.js';
import { resolveTraits } from '../core/traits.js';
import { seedBase } from './seeds.js';
import type { AbilityEffect, TraitAbility, TraitDef, TraitEffect, UnitPlacement } from '../core/types.js';

initFromDisk();
const BASE: GameData = {
  units: structuredClone(loadUnits()),
  traits: structuredClone(loadTraits()),
  config: structuredClone(loadConfig()),
};

const N = Number(process.argv[2] ?? 1200);
const SEED = seedBase(Number(process.argv[3] ?? 1));

// ── Construtores de variante ────────────────────────────────────────────────

const th = (t: TraitDef, count: number) => t.thresholds.find((x) => x.count === count);

/** Efeito de partida que é a "mecânica" do Burguês (ele não passa pela máquina). */
const MECANICA_BURGUES = 'freeRerollsPerRound';
const semMecanicaBurgues = (efeitos: TraitEffect[]) =>
  efeitos.filter((e) => e.type !== MECANICA_BURGUES);
const mecanicaBurgues = (t: TraitDef): TraitEffect[] =>
  (th(t, 4)?.effects ?? []).filter((e) => e.type === MECANICA_BURGUES);

/** Amplia as magnitudes de uma habilidade por F (multiplicadores escalam o excesso sobre 1). */
function amplify(ability: TraitAbility, F: number): TraitAbility {
  const efeitos = structuredClone(ability.effects).map((e: AbilityEffect) => {
    switch (e.type) {
      case 'stun': e.ticks = Math.round(e.ticks * F); break;
      case 'aoeDamage': e.damage = Math.round(e.damage * F); break;
      case 'healPct': e.pct = e.pct * F; break;
      case 'reviveOnce': e.pct = Math.min(1, e.pct * F); break;
      case 'hasteBurst': e.mult = 1 + (e.mult - 1) * F; break;
      case 'critNextAttack': e.mult = 1 + (e.mult - 1) * F; break;
      case 'markTarget': e.damageMult = 1 + ((e.damageMult ?? 1) - 1) * F; break;
      case 'wakeTrait': break; // sem parâmetro
    }
    return e;
  });
  return { ...structuredClone(ability), effects: efeitos };
}

/** B — 2/4: mecânica no ✓2; ✓4 = os stats de hoje do ✓3, repetindo a mecânica. */
function traits2e4(base: TraitDef[]): TraitDef[] {
  return structuredClone(base).map((t) => {
    const dois = th(t, 2)!;
    const tres = th(t, 3)!;
    const quatro = th(t, 4)!;
    const ability = quatro.ability;
    const mec = mecanicaBurgues(t); // só o Burguês tem

    t.thresholds = [
      { count: 2, effects: [...dois.effects, ...mec], ...(ability ? { ability } : {}), desc: dois.desc },
      {
        count: 4,
        // "stats melhores", como o ✓3 funciona hoje — e a mecânica REPETIDA,
        // senão chegar a 4 distintas tiraria a habilidade que 2 já davam
        effects: [...semMecanicaBurgues(tres.effects), ...mec],
        ...(ability ? { ability } : {}),
        desc: tres.desc,
      },
    ];
    return t;
  });
}

/** C — 2/3/4: mecânica no ✓3; ✓4 = mesma mecânica amplificada (mesmos stats). */
function traitsMecanicaNoTres(base: TraitDef[], F = 1.5): TraitDef[] {
  return structuredClone(base).map((t) => {
    const tres = th(t, 3)!;
    const quatro = th(t, 4)!;
    const ability = quatro.ability;
    const mec = mecanicaBurgues(t);

    tres.effects = [...semMecanicaBurgues(tres.effects), ...mec];
    if (ability) tres.ability = ability;

    quatro.effects = [
      ...semMecanicaBurgues(tres.effects),
      // Burguês amplificado = mais rerolls grátis (a mecânica dele é numérica)
      ...mec.map((e) => ({ ...e, value: Math.round((e.value ?? 1) * 2) })),
    ];
    if (ability) quatro.ability = amplify(ability, F);
    return t;
  });
}

// ── Medição ─────────────────────────────────────────────────────────────────

interface Medida {
  first: Map<string, number>;
  n: Map<string, number>;
  /** ativação por chave `traitId✓N` */
  ativacao: Map<string, number>;
  boards: number;
  /** tabuleiros com ao menos uma habilidade ativa */
  comHabilidade: number;
}

function medir(): Medida {
  const first = new Map<string, number>();
  const n = new Map<string, number>();
  const ativacao = new Map<string, number>();
  let boards = 0;
  let comHabilidade = 0;

  for (let i = 0; i < N; i++) {
    const m = createMatch(SEED + i);
    const ultimo = new Map<number, UnitPlacement[]>();
    let guard = 0;
    while (m.state.phase === 'prep' && guard++ < 60) {
      m.playRound(variedBot);
      for (const p of m.state.players) {
        if (p.alive) {
          ultimo.set(
            p.id,
            p.board.map((b) => ({ unitId: b.unit.unitId, stars: b.unit.stars, cell: { ...b.cell } })),
          );
        }
      }
    }
    for (const p of m.state.players) {
      if (p.placement === null) continue;
      const perfil = profileFor(m.state.seed, p.id);
      n.set(perfil, (n.get(perfil) ?? 0) + 1);
      if (p.placement === 1) first.set(perfil, (first.get(perfil) ?? 0) + 1);

      const board = ultimo.get(p.id);
      if (!board || board.length === 0) continue;
      boards++;
      const ctx = resolveTraits(board);
      for (const t of ctx.active) {
        if (t.activeThreshold === null) continue;
        const key = `${t.traitId}✓${t.activeThreshold}`;
        ativacao.set(key, (ativacao.get(key) ?? 0) + 1);
      }
      if (ctx.abilities.length > 0) comHabilidade++;
    }
  }
  return { first, n, ativacao, boards, comHabilidade };
}

// ── Relatório ───────────────────────────────────────────────────────────────

const CONFIGS: { nome: string; traits: TraitDef[] }[] = [
  { nome: 'A. hoje ............ 2/3/4, habilidade no ✓4', traits: BASE.traits },
  { nome: 'B. proposta ........ 2/4,   habilidade no ✓2', traits: traits2e4(BASE.traits) },
  { nome: 'C. intermediária ... 2/3/4, habilidade no ✓3', traits: traitsMecanicaNoTres(BASE.traits) },
];

const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0);

console.log(`Sonda de thresholds — ${N} partidas por arranjo, seed-base ${process.argv[3] ?? 1}\n`);
console.log('Eixos (teste 2 na redação nova): trait = capstone · fusão = flex · economia = streaker.');
console.log('Guloso e colecionador são instrumentos e ficam fora do critério.\n');

for (const { nome, traits } of CONFIGS) {
  initGameData({ ...BASE, traits: structuredClone(traits) });
  const r = medir();

  const taxa = (perfil: string) => pct(r.first.get(perfil) ?? 0, r.n.get(perfil) ?? 1);
  const trait = taxa('capstone');
  const fusao = taxa('flex');
  const econ = taxa('streaker');
  const eixos = [trait, fusao, econ];
  const razao = Math.max(...eixos) / Math.min(...eixos);

  // ativação por tier (média entre os 8 traits) e breakpoints mortos
  const porTier = new Map<number, number[]>();
  let mortos = 0;
  let total = 0;
  for (const t of loadTraits()) {
    for (const bp of t.thresholds) {
      total++;
      const a = pct(r.ativacao.get(`${t.id}✓${bp.count}`) ?? 0, r.boards);
      if (!porTier.has(bp.count)) porTier.set(bp.count, []);
      porTier.get(bp.count)!.push(a);
      if (a < 1) mortos++;
    }
  }
  const media = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const tiers = [...porTier.keys()]
    .sort((a, b) => a - b)
    .map((c) => `✓${c} ${media(porTier.get(c)!).toFixed(1)}%`)
    .join(' · ');

  console.log(`■ ${nome}`);
  console.log(
    `    eixos:  trait ${trait.toFixed(1)}%  ·  fusão ${fusao.toFixed(1)}%  ·  economia ${econ.toFixed(1)}%` +
      `   → ${razao.toFixed(1)}×  ${razao <= 2 ? 'PASSA' : 'reprova'}`,
  );
  console.log(`    ativação média por tier:  ${tiers}   (breakpoints mortos <1%: ${mortos} de ${total})`);
  console.log(
    `    HABILIDADE VISÍVEL em ${pct(r.comHabilidade, r.boards).toFixed(1)}% dos tabuleiros\n`,
  );
}

console.log('Leitura: "habilidade visível" é a pergunta que motivou a sonda — de que adianta');
console.log('         mecânica que o jogador não vê. O critério de eixos é o teste 2 do §7.');
