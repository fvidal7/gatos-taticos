// Varredura de duração de partida (prelúdio da Fase 3).
// Testa candidatos de config.playerDamage em N partidas de bots e mede a
// distribuição de rodadas até o fim. Alvo do GDD §2: 8 a 12 rodadas.
//
//   npx tsx src/cli/sweep-damage.ts

import { readFileSync } from 'node:fs';
import { initGameData, resetDataCache, type GameConfig } from '../core/data.js';
import { createMatch } from '../core/match.js';
import { greedyBot } from '../core/bot.js';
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

const candidates: Candidate[] = [
  { label: 'atual  base 2 + 1/sobrev.', playerDamage: { base: 2, perSurvivor: 1, drawDamage: 1 } },
  { label: 'suave  base 1 + 1/sobrev.', playerDamage: { base: 1, perSurvivor: 1, drawDamage: 1 } },
  { label: 'mínimo base 0 + 1/sobrev.', playerDamage: { base: 0, perSurvivor: 1, drawDamage: 1 } },
  { label: 'fixo   base 3 + 0/sobrev.', playerDamage: { base: 3, perSurvivor: 0, drawDamage: 1 } },
];

function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

console.log(`Sweep de playerDamage — ${SEEDS} partidas de bots por candidato (alvo: 8–12 rodadas)\n`);
console.log('candidato                     p25  mediana  p75   média   % em 8–12');

for (const cand of candidates) {
  resetDataCache();
  initGameData({ units, traits, config: { ...baseConfig, playerDamage: cand.playerDamage } });

  const rounds: number[] = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    const m = createMatch(seed);
    let guard = 0;
    while (m.state.phase === 'prep' && guard++ < 60) m.playRound(greedyBot);
    rounds.push(m.state.history.length);
  }
  rounds.sort((a, b) => a - b);
  const mean = rounds.reduce((s, r) => s + r, 0) / rounds.length;
  const inTarget = rounds.filter((r) => r >= 8 && r <= 12).length / rounds.length;
  console.log(
    `${cand.label}   ${String(percentile(rounds, 25)).padStart(3)}  ${String(percentile(rounds, 50)).padStart(6)}  ${String(percentile(rounds, 75)).padStart(3)}   ${mean.toFixed(1).padStart(5)}   ${(inTarget * 100).toFixed(0).padStart(6)}%`,
  );
}
