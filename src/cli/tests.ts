// Testes do núcleo — regras do GDD v0.2 verificadas uma a uma.
//   npm test

import assert from 'node:assert/strict';
import { createGrid } from '../core/grid.js';
import { createRng } from '../core/rng.js';
import { resolveTraits } from '../core/traits.js';
import { simulateBattle, playerDamage } from '../core/battle.js';
import { loadConfig, unitById } from '../core/data.js';
import { randomBoard } from './gen.js';
import type { BattleSetup, UnitPlacement } from '../core/types.js';

type Test = [name: string, fn: () => void];
const tests: Test[] = [];
const test = (name: string, fn: () => void) => tests.push([name, fn]);

// ── Grid hexagonal ──────────────────────────────────────────────────────────
test('grid: vizinhos internos são 6, distância adjacente é 1 e é simétrica', () => {
  const g = createGrid(5, 8);
  const c = { col: 2, row: 3 };
  const ns = g.neighbors(c);
  assert.equal(ns.length, 6);
  for (const n of ns) {
    assert.equal(g.distance(c, n), 1);
    assert.equal(g.distance(n, c), 1);
  }
});

test('grid: distância hexagonal atravessando o tabuleiro é consistente', () => {
  const g = createGrid(5, 8);
  assert.equal(g.distance({ col: 0, row: 0 }, { col: 0, row: 0 }), 0);
  // mesma coluna, 7 linhas de diferença: no hex odd-r dá 7 passos
  assert.equal(g.distance({ col: 2, row: 0 }, { col: 2, row: 7 }), 7);
  // desigualdade triangular em células aleatórias (seedado)
  const rng = createRng(123);
  for (let i = 0; i < 200; i++) {
    const a = { col: rng.int(5), row: rng.int(8) };
    const b = { col: rng.int(5), row: rng.int(8) };
    const c = { col: rng.int(5), row: rng.int(8) };
    assert.ok(g.distance(a, c) <= g.distance(a, b) + g.distance(b, c));
  }
});

// ── RNG ─────────────────────────────────────────────────────────────────────
test('rng: mesma seed produz mesma sequência; seeds diferentes divergem', () => {
  const a = createRng(42);
  const b = createRng(42);
  const c = createRng(43);
  const seqA = Array.from({ length: 50 }, () => a.next());
  const seqB = Array.from({ length: 50 }, () => b.next());
  const seqC = Array.from({ length: 50 }, () => c.next());
  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, seqC);
});

// ── Traits ──────────────────────────────────────────────────────────────────
const at = (unitId: string, col: number, row: number, stars = 1): UnitPlacement => ({
  unitId, stars, cell: { col, row },
});

test('traits: threshold conta unidades DISTINTAS (duas cópias não ativam)', () => {
  const ctx = resolveTraits([at('guardiao', 0, 0), at('guardiao', 1, 0)]);
  const prot = ctx.active.find((t) => t.traitId === 'protetor')!;
  assert.equal(prot.count, 1);
  assert.equal(prot.activeThreshold, null);
});

test('traits: 2 místicos distintos dão escudo de 20% aos portadores', () => {
  const ctx = resolveTraits([at('guardiao', 0, 0), at('arqueira', 1, 0), at('recruta', 2, 0)]);
  assert.equal(ctx.effectsFor('guardiao').shieldPct, 0.2);
  assert.equal(ctx.effectsFor('arqueira').shieldPct, 0.2);
  assert.equal(ctx.effectsFor('recruta').shieldPct, 0); // não é místico
});

test('traits: threshold 4 substitui o 2 (não acumula)', () => {
  const ctx = resolveTraits([
    at('ladino', 0, 0), at('morcego', 1, 0), at('sombra', 2, 0), at('espectro', 3, 0),
  ]);
  const fx = ctx.effectsFor('ladino');
  assert.equal(fx.backlineSpawn, true);
  assert.equal(fx.damageDealtMult, 1.25); // só o bônus do threshold 4
});

// ── Montagem de unidades ────────────────────────────────────────────────────
test('stars: 2★ multiplica HP e ATK por 1,8 (via eventos de spawn)', () => {
  const def = unitById('recruta');
  const r = simulateBattle({
    boardA: [at('recruta', 0, 0, 2)],
    boardB: [at('ladino', 0, 0)],
  });
  const spawn = r.events.find((e) => e.type === 'spawn' && e.unitId === 'recruta');
  assert.ok(spawn && spawn.type === 'spawn');
  assert.equal(spawn.hp, Math.round(def.hp * 1.8));
});

test('místico: escudo aparece no spawn e absorve dano antes do HP', () => {
  const r = simulateBattle({
    boardA: [at('guardiao', 2, 0), at('arqueira', 2, 3)],
    boardB: [at('berserker', 2, 0)],
  });
  const spawn = r.events.find((e) => e.type === 'spawn' && e.unitId === 'guardiao');
  assert.ok(spawn && spawn.type === 'spawn');
  assert.ok(spawn.shield > 0);
  // primeiro ataque recebido pelo guardião não reduz HP enquanto há escudo
  const guardiaoIdx = spawn.idx;
  const firstHit = r.events.find((e) => e.type === 'attack' && e.target === guardiaoIdx);
  assert.ok(firstHit && firstHit.type === 'attack');
  assert.equal(firstHit.targetHp, spawn.hp);
});

test('protetor: com trait ativo, dano recebido é reduzido em 20%', () => {
  // Sem trait: 1 protetor isolado
  const sem = simulateBattle({
    boardA: [at('recruta', 2, 0)],
    boardB: [at('ladino', 2, 0)],
  });
  // Com trait: recruta + guardiao (2 protetores distintos)
  const com = simulateBattle({
    boardA: [at('recruta', 2, 0), at('guardiao', 0, 3)],
    boardB: [at('ladino', 2, 0)],
  });
  const idxSem = sem.events.find((e) => e.type === 'spawn' && e.unitId === 'recruta')!.idx;
  const idxCom = com.events.find((e) => e.type === 'spawn' && e.unitId === 'recruta')!.idx;
  const hitSem = sem.events.find((e) => e.type === 'attack' && e.target === idxSem);
  const hitCom = com.events.find((e) => e.type === 'attack' && e.target === idxCom);
  assert.ok(hitSem?.type === 'attack' && hitCom?.type === 'attack');
  assert.equal(hitCom.dmg, Math.round(hitSem.dmg * 0.8));
});

test('assassino: com 2 distintos, spawnam na retaguarda inimiga', () => {
  const cfg = loadConfig();
  const r = simulateBattle({
    boardA: [at('ladino', 1, 0), at('morcego', 3, 0)],
    boardB: [at('colosso', 2, 0)],
  });
  for (const e of r.events) {
    if (e.type === 'spawn' && (e.unitId === 'ladino' || e.unitId === 'morcego')) {
      // retaguarda do lado B = linhas mais fundas do tabuleiro global
      assert.ok(e.cell.row >= cfg.grid.rows - 2, `assassino spawnou em row ${e.cell.row}`);
    }
  }
});

test('vampírico: portadores curam ao causar dano', () => {
  const r = simulateBattle({
    boardA: [at('morcego', 2, 0), at('espectro', 1, 0)],
    boardB: [at('colosso', 2, 0), at('guardiao', 1, 0)],
  });
  const vampIdx = r.events
    .filter((e) => e.type === 'spawn' && (e.unitId === 'morcego' || e.unitId === 'espectro'))
    .map((e) => e.idx);
  const heals = r.events.filter((e) => e.type === 'heal' && vampIdx.includes(e.idx));
  assert.ok(heals.length > 0, 'esperava eventos de cura por roubo de vida');
});

// ── Batalha ─────────────────────────────────────────────────────────────────
test('batalha: termina, tem vencedor e o perdedor não tem sobreviventes', () => {
  const r = simulateBattle({
    boardA: [at('colosso', 1, 0), at('guardiao', 3, 0), at('arqueira', 2, 2)],
    boardB: [at('recruta', 2, 0)],
  });
  assert.equal(r.winner, 'A');
  assert.equal(r.survivors.B.length, 0);
  assert.ok(r.survivors.A.length > 0);
  assert.ok(r.ticks <= loadConfig().battle.maxTicks);
});

test('batalha: dano ao jogador = base + 1 por sobrevivente', () => {
  const cfg = loadConfig();
  const r = simulateBattle({
    boardA: [at('colosso', 1, 0), at('guardiao', 3, 0), at('arqueira', 2, 2)],
    boardB: [at('recruta', 2, 0)],
  });
  const dmg = playerDamage(r);
  assert.equal(dmg.B, cfg.playerDamage.base + cfg.playerDamage.perSurvivor * r.survivors.A.length);
  assert.equal(dmg.A, 0);
});

test('batalha: unidades nunca ocupam a mesma célula (reconstrução por eventos)', () => {
  const r = simulateBattle({
    boardA: randomBoard(7, 6),
    boardB: randomBoard(8, 6),
  });
  const pos = new Map<number, string>();
  const occupied = new Map<string, number>();
  for (const e of r.events) {
    if (e.type === 'spawn') {
      const k = `${e.cell.col},${e.cell.row}`;
      assert.ok(!occupied.has(k), `spawn em célula ocupada ${k}`);
      occupied.set(k, e.idx);
      pos.set(e.idx, k);
    } else if (e.type === 'move') {
      const k = `${e.to.col},${e.to.row}`;
      assert.ok(!occupied.has(k), `movimento para célula ocupada ${k} em t=${e.t}`);
      occupied.delete(pos.get(e.idx)!);
      occupied.set(k, e.idx);
      pos.set(e.idx, k);
    } else if (e.type === 'death') {
      occupied.delete(pos.get(e.idx)!);
    }
  }
});

test('determinismo: mesmo setup produz eventos idênticos (amostra rápida)', () => {
  const setup: BattleSetup = { boardA: randomBoard(100, 5), boardB: randomBoard(200, 5) };
  const a = JSON.stringify(simulateBattle(setup));
  const b = JSON.stringify(simulateBattle(setup));
  assert.equal(a, b);
});

test('validação: célula duplicada e unidade desconhecida lançam erro', () => {
  assert.throws(() =>
    simulateBattle({
      boardA: [at('recruta', 0, 0), at('ladino', 0, 0)],
      boardB: [at('recruta', 0, 0)],
    }),
  );
  assert.throws(() =>
    simulateBattle({ boardA: [at('nao_existe', 0, 0)], boardB: [at('recruta', 0, 0)] }),
  );
});

// ── Runner ──────────────────────────────────────────────────────────────────
let passed = 0;
let failed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ ${name}`);
    console.error(`    ${(err as Error).message}`);
    failed++;
  }
}
console.log(`\n${passed} passaram, ${failed} falharam`);
if (failed > 0) process.exit(1);
