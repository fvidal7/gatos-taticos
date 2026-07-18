// Varredura de duração de partida (prelúdio da Fase 3).
// Testa candidatos de config.playerDamage em N partidas de bots e mede a
// distribuição de rodadas até o fim. Alvo do GDD §2: 8 a 12 rodadas.
//
//   npx tsx src/cli/sweep-damage.ts

import { readFileSync } from 'node:fs';
import { initGameData, resetDataCache, type GameConfig } from '../core/data.js';
import { createMatch } from '../core/match.js';
import { variedBot } from '../core/bot.js';
import type { TraitDef, UnitDef } from '../core/types.js';

function readJson<T>(relPath: string): T {
  return JSON.parse(readFileSync(new URL(`../../data/${relPath}`, import.meta.url), 'utf-8')) as T;
}

const units = readJson<UnitDef[]>('units.json');
const traits = readJson<TraitDef[]>('traits.json');
const baseConfig = readJson<GameConfig>('config.json');

const SEEDS = 300;

interface Candidate {
  label: string;
  playerDamage: GameConfig['playerDamage'];
}

// base(rodada) via schedule (GDD §3.6 v0.14). Flat = uma faixa; escala = cauda.
const flat = (base: number): GameConfig['playerDamage'] => ({
  perSurvivor: 1,
  drawDamage: 1,
  baseByRound: [{ untilRound: 999, base }],
});
const candidates: Candidate[] = [
  { label: 'flat base 0 (pré-v0.14)', playerDamage: flat(0) },
  { label: 'flat base 2 (rejeitado)', playerDamage: flat(2) },
  {
    label: 'escala 1-7:0 / 8-10:1 / 11+:2',
    playerDamage: {
      perSurvivor: 1,
      drawDamage: 1,
      baseByRound: [
        { untilRound: 7, base: 0 },
        { untilRound: 10, base: 1 },
        { untilRound: 999, base: 2 },
      ],
    },
  },
  {
    label: 'escala cedo 1-5:0 / 6-8:1 / 9+:2',
    playerDamage: {
      perSurvivor: 1,
      drawDamage: 1,
      baseByRound: [
        { untilRound: 5, base: 0 },
        { untilRound: 8, base: 1 },
        { untilRound: 999, base: 2 },
      ],
    },
  },
];

function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

console.log(`Sweep de playerDamage — ${SEEDS} partidas de bots por candidato (alvo: 8–12 rodadas)\n`);
console.log('candidato                        mediana  p75  p90   % em 8–12   % > 12 (cauda)');

for (const cand of candidates) {
  resetDataCache();
  initGameData({ units, traits, config: { ...baseConfig, playerDamage: cand.playerDamage } });

  const rounds: number[] = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    const m = createMatch(seed);
    let guard = 0;
    while (m.state.phase === 'prep' && guard++ < 60) m.playRound(variedBot);
    rounds.push(m.state.history.length);
  }
  rounds.sort((a, b) => a - b);
  const inTarget = rounds.filter((r) => r >= 8 && r <= 12).length / rounds.length;
  const tail = rounds.filter((r) => r > 12).length / rounds.length;
  console.log(
    `${cand.label.padEnd(30)}  ${String(percentile(rounds, 50)).padStart(6)}  ${String(percentile(rounds, 75)).padStart(3)}  ${String(percentile(rounds, 90)).padStart(3)}   ${(inTarget * 100).toFixed(0).padStart(7)}%   ${(tail * 100).toFixed(0).padStart(10)}%`,
  );
}
