// ── Etapa 0 da v0.19: o capstone ✓4 é ALCANÇÁVEL? ───────────────────────────
// O §8 decisão 0 travou a forma do capstone (4 membros distintos → habilidade)
// e a sequência (✓3+buff → matriz → ✓4). A matriz foi DESCARTADA na v0.12, e
// era ela quem tornaria os 4 membros colecionáveis. Antes de projetar oito
// habilidades, esta sonda responde a pergunta que decide se elas nascem vivas:
//
//   com um bot que REALMENTE persegue um capstone, quantos tabuleiros chegam
//   a 4 distintas de um mesmo trait? e a que preço?
//
// Por que não dá para responder com o `balance`: a ativação que ele reporta é a
// de bots que não perseguem (só o colecionador tenta, e ele espalha cobertura
// por todos os traits em vez de comprometer com um). É a lição do streaker —
// sem um bot que joga PARA o eixo, a régua bot-vs-bot não vê o eixo.
//
// Nada é escrito em disco: o ✓4 NÃO é adicionado ao traits.json (o §8 proíbe
// tier vazio). Mede-se a composição dos tabuleiros, que é o que decide
// atingibilidade — o bônus não muda quantas distintas cabem no campo.
//
// Condições comparadas:
//   base       — regras atuais (campo 3→6)
//   campo 7    — boardLimitMax 7, subindo também na rodada 9 (alavanca (b))
//
// E três leituras da MESMA partida, as três formas de capstone na mesa:
//   ✓4 puro    — 4 membros distintos em campo             (forma travada no §8)
//   ✓3+fusão   — 3 distintos com pelo menos um deles 2★+  (alavanca (c): trait
//                e fusão deixam de disputar os mesmos slots)
//   ✓3 puro    — 3 distintos (o que já existe hoje, de referência)
//
// Uso: npm run capstone-probe -- <partidas por trait> <seed-base>

import { initFromDisk } from './node-data.js';
import { initGameData, loadUnits, loadTraits, loadConfig, unitById, type GameData } from '../core/data.js';
import { createMatch } from '../core/match.js';
import { capstoneHunterBot, botByProfile } from '../core/bot.js';
import { seedBase } from './seeds.js';
import type { BotFn } from '../core/match.js';
import type { PlacedUnit } from '../core/types.js';

initFromDisk();
const BASE: GameData = {
  units: structuredClone(loadUnits()),
  traits: structuredClone(loadTraits()),
  config: structuredClone(loadConfig()),
};

const N = Number(process.argv[2] ?? 300);
const SEED_ARG = Number(process.argv[3] ?? 0);
const SEED = seedBase(SEED_ARG); // ver src/cli/seeds.ts: bases cruas se sobrepõem

// Campo 7: mais um slot no late game — a alavanca (b) de atingibilidade.
// Com campo 6, 4 distintas deixam 2 slots para fundir; com 7, deixam 3.
const CONFIG_CAMPO7 = structuredClone(BASE.config);
CONFIG_CAMPO7.player.boardLimitMax = 7;
CONFIG_CAMPO7.player.boardLimitUpRounds = [3, 5, 7, 9];

// O caçador gasta como o flex por padrão (só o compromisso muda); a condição
// `agressivo` afrouxa os rerolls para medir o TETO de atingibilidade.
const CONDICOES: { nome: string; data: GameData; agressivo: boolean }[] = [
  { nome: 'base — compra igual à do flex', data: BASE, agressivo: false },
  { nome: 'base — reroll agressivo (teto)', data: BASE, agressivo: true },
  { nome: 'campo 7 (sobe na R9) — compra igual à do flex', data: { ...BASE, config: CONFIG_CAMPO7 }, agressivo: false },
];

interface Medida {
  trait: string;
  /** % de tabuleiros finais com 4 membros distintos do trait alvo */
  pct4: number;
  /** % que chegou a 4 distintas em ALGUMA rodada (teto otimista) */
  pct4Ever: number;
  /** % com 3 distintas E pelo menos uma delas fundida (2★+) */
  pct3Fusao: number;
  /** % com 3 distintas (o breakpoint de hoje) */
  pct3: number;
  /** rodada mediana em que o 4º distinto entrou (null = nunca, na mediana) */
  rodada4: number | null;
  /** 1º lugar do caçador no assento 0 (comparar com o CONTROLE, não com o flex do assento 1) */
  cacadorPct: number;
}

/** Distintas do trait alvo em campo, e quantas delas estão fundidas. */
function contaAlvo(board: PlacedUnit[], traitId: string): { distintas: number; fundidas: number } {
  const distintas = new Set<string>();
  const fundidas = new Set<string>();
  for (const b of board) {
    if (!unitById(b.unit.unitId).traits.includes(traitId)) continue;
    distintas.add(b.unit.unitId);
    if (b.unit.stars >= 2) fundidas.add(b.unit.unitId);
  }
  return { distintas: distintas.size, fundidas: fundidas.size };
}

function mediana(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Os assentos 1–3 são os mesmos no caçador e no controle: só o 0 muda. */
const OPONENTES: BotFn[] = [botByProfile.flex, botByProfile.rolador, botByProfile.guloso];

// Trait que nenhuma unidade tem: liga o MESMO caçador com o compromisso
// desligado (mesmos knobs de reroll, mesma ordem de compra por valor, mesmo
// TeamSelector caindo em valor bruto). É o controle que isola o compromisso —
// o flex do roster serve de referência, mas difere também nos rerolls.
const SEM_COMPROMISSO = '__nenhum__';

/**
 * CONTROLE do preço de comprometer: as MESMAS partidas com o flex (o melhor
 * perfil do roster) no assento 0. O assento tem viés — comparar o caçador do
 * assento 0 com o flex do assento 1 mediria o assento, não a estratégia (é a
 * armadilha nº 3 do CLAUDE.md, confrontos injustos). Só a política do assento 0
 * muda entre esta função e `medir`.
 */
function medirControle(): number {
  const seats: BotFn[] = [botByProfile.flex, ...OPONENTES];
  const dispatch: BotFn = (m, pid) => seats[pid](m, pid);
  let primeiro = 0;
  for (let i = 0; i < N; i++) {
    const match = createMatch(SEED + 7_000_000 + i);
    let guard = 0;
    while (match.state.phase === 'prep' && guard++ < 60) match.playRound(dispatch);
    if (match.state.players[0].placement === 1) primeiro++;
  }
  return (primeiro / N) * 100;
}

/**
 * N partidas com o caçador do trait no assento 0 e flex/rolador/guloso nos
 * outros. As seeds são as mesmas do controle, e o único fator que muda é a
 * política do assento 0.
 */
function medir(traitId: string, agressivo: boolean): Medida {
  const seats: BotFn[] = [capstoneHunterBot(traitId, agressivo), ...OPONENTES];
  const dispatch: BotFn = (m, pid) => seats[pid](m, pid);

  let n4 = 0;
  let n4Ever = 0;
  let n3Fusao = 0;
  let n3 = 0;
  let cacador1 = 0;
  const rodadasDo4: number[] = [];

  for (let i = 0; i < N; i++) {
    const match = createMatch(SEED + 7_000_000 + i);
    let ultimo: PlacedUnit[] = [];
    let chegouA4 = false;
    let rodada4: number | null = null;
    let guard = 0;
    while (match.state.phase === 'prep' && guard++ < 60) {
      match.playRound(dispatch);
      const p = match.state.players[0];
      if (!p.alive) continue;
      ultimo = p.board.map((b) => ({ unit: { ...b.unit }, cell: { ...b.cell } }));
      const { distintas } = contaAlvo(ultimo, traitId);
      if (distintas >= 4 && !chegouA4) {
        chegouA4 = true;
        rodada4 = match.state.round;
      }
    }

    const { distintas, fundidas } = contaAlvo(ultimo, traitId);
    if (distintas >= 4) n4++;
    if (distintas >= 3) n3++;
    if (distintas >= 3 && fundidas >= 1) n3Fusao++;
    if (chegouA4) {
      n4Ever++;
      if (rodada4 !== null) rodadasDo4.push(rodada4);
    }
    if (match.state.players[0].placement === 1) cacador1++;
  }

  const pct = (x: number) => (x / N) * 100;
  return {
    trait: traitId,
    pct4: pct(n4),
    pct4Ever: pct(n4Ever),
    pct3Fusao: pct(n3Fusao),
    pct3: pct(n3),
    rodada4: mediana(rodadasDo4),
    cacadorPct: pct(cacador1),
  };
}

// ── Relatório ────────────────────────────────────────────────────────────────

console.log(`Sonda de capstone — ${N} partidas por trait, seed base ${SEED}`);
console.log('O caçador (assento 0) persegue UM trait desde a R1; flex/rolador/guloso nos outros.\n');

const nomeDoTrait = new Map(BASE.traits.map((t) => [t.id, t.nome]));
const pp = (x: number) => `${x.toFixed(1)}%`;

for (const { nome, data, agressivo } of CONDICOES) {
  initGameData(structuredClone(data));
  const flexRef = medirControle();
  const controle = medir(SEM_COMPROMISSO, agressivo).cacadorPct;
  const linhas = BASE.traits.map((t) => medir(t.id, agressivo));

  console.log(`■ ${nome}`);
  console.log(
    `  controle (mesmo bot, sem compromisso): ${pp(controle)} de 1º` +
      `   ·   referência flex do roster: ${pp(flexRef)}`,
  );
  console.log(
    `  ${'trait'.padEnd(16)}${'✓4 final'.padStart(9)}${'✓4 já teve'.padStart(12)}` +
      `${'✓3+fusão'.padStart(10)}${'✓3'.padStart(8)}${'R do ✓4'.padStart(9)}` +
      `${'caçador 1º'.padStart(12)}${'Δ controle'.padStart(12)}`,
  );
  for (const l of linhas.sort((a, b) => b.pct4 - a.pct4)) {
    const delta = l.cacadorPct - controle;
    console.log(
      `  ${(nomeDoTrait.get(l.trait) ?? l.trait).padEnd(16)}` +
        `${pp(l.pct4).padStart(9)}${pp(l.pct4Ever).padStart(12)}` +
        `${pp(l.pct3Fusao).padStart(10)}${pp(l.pct3).padStart(8)}` +
        `${(l.rodada4 === null ? '—' : l.rodada4.toFixed(0)).padStart(9)}` +
        `${pp(l.cacadorPct).padStart(12)}${`${delta >= 0 ? '+' : ''}${delta.toFixed(1)} pp`.padStart(12)}`,
    );
  }
  const med = (f: (l: Medida) => number) => mediana(linhas.map(f))!;
  const dMed = med((l) => l.cacadorPct) - controle;
  console.log(
    `  ${'— mediana —'.padEnd(16)}${pp(med((l) => l.pct4)).padStart(9)}` +
      `${pp(med((l) => l.pct4Ever)).padStart(12)}${pp(med((l) => l.pct3Fusao)).padStart(10)}` +
      `${pp(med((l) => l.pct3)).padStart(8)}${''.padStart(9)}` +
      `${pp(med((l) => l.cacadorPct)).padStart(12)}` +
      `${`${dMed >= 0 ? '+' : ''}${dMed.toFixed(1)} pp`.padStart(12)}\n`,
  );
}

console.log('Leitura:');
console.log('  ✓4 final ≥ ~10% → o capstone nasce alcançável na forma travada (4 distintas).');
console.log('  ✓4 << ✓3+fusão  → a forma (c) (3 distintas + 1 fundida) é a alcançável.');
console.log('  Δ controle = PREÇO de comprometer, isolado (mesmo bot, mesmos rerolls, sem');
console.log('  trait alvo), com o payoff que já existe (✓2/✓3) e sem nenhum ✓4.');
console.log('  Δ negativo → a habilidade precisa valer pelo menos isso para o eixo pagar.');
