// ── O eixo econômico pode subir sem quebrar os outros? (teste 2 do §7) ───────
// O teste 2 reprova em 2,37×, e o piso é a ECONOMIA (streaker ~20% de 1º lugar
// contra o trait em ~46%; para caber em 2× ela precisaria de ~23%). Antes de
// mexer em número, uma checagem de instrumento (armadilha 6: a régua de um eixo
// tem de jogar a MELHOR versão dele) já foi feita: dar ao streaker o desempate
// de trait do flex rende só +0,6 a +1,4 pp — a lacuna é real, não do bot.
//
// Esta sonda mede alavancas da economia, todas em memória (nada tocado em
// disco), com a mesma régua de eixos: trait = capstone · fusão = flex ·
// economia = streaker. Mais a duração da partida, porque renda maior tende a
// esticá-la (e o ajuste compensatório mora no dano, §3.6).
//
// As linhas [instrumento] não são regra, são o BOT: se uma delas sobe sozinha,
// é o bot que joga mal o eixo, e mexer no número antes seria medir a caricatura
// (armadilha 6). Motivo concreto: subir o teto de juros muda o elixir em ~75%
// das partidas e a colocação em NENHUMA (100 partidas) — os bots não convertem
// renda extra em força, porque o reroll por turno é travado (1 a 3).
//
// Uso: npm run economy-probe -- <partidas> <seed-base>

import { initFromDisk } from './node-data.js';
import { initGameData, loadConfig, loadTraits, loadUnits, type GameConfig, type GameData } from '../core/data.js';
import { createMatch } from '../core/match.js';
import { profileFor, variedBot } from '../core/bot.js';
import { seedBase } from './seeds.js';

initFromDisk();
const BASE: GameData = {
  units: structuredClone(loadUnits()),
  traits: structuredClone(loadTraits()),
  config: structuredClone(loadConfig()),
};

const N = Number(process.argv[2] ?? 1500);
const SEED = seedBase(Number(process.argv[3] ?? 1));

type Ajuste = (c: GameConfig) => void;

const VARIANTES: { nome: string; ajuste: Ajuste }[] = [
  { nome: 'hoje ........................ juros teto 2 · streak 1/2/3', ajuste: () => {} },
  {
    nome: 'juros teto 3 ................ (+1 de renda máx. sem streak)',
    ajuste: (c) => {
      c.economy.interestCap = 3;
    },
  },
  {
    nome: 'streak +1 por degrau ........ 2/3/4',
    ajuste: (c) => {
      c.economy.streakThresholds = [
        { at: 2, bonus: 2 },
        { at: 3, bonus: 3 },
        { at: 4, bonus: 4 },
      ];
    },
  },
  {
    nome: 'streak no topo .............. 1/2/4 (só a sequência longa paga mais)',
    ajuste: (c) => {
      c.economy.streakThresholds = [
        { at: 2, bonus: 1 },
        { at: 3, bonus: 2 },
        { at: 4, bonus: 4 },
      ];
    },
  },
  {
    nome: 'juros teto 3 + streak 2/3/4',
    ajuste: (c) => {
      c.economy.interestCap = 3;
      c.economy.streakThresholds = [
        { at: 2, bonus: 2 },
        { at: 3, bonus: 3 },
        { at: 4, bonus: 4 },
      ];
    },
  },
  {
    nome: '[instrumento] streaker com spike na R7 (regras de hoje)',
    ajuste: (c) => {
      c.bots.streakerRoundSpike = 7;
    },
  },
  {
    nome: '[instrumento] streaker gasta tudo no spike (8 rerolls)',
    ajuste: (c) => {
      c.bots.streakerSpikeRerolls = 8;
    },
  },
  {
    nome: 'juros teto 3 + [instrumento] 8 rerolls no spike',
    ajuste: (c) => {
      c.economy.interestCap = 3;
      c.bots.streakerSpikeRerolls = 8;
    },
  },
];

interface Medida {
  first: Map<string, number>;
  n: Map<string, number>;
  rodadas: number[];
}

function medir(): Medida {
  const first = new Map<string, number>();
  const n = new Map<string, number>();
  const rodadas: number[] = [];
  for (let i = 0; i < N; i++) {
    const m = createMatch(SEED + i);
    let guard = 0;
    while (m.state.phase === 'prep' && guard++ < 60) m.playRound(variedBot);
    rodadas.push(m.state.round);
    for (const p of m.state.players) {
      if (p.placement === null) continue;
      const perfil = profileFor(m.state.seed, p.id);
      n.set(perfil, (n.get(perfil) ?? 0) + 1);
      if (p.placement === 1) first.set(perfil, (first.get(perfil) ?? 0) + 1);
    }
  }
  return { first, n, rodadas };
}

const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0);
const quantil = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.floor(q * (xs.length - 1))];

console.log(`Sonda de economia — ${N} partidas por variante, seed-base ${process.argv[3] ?? 1}`);
console.log('Eixos (teste 2 do §7): trait = capstone · fusão = flex · economia = streaker.\n');

for (const { nome, ajuste } of VARIANTES) {
  const config = structuredClone(BASE.config);
  ajuste(config);
  initGameData({ ...BASE, config });
  const r = medir();

  const taxa = (perfil: string) => pct(r.first.get(perfil) ?? 0, r.n.get(perfil) ?? 1);
  const trait = taxa('capstone');
  const fusao = taxa('flex');
  const econ = taxa('streaker');
  const razao = Math.max(trait, fusao, econ) / Math.min(trait, fusao, econ);

  console.log(`■ ${nome}`);
  console.log(
    `    eixos:  trait ${trait.toFixed(1)}%  ·  fusão ${fusao.toFixed(1)}%  ·  economia ${econ.toFixed(1)}%` +
      `   → ${razao.toFixed(2)}×  ${razao <= 2 ? 'PASSA' : 'reprova'}`,
  );
  console.log(
    `    economista ${taxa('economista').toFixed(1)}% · duração: mediana ${quantil(r.rodadas, 0.5)} rodadas, ` +
      `p90 ${quantil(r.rodadas, 0.9)}, >12 em ${pct(r.rodadas.filter((x) => x > 12).length, r.rodadas.length).toFixed(1)}%\n`,
  );
}

initGameData(BASE);
console.log('Leitura: a régua é o teste 2 (nenhum eixo com mais de 2× a taxa de outro) SEM');
console.log('         esticar a partida (alvo 8–12 rodadas, §2). Variante que passa por derrubar');
console.log('         o trait ou a fusão está nivelando por baixo — o alvo é subir o piso.');
