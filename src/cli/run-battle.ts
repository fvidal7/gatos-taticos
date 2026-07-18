// Runner de console: monta duas composições de exemplo do GDD, roda a batalha
// e imprime tabuleiro, traits ativos, log de mortes e resultado.
//
//   npm run battle

import { initFromDisk } from './node-data.js';
import { simulateBattle, playerDamage } from '../core/battle.js';
import { createGrid } from '../core/grid.js';
import { loadConfig, unitById } from '../core/data.js';
import type { BattleResult, BattleSetup, Cell } from '../core/types.js';

initFromDisk();

// ── Composições de exemplo (tema Gatos, GDD v0.5) ───────────────────────────
// Time A "Bênção Adormecida": Místicos 3 (✓2, escudo), Dorminhocos 2 (✓2)
// Time B "Garras da Rua": Arranhadores 4 (✓4!), Selvagem 2 (✓2)
const setup: BattleSetup = {
  boardA: [
    { unitId: 'gato_fantasma', stars: 1, cell: { col: 1, row: 0 } },
    { unitId: 'mau', stars: 1, cell: { col: 2, row: 2 } },
    { unitId: 'ragdoll', stars: 2, cell: { col: 2, row: 0 } },
    { unitId: 'savannah', stars: 1, cell: { col: 3, row: 0 } },
    { unitId: 'gato_sombra', stars: 1, cell: { col: 1, row: 1 } },
  ],
  boardB: [
    { unitId: 'vira_lata', stars: 2, cell: { col: 1, row: 0 } },
    { unitId: 'gato_do_mato', stars: 2, cell: { col: 3, row: 0 } },
    { unitId: 'madame', stars: 1, cell: { col: 2, row: 1 } },
    { unitId: 'gato_sombra', stars: 1, cell: { col: 2, row: 2 } },
    { unitId: 'bengal', stars: 1, cell: { col: 0, row: 2 } },
  ],
};

// ── Render ASCII do tabuleiro hexagonal (odd-r: linhas ímpares indentadas) ──
function renderBoard(result: BattleResult, atTick: number, spawnsOnly = false): string {
  const cfg = loadConfig();
  const grid = createGrid(cfg.grid.cols, cfg.grid.rows);
  const pos = new Map<string, string>();
  const dead = new Set<number>();
  const labels = new Map<number, string>();
  const counters: Record<'A' | 'B', number> = { A: 0, B: 0 };

  for (const e of result.events) {
    if (e.t > atTick) break;
    if (spawnsOnly && e.type !== 'spawn') continue;
    if (e.type === 'spawn') {
      const label = `${e.side}${counters[e.side]++}`;
      labels.set(e.idx, label);
      pos.set(grid.key(e.cell), label);
    } else if (e.type === 'move') {
      const label = labels.get(e.idx)!;
      pos.delete(grid.key(e.from));
      pos.set(grid.key(e.to), label);
    } else if (e.type === 'death') {
      dead.add(e.idx);
      for (const [k, v] of pos) if (v === labels.get(e.idx)) pos.delete(k);
    }
  }

  const lines: string[] = [];
  for (let row = 0; row < cfg.grid.rows; row++) {
    const indent = row % 2 === 1 ? '  ' : '';
    const cells: string[] = [];
    for (let col = 0; col < cfg.grid.cols; col++) {
      cells.push(pos.get(`${col},${row}`) ?? '··');
    }
    const sideMark = row < cfg.grid.rowsPerSide ? 'A' : 'B';
    lines.push(`  ${sideMark} ${indent}${cells.join('  ')}`);
    if (row === cfg.grid.rowsPerSide - 1) lines.push('    ' + '─'.repeat(18));
  }
  return lines.join('\n');
}

function fmtTraits(result: BattleResult, side: 'A' | 'B'): string {
  return result.activeTraits[side]
    .map((t) => `${t.nome} ${t.count}${t.activeThreshold ? ` (✓${t.activeThreshold})` : ''}`)
    .join(' · ');
}

// ── Execução ────────────────────────────────────────────────────────────────
const result = simulateBattle(setup);
const names = new Map<number, string>();
for (const e of result.events) {
  if (e.type === 'spawn') {
    const n = result.events.filter((x) => x.type === 'spawn' && x.idx < e.idx && (x as any).side === e.side).length;
    const nome = unitById(e.unitId).nome;
    names.set(e.idx, `${e.side}${n} ${nome}${e.stars > 1 ? ` ${e.stars}★` : ''}`);
  }
}

console.log('═══ MERGE ARENA — simulação de batalha (Fase 1) ═══\n');
console.log(`Time A (Bênção Adormecida):  ${fmtTraits(result, 'A')}`);
console.log(`Time B (Garras da Rua):      ${fmtTraits(result, 'B')}\n`);

console.log('Tabuleiro no início da batalha (pós-teleporte dos Assassinos):\n');
console.log(renderBoard(result, 0, true));

console.log('\nLinha do tempo (mortes):');
for (const e of result.events) {
  if (e.type === 'death') {
    console.log(`  t=${(e.t / 10).toFixed(1)}s  ☠ ${names.get(e.idx)}  (por ${names.get(e.killer)})`);
  }
}

const nAttacks = result.events.filter((e) => e.type === 'attack').length;
const nMoves = result.events.filter((e) => e.type === 'move').length;
const nHeals = result.events.filter((e) => e.type === 'heal').length;

console.log(`\nResultado: ${result.winner === 'draw' ? 'EMPATE' : `vitória do time ${result.winner}`} em ${result.seconds.toFixed(1)}s`);
console.log(`Eventos: ${result.events.length} (${nAttacks} ataques, ${nMoves} movimentos, ${nHeals} curas)`);

if (result.winner !== 'draw') {
  console.log(`Sobreviventes (${result.winner}):`);
  for (const s of result.survivors[result.winner]) {
    console.log(`  ${s.nome}${s.stars > 1 ? ` ${s.stars}★` : ''} — ${s.hp} HP`);
  }
  const dmg = playerDamage(result, 1); // demo de batalha única: rodada 1 (base 0)
  console.log(`Dano ao jogador perdedor: ${Math.max(dmg.A, dmg.B)} HP`);
}

console.log('\nTabuleiro final:\n');
console.log(renderBoard(result, result.ticks));
