// Testes do núcleo — regras do GDD v0.2 verificadas uma a uma.
//   npm test

import assert from 'node:assert/strict';
import { initFromDisk } from './node-data.js';
import { createGrid } from '../core/grid.js';
import { createRng } from '../core/rng.js';
import { resolveTraits } from '../core/traits.js';
import { simulateBattle, playerDamage } from '../core/battle.js';
import { loadConfig, loadUnits, unitById } from '../core/data.js';
import { createMatch, boardLimit, type Match } from '../core/match.js';
import { createPool, rollShop } from '../core/shop.js';
import { botByProfile, greedyBot, profileFor, variedBot, PROFILES } from '../core/bot.js';
import { randomBoard } from './gen.js';
import type { BattleSetup, PlayerState, UnitPlacement } from '../core/types.js';

initFromDisk();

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

// ── Fase 2a: loop de partida ────────────────────────────────────────────────
// Helpers: partida sem bots (jogadores controlados pelo teste) e injeção
// direta de instâncias no estado — as ações validadas têm testes próprios.

const NO_BOTS = { isBot: [false, false, false, false] };

const humanMatch = (seed = 7): Match => createMatch(seed, NO_BOTS);

const giveUnit = (m: Match, p: PlayerState, unitId: string, stars = 1) => {
  const u = { uid: m.state.nextUid++, unitId, stars };
  p.bench.push(u);
  return u;
};

test('match: setup inicial — 4 vivos, HP/elixir do config, loja cheia', () => {
  const cfg = loadConfig();
  const m = humanMatch();
  assert.equal(m.state.players.length, 4);
  for (const p of m.state.players) {
    assert.equal(p.hp, cfg.player.startingHp);
    assert.equal(p.elixir, cfg.economy.startingElixir);
    assert.equal(p.shop.length, cfg.economy.shopSlots);
    assert.ok(p.shop.every((s) => s !== null));
    assert.ok(p.alive);
  }
});

test('economia: renda = base + juros (1 por 5 guardados, teto 2)', () => {
  const cfg = loadConfig();
  const m = humanMatch();
  const [p0, p1, p2] = m.state.players;
  p0.elixir = 4; // sem juros
  p1.elixir = 12; // +2
  p2.elixir = 30; // teto +2
  m.playRound(); // tabuleiros vazios: empates, ninguém morre com HP 10
  assert.equal(p0.elixir, 4 + cfg.economy.baseIncome);
  assert.equal(p1.elixir, 12 + cfg.economy.baseIncome + 2);
  assert.equal(p2.elixir, 30 + cfg.economy.baseIncome + cfg.economy.interestCap);
});

test('compra: debita custo, remove do pool compartilhado e vai para o banco', () => {
  const m = humanMatch();
  const p = m.state.players[0];
  p.shop[0] = 'recruta'; // custo 1
  p.elixir = 5;
  const before = m.state.pool['recruta'];
  const u = m.buy(0, 0);
  assert.equal(p.elixir, 4);
  assert.equal(m.state.pool['recruta'], before - 1);
  assert.equal(p.shop[0], null);
  assert.ok(p.bench.some((b) => b.uid === u.uid));
});

test('compra inválida: sem elixir, slot vazio e banco cheio lançam erro', () => {
  const cfg = loadConfig();
  const m = humanMatch();
  const p = m.state.players[0];
  p.shop[0] = 'lorde_carmesim'; // custo 4
  p.elixir = 3;
  assert.throws(() => m.buy(0, 0), /elixir/);
  p.shop[1] = null;
  p.elixir = 10;
  assert.throws(() => m.buy(0, 1), /vazio/);
  while (p.bench.length < cfg.player.benchSlots) giveUnit(m, p, 'recruta');
  assert.throws(() => m.buy(0, 0), /banco cheio/);
});

test('venda: devolve investido − 1 e devolve as cópias ao pool (1★ e 2★)', () => {
  const m = humanMatch();
  const p = m.state.players[0];
  const before = m.state.pool['guardiao']; // custo 2
  const u1 = giveUnit(m, p, 'guardiao');
  m.state.pool['guardiao'] -= 1;
  p.elixir = 0;
  assert.equal(m.sell(0, u1.uid), 1); // 2×1 − 1
  assert.equal(p.elixir, 1);
  assert.equal(m.state.pool['guardiao'], before);

  const u2 = giveUnit(m, p, 'guardiao', 2); // investimento 2 cópias
  m.state.pool['guardiao'] -= 2;
  assert.equal(m.sell(0, u2.uid), 3); // 2×2 − 1
  assert.equal(m.state.pool['guardiao'], before);
});

test('reroll: debita 1 e re-sorteia a loja', () => {
  const cfg = loadConfig();
  const m = humanMatch();
  const p = m.state.players[0];
  p.elixir = 5;
  m.reroll(0);
  assert.equal(p.elixir, 5 - cfg.economy.rerollCost);
  assert.equal(p.shop.length, cfg.economy.shopSlots);
  p.elixir = 0;
  assert.throws(() => m.reroll(0), /elixir/);
});

test('loja: custo esgotado não aparece (odds renormalizadas)', () => {
  const pool = createPool();
  for (const u of loadUnits()) if (u.custo === 1) pool[u.id] = 0;
  const rng = createRng(99);
  // rodada 1 (odds 80/20/0/0): sem custo 1, só resta custo 2
  for (let i = 0; i < 30; i++) {
    for (const offer of rollShop(rng, pool, 1, 3)) {
      assert.ok(offer !== null);
      assert.equal(unitById(offer).custo, 2);
    }
  }
  // pool inteiro vazio → slots null
  for (const u of loadUnits()) pool[u.id] = 0;
  assert.deepEqual(rollShop(rng, pool, 1, 3), [null, null, null]);
});

test('fusão: 2 cópias idênticas sobem estrela; regras inválidas lançam erro', () => {
  const cfg = loadConfig();
  const m = humanMatch();
  const p = m.state.players[0];
  const a = giveUnit(m, p, 'recruta');
  const b = giveUnit(m, p, 'recruta');
  const c = giveUnit(m, p, 'ladino');
  assert.throws(() => m.merge(0, a.uid, c.uid), /mesma unidade/);
  const merged = m.merge(0, a.uid, b.uid);
  assert.equal(merged.stars, 2);
  assert.equal(p.bench.filter((u) => u.unitId === 'recruta').length, 1);
  const d = giveUnit(m, p, 'recruta'); // 1★ não funde com 2★
  assert.throws(() => m.merge(0, d.uid, merged.uid), /mesmo nível/);
  const e3 = giveUnit(m, p, 'recruta', 3);
  const f3 = giveUnit(m, p, 'recruta', 3);
  assert.throws(() => m.merge(0, e3.uid, f3.uid), new RegExp(`${cfg.stars.max}`));
});

test('boardLimit: 3 nas rodadas 1–2, sobe nas rodadas 3/5/7 até 6', () => {
  assert.equal(boardLimit(1), 3);
  assert.equal(boardLimit(2), 3);
  assert.equal(boardLimit(3), 4);
  assert.equal(boardLimit(4), 4);
  assert.equal(boardLimit(5), 5);
  assert.equal(boardLimit(7), 6);
  assert.equal(boardLimit(12), 6);
});

test('posicionamento: respeita limite de campo e célula ocupada', () => {
  const m = humanMatch(); // rodada 1 → limite 3
  const p = m.state.players[0];
  const us = Array.from({ length: 4 }, () => giveUnit(m, p, 'recruta'));
  m.place(0, us[0].uid, { col: 0, row: 0 });
  m.place(0, us[1].uid, { col: 1, row: 0 });
  assert.throws(() => m.place(0, us[2].uid, { col: 1, row: 0 }), /ocupada/);
  m.place(0, us[2].uid, { col: 2, row: 0 });
  assert.throws(() => m.place(0, us[3].uid, { col: 3, row: 0 }), /limite/);
  assert.throws(() => m.place(0, us[0].uid, { col: 0, row: 4 }), /fora do campo/);
  m.bench(0, us[0].uid); // campo → banco abre vaga
  m.place(0, us[3].uid, { col: 3, row: 0 });
});

test('pareamento: 4 vivos → 2 duplas cobrindo todos, oponentes rodam', () => {
  const m = humanMatch();
  const opponentOf0: number[] = [];
  for (const round of [1, 2, 3]) {
    m.state.round = round;
    const ps = m.pairings();
    assert.equal(ps.length, 2);
    assert.ok(ps.every((p) => !p.ghost));
    const ids = ps.flatMap((p) => [p.a, p.b]).sort();
    assert.deepEqual(ids, [0, 1, 2, 3]);
    const mine = ps.find((p) => p.a === 0 || p.b === 0)!;
    opponentOf0.push(mine.a === 0 ? mine.b : mine.a);
  }
  assert.equal(new Set(opponentOf0).size, 3); // round-robin: 3 oponentes distintos
});

test('pareamento: 3 vivos → 1 dupla + fantasma com dono rodando; 2 vivos → dupla fixa', () => {
  const m = humanMatch();
  m.state.players[3].alive = false;
  const ghostOwners = new Set<number>();
  for (const round of [1, 2, 3, 4]) {
    m.state.round = round;
    const ps = m.pairings();
    assert.equal(ps.length, 2);
    const ghosts = ps.filter((p) => p.ghost);
    assert.equal(ghosts.length, 1);
    assert.notEqual(ghosts[0].a, ghosts[0].b);
    ghostOwners.add(ghosts[0].b);
  }
  assert.ok(ghostOwners.size >= 2, 'dono do fantasma deve rodar');

  m.state.players[2].alive = false;
  const ps = m.pairings();
  assert.equal(ps.length, 1);
  assert.ok(!ps[0].ghost);
});

test('eliminação: HP ≤ 0 elimina, placements corretos, unidades voltam ao pool', () => {
  const m = humanMatch();
  const [p0, p1, p2, p3] = m.state.players;
  const before = m.state.pool['colosso'];
  giveUnit(m, p2, 'colosso', 2); // eliminado deve devolver 2 cópias
  m.state.pool['colosso'] -= 2;
  p2.hp = 1;
  p3.hp = 1;
  m.playRound(); // tabuleiros vazios: empate geral, −1 HP em todos
  assert.ok(!p2.alive && !p3.alive);
  assert.equal(p3.placement, 4); // desempate: maior id fica pior
  assert.equal(p2.placement, 3);
  assert.equal(m.state.pool['colosso'], before);
  assert.equal(p2.bench.length, 0);
  assert.ok(p0.alive && p1.alive);
  assert.equal(m.state.phase, 'prep');

  p0.hp = 1;
  p1.hp = 1;
  m.playRound();
  assert.equal(m.state.phase, 'over');
  assert.equal(p1.placement, 2);
  assert.equal(p0.placement, 1);
  assert.throws(() => m.playRound(), /terminou/);
});

test('partida completa de bots: termina, coloca 1º–4º e pool nunca negativo', () => {
  const m = createMatch(42);
  let guard = 0;
  while (m.state.phase === 'prep' && guard++ < 50) m.playRound(greedyBot);
  assert.equal(m.state.phase, 'over');
  const placements = m.state.players.map((p) => p.placement).sort();
  assert.deepEqual(placements, [1, 2, 3, 4]);
  assert.ok(Object.values(m.state.pool).every((n) => n >= 0), 'pool não pode ficar negativo');
  assert.ok(m.state.history.length >= 3, 'partida curta demais');
});

// ── Perfis de bot (Frente 2) ────────────────────────────────────────────────

test('perfis: atribuição por seed é determinística e cobre os 4 perfis', () => {
  for (let pid = 0; pid < 4; pid++) {
    assert.equal(profileFor(42, pid), profileFor(42, pid));
  }
  const numa = new Set([0, 1, 2, 3].map((pid) => profileFor(42, pid)));
  assert.equal(numa.size, 4); // seeds consecutivos por jogador → 4 perfis distintos
  assert.deepEqual([...PROFILES].sort(), [...numa].sort());
});

test('economista: preserva múltiplos de 5 cedo; gasta na rodada de gatilho', () => {
  const cfg = loadConfig();
  const m = humanMatch();
  const p = m.state.players[0];
  // já tem corpo em campo (regra "campo primeiro, poupança depois")
  giveUnit(m, p, 'recruta');
  giveUnit(m, p, 'arqueira');
  giveUnit(m, p, 'ladino');
  p.shop = ['lorde_carmesim', 'colosso', 'guardiao']; // 4+3+2 = dá para gastar tudo
  p.elixir = 9;
  botByProfile.economista(m, 0);
  assert.ok(p.elixir >= 5, `economista gastou os juros (sobrou ${p.elixir})`);
  assert.ok(p.board.length > 0, 'economista deve posicionar o que comprou');

  m.state.round = cfg.bots.economistaRodadaGastar;
  p.shop = ['lorde_carmesim', 'colosso', 'guardiao'];
  p.elixir = 9;
  p.bench = [];
  botByProfile.economista(m, 0);
  assert.ok(p.elixir < 5, `na rodada de gastar deveria soltar a poupança (sobrou ${p.elixir})`);
});

test('rolador: completa par antes de comprar unidade mais cara', () => {
  const m = humanMatch();
  const p = m.state.players[0];
  giveUnit(m, p, 'recruta');
  m.state.pool['recruta'] -= 1;
  p.shop = ['lorde_carmesim', 'recruta', 'colosso'];
  p.elixir = 5; // paga o lorde (4), mas o par de recruta (1) vem primeiro
  botByProfile.rolador(m, 0);
  const recruta2 = [...p.bench, ...p.board.map((b) => b.unit)].find(
    (u) => u.unitId === 'recruta' && u.stars === 2,
  );
  assert.ok(recruta2, 'rolador deveria ter fundido recruta 2★');
});

test('colecionador: prefere a oferta que ativa threshold de trait', () => {
  const m = humanMatch();
  const p = m.state.players[0];
  giveUnit(m, p, 'recruta'); // protetor + bruto (1 distinto em cada)
  m.state.pool['recruta'] -= 1;
  p.shop = ['morcego', 'guardiao', null]; // morcego custo 1 (score baixo) vs guardiao custo 2 (ativa protetor ✓2)
  p.elixir = 2; // só dá para UMA compra
  botByProfile.colecionador(m, 0);
  const owned = [...p.bench, ...p.board.map((b) => b.unit)].map((u) => u.unitId);
  assert.ok(owned.includes('guardiao'), 'colecionador deveria escolher guardiao (ativa Protetor ✓2)');
  assert.ok(!owned.includes('morcego'));
});

test('variedBot: partida termina, placements 1–4, pool ok e mesma seed → mesmo estado', () => {
  const play = (seed: number) => {
    const m = createMatch(seed);
    let guard = 0;
    while (m.state.phase === 'prep' && guard++ < 50) m.playRound(variedBot);
    assert.equal(m.state.phase, 'over');
    assert.deepEqual(m.state.players.map((p) => p.placement).sort(), [1, 2, 3, 4]);
    assert.ok(Object.values(m.state.pool).every((n) => n >= 0));
    return JSON.stringify(m.state);
  };
  assert.equal(play(5555), play(5555));
});

test('determinismo de partida: mesma seed → mesmo estado final', () => {
  const play = (seed: number) => {
    const m = createMatch(seed);
    let guard = 0;
    while (m.state.phase === 'prep' && guard++ < 50) m.playRound(greedyBot);
    return JSON.stringify(m.state);
  };
  assert.equal(play(1234), play(1234));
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
