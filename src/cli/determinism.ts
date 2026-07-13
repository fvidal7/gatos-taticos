// Critério de aceite da Fase 1 (GDD seção 7):
// "1000 batalhas com mesma seed produzem resultado idêntico."
//
//   npm run determinism
//
// Parte 1: o MESMO confronto rodado 1000 vezes gera exatamente o mesmo hash.
// Parte 2: 200 confrontos aleatórios distintos, cada um rodado 2x — os pares
//          devem bater (garante que o determinismo não depende de um caso).

import { createHash } from 'node:crypto';
import { initFromDisk } from './node-data.js';
import { simulateBattle } from '../core/battle.js';
import { randomBoard } from './gen.js';
import type { BattleSetup } from '../core/types.js';

initFromDisk();

const hash = (setup: BattleSetup): string =>
  createHash('sha256').update(JSON.stringify(simulateBattle(setup))).digest('hex');

// ── Parte 1 ──
const fixed: BattleSetup = { boardA: randomBoard(1000, 6), boardB: randomBoard(2000, 6) };
const t0 = performance.now();
const first = hash(fixed);
let identical = true;
for (let i = 1; i < 1000; i++) {
  if (hash(fixed) !== first) { identical = false; break; }
}
const dt1 = performance.now() - t0;
console.log(`Parte 1 — mesmo confronto ×1000: ${identical ? 'PASS' : 'FAIL'} (${dt1.toFixed(0)}ms, ${(dt1 / 1000).toFixed(2)}ms/batalha)`);

// ── Parte 2 ──
const t1 = performance.now();
let mismatches = 0;
for (let i = 0; i < 200; i++) {
  const setup: BattleSetup = { boardA: randomBoard(i * 2 + 1, 5), boardB: randomBoard(i * 2 + 2, 5) };
  if (hash(setup) !== hash(setup)) mismatches++;
}
const dt2 = performance.now() - t1;
console.log(`Parte 2 — 200 confrontos aleatórios ×2: ${mismatches === 0 ? 'PASS' : `FAIL (${mismatches} divergências)`} (${dt2.toFixed(0)}ms)`);

if (!identical || mismatches > 0) process.exit(1);
console.log('\nCritério de aceite da Fase 1: ATENDIDO ✓');
