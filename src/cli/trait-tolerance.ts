// ── Experimento: existe valor de trait deixado na mesa pelo flex? ───────────
// O flex usa trait de forma magra — só desempate entre unidades de valor IGUAL.
// Este experimento varre um bot paramétrico (traitTolerantBot(λ)) que topa abrir
// mão de λ de valor bruto por ganho de trait, mantendo a MESMA compra do flex.
// Mede o 1º lugar do bot-λ contra o flex, no mesmo campo e nas mesmas seeds.
//
// Campo fixo de 4 assentos: [bot-λ, flex, rolador, guloso]. Como só o assento 0
// muda com λ, e no λ de calibração (≈flex) os assentos 0 e 1 são o mesmo bot, a
// diferença (assento0 − assento1) nesse ponto revela o viés de assento; o efeito
// real de λ é a variação dessa diferença conforme λ cresce.
//
// Uso: npm run trait-tolerance -- <partidas> <seed-base>

import { initFromDisk } from './node-data.js';
import { createMatch, type Match } from '../core/match.js';
import { botByProfile, traitTolerantBot } from '../core/bot.js';
import { seedBase } from './seeds.js';
import type { BotFn } from '../core/match.js';

initFromDisk();

const N = Number(process.argv[2] ?? 2000);
const SEED_ARG = Number(process.argv[3] ?? 0);
const SEED_BASE = seedBase(SEED_ARG); // ver src/cli/seeds.ts: bases cruas se sobrepõem
const LAMBDAS = [0.1, 0.5, 1, 2, 3, 5];

interface Seat {
  first: number;
  placeSum: number;
  n: number;
}
const blank = (): Seat => ({ first: 0, placeSum: 0, n: 0 });

function run(seatBots: BotFn[]): Seat[] {
  const seats = seatBots.map(blank);
  for (let i = 0; i < N; i++) {
    const m: Match = createMatch(SEED_BASE + 1_000_000 + i);
    const dispatch: BotFn = (mm, pid) => seatBots[pid](mm, pid);
    let guard = 0;
    while (m.state.phase === 'prep' && guard++ < 60) m.playRound(dispatch);
    for (const p of m.state.players) {
      if (p.placement === null) continue;
      const s = seats[p.id];
      s.n++;
      s.placeSum += p.placement;
      if (p.placement === 1) s.first++;
    }
  }
  return seats;
}

const pct = (s: Seat) => (s.first / s.n) * 100;
const avg = (s: Seat) => s.placeSum / s.n;

console.log(`Experimento de tolerância a trait — ${N} partidas/λ, seed base ${SEED_ARG}`);
console.log('Campo: [bot-λ, flex, rolador, guloso].  λ→0 = rolador; λ pequeno ≈ flex.\n');
console.log('   λ    bot-λ 1º   flex 1º(ref)   Δ(bot−flex)   bot col.méd   flex col.méd');
console.log('  ' + '─'.repeat(72));

for (const lambda of LAMBDAS) {
  const seats = run([
    traitTolerantBot(lambda),
    botByProfile.flex,
    botByProfile.rolador,
    botByProfile.guloso,
  ]);
  const [botL, flex] = seats;
  const delta = pct(botL) - pct(flex);
  console.log(
    `  ${String(lambda).padStart(3)}   ${pct(botL).toFixed(1).padStart(6)}%    ` +
      `${pct(flex).toFixed(1).padStart(6)}%       ${(delta >= 0 ? '+' : '') + delta.toFixed(1).padStart(4)}pp      ` +
      `${avg(botL).toFixed(2)}          ${avg(flex).toFixed(2)}`,
  );
}

console.log(
  '\nLeitura: Δ ≈ 0 em todo λ → o desempate magro do flex já captura o trait disponível.',
);
console.log('         Δ > 0 num λ intermediário → há valor de trait deixado na mesa.');
