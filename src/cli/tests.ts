// Testes do núcleo — regras do GDD v0.2 verificadas uma a uma.
//   npm test

import assert from 'node:assert/strict';
import { initFromDisk } from './node-data.js';
import { createGrid } from '../core/grid.js';
import { createRng } from '../core/rng.js';
import { resolveTraits } from '../core/traits.js';
import { simulateBattle, playerDamage, baseDamageForRound } from '../core/battle.js';
import {
  dataFingerprint, initGameData, loadConfig, loadTraits, loadUnits, resetDataCache, traitById, unitById, type GameData,
} from '../core/data.js';
import { createMatch, boardLimit, copiesInvested, bumpStreak, streakBonus, isPveRound, type Match } from '../core/match.js';
import { applyAction, parseAction, type MatchAction } from '../core/actions.js';
import { viewFor } from '../core/view.js';
import {
  accrue, avgPlacement, byMode, emptyStats, matchIdFor, summarize, topCount, topRate,
  unitFrequency, wins, type MatchResult,
} from '../core/record.js';
import { createPool, rollShop } from '../core/shop.js';
import { botByProfile, greedyBot, profileFor, variedBot, PROFILES } from '../core/bot.js';
import { randomBoard } from './gen.js';
import type { BattleEvent, BattleSetup, PlayerState, TraitAbility, UnitPlacement } from '../core/types.js';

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
  const ctx = resolveTraits([at('frajola', 0, 0), at('frajola', 1, 0)]);
  const rua = ctx.active.find((t) => t.traitId === 'rua')!;
  assert.equal(rua.count, 1);
  assert.equal(rua.activeThreshold, null);
});

test('traits: 2 gatos de rua distintos dão +15% de roubo de vida aos portadores', () => {
  const ctx = resolveTraits([at('telhado', 0, 0), at('vira_lata', 1, 0), at('gato_do_mato', 2, 0)]);
  assert.equal(ctx.effectsFor('telhado').lifesteal, 0.15);
  assert.equal(ctx.effectsFor('vira_lata').lifesteal, 0.15);
  assert.equal(ctx.effectsFor('gato_do_mato').lifesteal, 0); // não é gato de rua
});

test('traits: o threshold alto substitui o baixo (não acumula)', () => {
  const ctx = resolveTraits([
    at('vira_lata', 0, 0), at('gato_do_mato', 1, 0), at('madame', 2, 0), at('gato_sombra', 3, 0),
  ]);
  const fx = ctx.effectsFor('vira_lata');
  // valor esperado vem do próprio traits.json — cobre o MECANISMO (o threshold
  // alto substitui o baixo, não soma), calibração livre para a Fase 3
  const alto = traitById('arranhador').thresholds[1];
  const dmg = alto.effects.find((e) => e.type === 'damageDealtMult')!.value!;
  assert.equal(fx.backlineSpawn, true);
  assert.equal(fx.damageDealtMult, dmg);
});

// ── Montagem de unidades ────────────────────────────────────────────────────
test('stars: 2★ multiplica HP e ATK por 1,8 (via eventos de spawn)', () => {
  const def = unitById('frajola');
  const r = simulateBattle({
    boardA: [at('frajola', 0, 0, 2)],
    boardB: [at('vira_lata', 0, 0)],
  });
  const spawn = r.events.find((e) => e.type === 'spawn' && e.unitId === 'frajola');
  assert.ok(spawn && spawn.type === 'spawn');
  assert.equal(spawn.hp, Math.round(def.hp * 1.8));
});

test('escudo (shieldPct): absorve dano antes do HP — cobertura do motor p/ leva 2', () => {
  // Nenhum trait da leva 1 usa escudo; testamos o motor com dados injetados.
  const cfg = loadConfig();
  resetDataCache();
  initGameData({
    units: [
      { id: 'u_tanque', nome: 'U Tanque', custo: 1, traits: ['t_escudo'], hp: 1000, atk: 10, attackSpeed: 0.5, alcance: 1 },
      { id: 'u_apoio', nome: 'U Apoio', custo: 1, traits: ['t_escudo'], hp: 500, atk: 10, attackSpeed: 0.5, alcance: 3 },
      { id: 'u_atacante', nome: 'U Atacante', custo: 1, traits: ['t_neutro'], hp: 500, atk: 100, attackSpeed: 1.0, alcance: 1 },
    ],
    traits: [
      { id: 't_escudo', nome: 'Escudo', thresholds: [{ count: 2, effects: [{ type: 'shieldPct', value: 0.2 }] }] },
      { id: 't_neutro', nome: 'Neutro', thresholds: [{ count: 2, effects: [] }] },
    ],
    config: cfg,
  });
  try {
    const r = simulateBattle({
      boardA: [at('u_tanque', 2, 0), at('u_apoio', 2, 3)],
      boardB: [at('u_atacante', 2, 0)],
    });
    const spawn = r.events.find((e) => e.type === 'spawn' && e.unitId === 'u_tanque');
    assert.ok(spawn && spawn.type === 'spawn');
    assert.equal(spawn.shield, Math.round(1000 * 0.2));
    const firstHit = r.events.find((e) => e.type === 'attack' && e.target === spawn.idx);
    assert.ok(firstHit && firstHit.type === 'attack');
    assert.equal(firstHit.targetHp, spawn.hp); // escudo segurou o primeiro golpe
  } finally {
    resetDataCache();
    initFromDisk();
  }
});

test('místicos: 2 distintos dão escudo inicial aos portadores (trait real)', () => {
  const r = simulateBattle({
    boardA: [at('gato_sombra', 2, 0), at('mau', 2, 3)],
    boardB: [at('frajola', 2, 0)],
  });
  const spawn = r.events.find((e) => e.type === 'spawn' && e.unitId === 'gato_sombra');
  assert.ok(spawn && spawn.type === 'spawn');
  assert.ok(spawn.shield > 0, 'místico deveria ter escudo inicial');
});

test('dorminhoco: dorme no início (não age) e acorda amplificado', () => {
  const cfg = loadConfig();
  // savannah + maneki = 2 dorminhocos distintos → ✓2 (dorme 30 ticks, +60%)
  const r = simulateBattle({
    boardA: [at('savannah', 2, 0), at('maneki', 0, 0)],
    boardB: [at('frajola', 2, 0)],
  });
  const spawn = r.events.find((e) => e.type === 'spawn' && e.unitId === 'savannah');
  assert.ok(spawn && spawn.type === 'spawn');
  assert.equal(spawn.sleepUntilTick, 30);
  // não ataca enquanto dorme
  const antes = r.events.filter((e) => e.type === 'attack' && e.idx === spawn.idx && e.t < 30);
  assert.equal(antes.length, 0);
  // acorda em t=30
  const wake = r.events.find((e) => e.type === 'wake' && e.idx === spawn.idx);
  assert.ok(wake && wake.type === 'wake');
  assert.equal(wake.t, 30);
  // ataques após acordar refletem o wakeMult (ATK × 1,6)
  const ataques = r.events.filter((e) => e.type === 'attack' && e.idx === spawn.idx);
  assert.ok(ataques.length > 0, 'savannah ataca após acordar');
  const atkMontado = Math.round(unitById('savannah').atk * Math.pow(cfg.stars.statMultPerStar, spawn.stars - 1));
  // wakeMult ✓2 vem do próprio traits.json (calibração livre)
  const wakeMult = traitById('dorminhoco').thresholds[0].effects.find((ef) => ef.type === 'wakeMult')!.value!;
  assert.equal(ataques[0].type === 'attack' && ataques[0].dmg, Math.round(atkMontado * wakeMult));
});

test('dorminhoco: recebe dano reduzido enquanto dorme', () => {
  const cfg = loadConfig();
  // atacante forte encostado num dorminhoco adormecido
  const r = simulateBattle({
    boardA: [at('savannah', 2, 0), at('maneki', 2, 1)],
    boardB: [at('maine_coon', 2, 0)],
  });
  const spawn = r.events.find((e) => e.type === 'spawn' && e.unitId === 'savannah')!;
  assert.ok(spawn.type === 'spawn');
  const golpesDormindo = r.events.filter(
    (e) => e.type === 'attack' && e.target === spawn.idx && e.t < spawn.sleepUntilTick,
  );
  const golpesAcordado = r.events.filter(
    (e) => e.type === 'attack' && e.target === spawn.idx && e.t >= spawn.sleepUntilTick,
  );
  // se houve golpes nos dois estados, os de sono batem por ~sleepDamageTakenMult
  if (golpesDormindo.length > 0 && golpesAcordado.length > 0) {
    const dorm = golpesDormindo[0].type === 'attack' ? golpesDormindo[0].dmg : 0;
    const acord = golpesAcordado[0].type === 'attack' ? golpesAcordado[0].dmg : 0;
    assert.ok(dorm < acord, `dano dormindo (${dorm}) deveria ser menor que acordado (${acord})`);
    assert.ok(dorm <= Math.ceil(acord * cfg.battle.sleepDamageTakenMult) + 1);
  } else {
    assert.ok(golpesDormindo.length > 0, 'esperava golpes no dorminhoco durante o sono');
  }
});

test('bolas de pelo: multiplicador de HP dos thresholds aplicado no spawn', () => {
  // valores esperados vêm do próprio traits.json — o teste cobre o MECANISMO,
  // a calibração fica livre para a Fase 3
  const th = traitById('bola_de_pelo').thresholds;
  const mult = (i: number) => th[i].effects.find((e) => e.type === 'hpMult')!.value!;
  const base = unitById('frajola').hp;
  const com2 = simulateBattle({
    boardA: [at('frajola', 2, 0), at('persa', 0, 3)],
    boardB: [at('vira_lata', 2, 0)],
  });
  const com4 = simulateBattle({
    boardA: [at('frajola', 2, 0), at('persa', 0, 0), at('maine_coon', 4, 0), at('gato_fantasma', 1, 3)],
    boardB: [at('vira_lata', 2, 0)],
  });
  const spawnOf = (r: typeof com2) => r.events.find((e) => e.type === 'spawn' && e.unitId === 'frajola')!;
  const s2 = spawnOf(com2);
  const s4 = spawnOf(com4);
  assert.ok(s2.type === 'spawn' && s4.type === 'spawn');
  assert.equal(s2.hp, Math.round(base * mult(0)));
  assert.equal(s4.hp, Math.round(base * mult(1)));
});

test('arranhadores: com 2 distintos, spawnam na retaguarda inimiga', () => {
  const cfg = loadConfig();
  const r = simulateBattle({
    boardA: [at('vira_lata', 1, 0), at('gato_do_mato', 3, 0)],
    boardB: [at('persa', 2, 0)],
  });
  for (const e of r.events) {
    if (e.type === 'spawn' && (e.unitId === 'vira_lata' || e.unitId === 'gato_do_mato')) {
      // retaguarda do lado B = linhas mais fundas do tabuleiro global
      assert.ok(e.cell.row >= cfg.grid.rows - 2, `arranhador spawnou em row ${e.cell.row}`);
    }
  }
});

test('movimento: unidade presa a 2 hexes contorna o bloqueio e ataca (não congela)', () => {
  // Armadilha determinística de mínimo local: o inimigo (persa) fica no canto
  // global (0,4); o aliado da FRENTE (gato_fantasma) ocupa a única célula que
  // aproxima, (0,3); o de TRÁS (frajola) começa em (0,2), a 2 hexes, e nenhum
  // vizinho livre encurta a distância — o passo guloso sozinho congelaria.
  // Com o contorno por BFS ele rota por (1,·) até (1,4) e ataca. Nenhum dos três
  // é Arranhador, então ninguém teleporta.
  const r = simulateBattle({
    boardA: [at('gato_fantasma', 0, 0), at('frajola', 0, 1)],
    boardB: [at('persa', 4, 0)],
  });
  const frajola = r.events.find((e) => e.type === 'spawn' && e.unitId === 'frajola');
  assert.ok(frajola && frajola.type === 'spawn');
  const atacou = r.events.some((e) => e.type === 'attack' && e.idx === frajola.idx);
  assert.ok(atacou, 'a unidade de trás deveria contornar o bloqueio e atacar, não ficar presa');
});

test('gatos de rua: portadores curam ao causar dano (roubo de vida)', () => {
  const r = simulateBattle({
    boardA: [at('vira_lata', 2, 0), at('frajola', 1, 0)],
    boardB: [at('persa', 2, 0), at('maine_coon', 1, 0)],
  });
  const ruaIdx = r.events
    .filter((e) => e.type === 'spawn' && (e.unitId === 'vira_lata' || e.unitId === 'frajola'))
    .map((e) => e.idx);
  const heals = r.events.filter((e) => e.type === 'heal' && ruaIdx.includes(e.idx));
  assert.ok(heals.length > 0, 'esperava eventos de cura por roubo de vida');
});

// ── Batalha ─────────────────────────────────────────────────────────────────
test('batalha: termina, tem vencedor e o perdedor não tem sobreviventes', () => {
  const r = simulateBattle({
    boardA: [at('persa', 1, 0), at('maine_coon', 3, 0), at('telhado', 2, 2)],
    boardB: [at('frajola', 2, 0)],
  });
  assert.equal(r.winner, 'A');
  assert.equal(r.survivors.B.length, 0);
  assert.ok(r.survivors.A.length > 0);
  assert.ok(r.ticks <= loadConfig().battle.maxTicks);
});

test('batalha: dano ao jogador = base(rodada) + 1 por sobrevivente; base escala na cauda', () => {
  const cfg = loadConfig();
  const r = simulateBattle({
    boardA: [at('persa', 1, 0), at('maine_coon', 3, 0), at('telhado', 2, 2)],
    boardB: [at('frajola', 2, 0)],
  });
  // rodada 1: base 0 (cauda ainda não escalou)
  const early = playerDamage(r, 1);
  assert.equal(early.B, baseDamageForRound(1) + cfg.playerDamage.perSurvivor * r.survivors.A.length);
  assert.equal(early.A, 0);
  // rodada tardia: o base do schedule entra, e a última faixa vale sempre
  const late = playerDamage(r, 99);
  const lastBase = cfg.playerDamage.baseByRound[cfg.playerDamage.baseByRound.length - 1].base;
  assert.equal(baseDamageForRound(99), lastBase);
  assert.equal(late.B, lastBase + cfg.playerDamage.perSurvivor * r.survivors.A.length);
  assert.ok(late.B >= early.B, 'o dano tardio não pode ser menor que o inicial');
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
      boardA: [at('frajola', 0, 0), at('vira_lata', 0, 0)],
      boardB: [at('frajola', 0, 0)],
    }),
  );
  assert.throws(() =>
    simulateBattle({ boardA: [at('nao_existe', 0, 0)], boardB: [at('frajola', 0, 0)] }),
  );
});

// ── Fase 2a: loop de partida ────────────────────────────────────────────────
// Helpers: partida sem bots (jogadores controlados pelo teste) e injeção
// direta de instâncias no estado — as ações validadas têm testes próprios.

const NO_BOTS = { isBot: [false, false, false, false] };

// Força o modificador 'padrao' (sem efeito) para os testes que assumem os
// valores-base de config; testes de modificador passam um id explícito.
const humanMatch = (seed = 7): Match => createMatch(seed, { ...NO_BOTS, modifierId: 'padrao' });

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

test('streak: estende/reinicia/preserva e a renda ganha o bônus por sequência', () => {
  const cfg = loadConfig();
  // helpers puros
  assert.equal(bumpStreak(0, 'win'), 1);
  assert.equal(bumpStreak(1, 'win'), 2);
  assert.equal(bumpStreak(3, 'loss'), -1); // troca de direção reinicia em 1
  assert.equal(bumpStreak(-2, 'loss'), -3);
  assert.equal(bumpStreak(-2, 'win'), 1);
  assert.equal(bumpStreak(2, 'draw'), 2); // empate preserva
  const first = cfg.economy.streakThresholds[0];
  const last = cfg.economy.streakThresholds[cfg.economy.streakThresholds.length - 1];
  assert.equal(streakBonus(first.at - 1), 0); // abaixo do 1º threshold: sem bônus
  assert.equal(streakBonus(first.at), first.bonus);
  assert.equal(streakBonus(last.at + 10), last.bonus); // acima do maior: usa o maior

  // integração: pula a R1 (PvE não conta streak). r2 pareia 0 vs 1; r3, 0 vs 2.
  const m = humanMatch();
  m.state.round = 2;
  const p0 = m.state.players[0];
  const strong = giveUnit(m, p0, 'maine_coon', 3);
  m.place(0, strong.uid, { col: 2, row: 0 });
  p0.elixir = 0;
  m.playRound(); // r2: p0 vence p1 → streak 0→1; bônus de |1| = 0
  assert.equal(p0.streak, 1);
  assert.equal(m.state.players[1].streak, -1); // p1 perdeu para p0
  assert.equal(p0.elixir, cfg.economy.baseIncome);
  p0.elixir = 0;
  m.playRound(); // r3: streak 1→2; bônus entra
  assert.equal(p0.streak, 2);
  assert.equal(p0.elixir, cfg.economy.baseIncome + streakBonus(2));
});

test('compra: debita custo, consome a cópia já reservada e vai para o banco', () => {
  const m = humanMatch();
  const p = m.state.players[0];
  // simula uma oferta reservada (o que rollShop faz): slot + pool decrementado
  m.state.pool['vira_lata'] -= 1;
  p.shop[0] = 'vira_lata'; // custo 1
  p.elixir = 5;
  const reserved = m.state.pool['vira_lata'];
  const u = m.buy(0, 0);
  assert.equal(p.elixir, 4);
  assert.equal(m.state.pool['vira_lata'], reserved); // buy não mexe no pool (já reservado, v0.15)
  assert.equal(p.shop[0], null);
  assert.ok(p.bench.some((b) => b.uid === u.uid));
});

test('reserva: reroll devolve as ofertas antigas e reserva as novas (pool conservado)', () => {
  const m = humanMatch();
  const p = m.state.players[0];
  p.elixir = 10;
  const visible = () => p.shop.filter((s) => s !== null).length;
  const poolSum = () => Object.values(m.state.pool).reduce((s, n) => s + n, 0);
  // para um jogador, (pool total + ofertas visíveis dele) é invariante ao reroll
  const before = poolSum() + visible();
  m.reroll(0);
  assert.equal(poolSum() + visible(), before);
});

test('reserva: comprar não mexe na oferta reservada de outro jogador', () => {
  const m = humanMatch();
  const p0 = m.state.players[0];
  const p1 = m.state.players[1];
  m.state.pool['vira_lata'] -= 2; // reserva 1 cópia para cada (simula rolls)
  p0.shop[0] = 'vira_lata';
  p1.shop[1] = 'vira_lata';
  p0.elixir = 5;
  const poolBefore = m.state.pool['vira_lata'];
  m.buy(0, 0);
  assert.equal(p0.shop[0], null); // comprou
  assert.equal(p1.shop[1], 'vira_lata'); // oferta do outro permanece (cópia própria reservada)
  assert.equal(m.state.pool['vira_lata'], poolBefore); // buy não mexe no pool
});

test('lock: loja travada persiste na virada de rodada; reroll destrava', () => {
  const m = humanMatch();
  const p = m.state.players[0];
  const before = [...p.shop];
  m.setShopLock(0, true);
  assert.equal(p.shopLocked, true);
  m.playRound(); // resolveRound + beginPrep (rodada 1 → 2)
  assert.deepEqual(p.shop, before, 'travada: ofertas persistem na virada');
  assert.equal(p.shopLocked, true, 'segue travada até destravar/rerolar');
  p.elixir = 5;
  m.reroll(0);
  assert.equal(p.shopLocked, false, 'reroll destrava');
});

test('modificador: sorteio determinístico por seed; cada efeito aplica', () => {
  const cfg = loadConfig();
  assert.equal(createMatch(42, NO_BOTS).state.modifier.id, createMatch(42, NO_BOTS).state.modifier.id);
  const cofre = createMatch(1, { ...NO_BOTS, modifierId: 'cofre' });
  assert.equal(cofre.state.players[0].elixir, cfg.economy.startingElixir + 3);
  const vidas = createMatch(1, { ...NO_BOTS, modifierId: 'nove_vidas' });
  assert.equal(vidas.state.players[0].hp, cfg.player.startingHp + 5);
  assert.equal(vidas.maxHp, cfg.player.startingHp + 5);
  const vitrine = createMatch(1, { ...NO_BOTS, modifierId: 'vitrine' });
  assert.equal(vitrine.state.players[0].shop.length, cfg.economy.shopSlots + 1);
  assert.equal(vitrine.shopSlots, cfg.economy.shopSlots + 1);
  const terr = createMatch(1, { ...NO_BOTS, modifierId: 'territorio' });
  assert.equal(terr.boardLimit, boardLimit(terr.state.round) + 1);
});

test('modificador Ronrom: 1 reroll grátis por rodada, recarrega na virada', () => {
  const m = createMatch(1, { ...NO_BOTS, modifierId: 'ronrom' });
  const p = m.state.players[0];
  assert.equal(p.freeRerollsLeft, 1);
  p.elixir = 0; // sem elixir, o grátis ainda deixa rerolar
  m.reroll(0);
  assert.equal(p.freeRerollsLeft, 0);
  assert.equal(p.elixir, 0); // não cobrou
  assert.throws(() => m.reroll(0), /elixir/); // sem grátis e sem elixir
  m.playRound();
  assert.equal(p.freeRerollsLeft, 1); // recarrega na virada
});

test('compra inválida: sem elixir, slot vazio e banco cheio lançam erro', () => {
  const cfg = loadConfig();
  const m = humanMatch();
  const p = m.state.players[0];
  p.shop[0] = 'maine_coon'; // custo 4
  p.elixir = 3;
  assert.throws(() => m.buy(0, 0), /elixir/);
  p.shop[1] = null;
  p.elixir = 10;
  assert.throws(() => m.buy(0, 1), /vazio/);
  while (p.bench.length < cfg.player.benchSlots) giveUnit(m, p, 'vira_lata');
  assert.throws(() => m.buy(0, 0), /banco cheio/);
});

test('auto-fusão: comprar 2ª cópia funde para 2★ mesmo com o banco lotado', () => {
  const cfg = loadConfig();
  const m = humanMatch();
  const p = m.state.players[0];
  // banco cheio: 1 cópia 1★ de vira_lata + os demais slots com outra unidade
  const alvo = giveUnit(m, p, 'vira_lata');
  while (p.bench.length < cfg.player.benchSlots) giveUnit(m, p, 'frajola');
  p.shop[0] = 'vira_lata';
  p.elixir = 5;
  const benchAntes = p.bench.length;
  const u = m.buy(0, 0);
  assert.equal(u.uid, alvo.uid); // a cópia existente subiu
  assert.equal(u.stars, 2);
  assert.equal(p.bench.length, benchAntes); // banco não cresceu — a comprada não ocupou slot
  assert.equal(p.bench.filter((x) => x.unitId === 'vira_lata').length, 1);
});

test('auto-fusão: cascata 1★ + 2★ existentes → 3★ ao comprar a 3ª cópia', () => {
  const m = humanMatch();
  const p = m.state.players[0];
  giveUnit(m, p, 'vira_lata', 1);
  giveUnit(m, p, 'vira_lata', 2);
  p.shop[0] = 'vira_lata';
  p.elixir = 5;
  const u = m.buy(0, 0);
  // comprada(1★)+1★ → 2★, que funde com o 2★ existente → 3★
  assert.equal(u.stars, 3);
  const viras = p.bench.filter((x) => x.unitId === 'vira_lata');
  assert.equal(viras.length, 1); // uma única unidade restante
  assert.equal(viras[0].stars, 3);
});

test('auto-fusão: com espaço no banco, 2ª cópia também funde (não fica 2×1★)', () => {
  const m = humanMatch();
  const p = m.state.players[0];
  giveUnit(m, p, 'vira_lata');
  p.shop[0] = 'vira_lata';
  p.elixir = 5;
  m.buy(0, 0);
  const viras = p.bench.filter((x) => x.unitId === 'vira_lata');
  assert.equal(viras.length, 1);
  assert.equal(viras[0].stars, 2);
});

test('venda: custo 1 e 1★ tem piso de 1 (não vende por 0); demais inalterados', () => {
  const m = humanMatch();
  const p = m.state.players[0];
  const u1 = giveUnit(m, p, 'vira_lata'); // custo 1, 1★ → piso 1 (antes: 0)
  p.elixir = 0;
  assert.equal(m.sell(0, u1.uid), 1);
  assert.equal(p.elixir, 1);
  // demais casos seguem investido − 1 (piso não afeta, todos já ≥ 1)
  const u2 = giveUnit(m, p, 'vira_lata', 2); // custo 1, 2★ → 1×2 − 1 = 1
  assert.equal(m.sell(0, u2.uid), 1);
  const u3 = giveUnit(m, p, 'vira_lata', 3); // custo 1, 3★ → 1×4 − 1 = 3
  assert.equal(m.sell(0, u3.uid), 3);
});

test('venda: devolve investido − 1 e devolve as cópias ao pool (1★ e 2★)', () => {
  const m = humanMatch();
  const p = m.state.players[0];
  // custo lido do units.json: o teste vale a REGRA (investido − 1), não o preço
  // do Telhudo — mover unidades de tier não pode quebrar teste de economia.
  const custo = unitById('telhado').custo;
  const before = m.state.pool['telhado'];
  const u1 = giveUnit(m, p, 'telhado');
  m.state.pool['telhado'] -= 1;
  p.elixir = 0;
  assert.equal(m.sell(0, u1.uid), custo - 1); // custo×1 − 1
  assert.equal(p.elixir, custo - 1);
  assert.equal(m.state.pool['telhado'], before);

  const u2 = giveUnit(m, p, 'telhado', 2); // investimento 2 cópias
  m.state.pool['telhado'] -= 2;
  assert.equal(m.sell(0, u2.uid), custo * 2 - 1); // custo×2 − 1
  assert.equal(m.state.pool['telhado'], before);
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
  // rodada 1 (odds 80/20/0/0): sem custo 1, só resta custo 2. As ofertas são
  // devolvidas ao pool entre rolls (reserva é temporária, v0.15), senão os
  // rolls esgotariam o custo 2.
  for (let i = 0; i < 30; i++) {
    const shop = rollShop(rng, pool, 1, 3);
    for (const offer of shop) {
      assert.ok(offer !== null);
      assert.equal(unitById(offer).custo, 2);
    }
    for (const offer of shop) if (offer) pool[offer] += 1; // devolve a reserva
  }
  // pool inteiro vazio → slots null
  for (const u of loadUnits()) pool[u.id] = 0;
  assert.deepEqual(rollShop(rng, pool, 1, 3), [null, null, null]);
});

test('fusão: 2 cópias idênticas sobem estrela; regras inválidas lançam erro', () => {
  const cfg = loadConfig();
  const m = humanMatch();
  const p = m.state.players[0];
  const a = giveUnit(m, p, 'frajola');
  const b = giveUnit(m, p, 'frajola');
  const c = giveUnit(m, p, 'vira_lata');
  assert.throws(() => m.merge(0, a.uid, c.uid), /mesma unidade/);
  const merged = m.merge(0, a.uid, b.uid);
  assert.equal(merged.stars, 2);
  assert.equal(p.bench.filter((u) => u.unitId === 'frajola').length, 1);
  const d = giveUnit(m, p, 'frajola'); // 1★ não funde com 2★
  assert.throws(() => m.merge(0, d.uid, merged.uid), /mesmo nível/);
  const e3 = giveUnit(m, p, 'frajola', 3);
  const f3 = giveUnit(m, p, 'frajola', 3);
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
  const us = Array.from({ length: 4 }, () => giveUnit(m, p, 'frajola'));
  m.place(0, us[0].uid, { col: 0, row: 0 });
  m.place(0, us[1].uid, { col: 1, row: 0 });
  assert.throws(() => m.place(0, us[2].uid, { col: 1, row: 0 }), /ocupada/);
  m.place(0, us[2].uid, { col: 2, row: 0 });
  assert.throws(() => m.place(0, us[3].uid, { col: 3, row: 0 }), /limite/);
  assert.throws(() => m.place(0, us[0].uid, { col: 0, row: 4 }), /fora do campo/);
  m.bench(0, us[0].uid); // campo → banco abre vaga
  m.place(0, us[3].uid, { col: 3, row: 0 });
});

test('posicionamento: célula tem de ser INTEIRA (NaN, fração e string passavam no intervalo)', () => {
  const m = humanMatch();
  const p = m.state.players[0];
  const u = giveUnit(m, p, 'frajola');
  const v = giveUnit(m, p, 'bengal');
  m.place(0, v.uid, { col: 2, row: 0 });
  for (const cell of [
    { col: Number.NaN, row: 0 }, // a unidade que ninguém alcança: a batalha ia a empate
    { col: 1.5, row: 0.5 },
    { col: '2', row: '0' }, // "2" !== 2: empilhava dois gatos na casa (2,0)
  ]) {
    assert.throws(() => m.place(0, u.uid, cell as never), /fora do campo/);
  }
  assert.equal(p.board.length, 1, 'nada entrou no campo');
});

test('actions: parseAction devolve uma cópia limpa das 10 ações válidas', () => {
  const validas: MatchAction[] = [
    { type: 'buy', slot: 0 },
    { type: 'buyAndPlace', slot: 1, cell: { col: 2, row: 0 } },
    { type: 'sell', uid: 3 },
    { type: 'reroll' },
    { type: 'setShopLock', locked: false },
    { type: 'place', uid: 3, cell: { col: 4, row: 3 } },
    { type: 'bench', uid: 3 },
    { type: 'merge', src: 3, dst: 4 },
    { type: 'swap', a: 3, b: 4 },
    { type: 'mergeOrSwap', src: 3, dst: 4 },
  ];
  for (const a of validas) assert.deepEqual(parseAction(a), a);
  // campo a mais não entra no estado
  assert.deepEqual(parseAction({ type: 'reroll', extra: 'x' }), { type: 'reroll' });
  assert.deepEqual(parseAction({ type: 'place', uid: 1, cell: { col: 0, row: 0, z: 9 } }), {
    type: 'place',
    uid: 1,
    cell: { col: 0, row: 0 },
  });
});

test('actions: parseAction recusa formato inválido antes de qualquer regra', () => {
  for (const raw of [
    undefined,
    null,
    42,
    'buy',
    {},
    { type: 'hackear' },
    { type: 'buy' },
    { type: 'buy', slot: '0' },
    { type: 'buy', slot: 0.5 },
    { type: 'sell', uid: Number.NaN },
    { type: 'setShopLock', locked: 1 },
    { type: 'place', uid: 1 },
    { type: 'place', uid: 1, cell: null },
    { type: 'place', uid: 1, cell: { col: Number.NaN, row: 0 } },
    { type: 'place', uid: 1, cell: { col: '2', row: '0' } },
    { type: 'merge', src: 1 },
    { type: 'buyAndPlace', slot: 0 },
  ]) {
    assert.throws(() => parseAction(raw), /malformada|desconhecida/, JSON.stringify(raw));
  }
});

test('actions: buyAndPlace compra E posiciona; se a casa não recebe, fica no banco com aviso', () => {
  const m = humanMatch(4321);
  const p = m.state.players[0];
  p.elixir = 50;
  // posiciona direto (casa livre, abaixo do limite)
  const unitId = p.shop[0]!;
  assert.equal(applyAction(m, 0, { type: 'buyAndPlace', slot: 0, cell: { col: 2, row: 0 } }), null);
  assert.deepEqual(p.board.find((b) => b.unit.unitId === unitId)?.cell, { col: 2, row: 0 });
  // lota o campo (limite 3 na rodada 1) e tenta de novo: a compra vale, a casa não
  m.place(0, giveUnit(m, p, 'frajola').uid, { col: 0, row: 0 });
  m.place(0, giveUnit(m, p, 'bengal').uid, { col: 1, row: 0 });
  const slot = p.shop.findIndex((u, i) => i > 0 && u !== null && !p.board.some((b) => b.unit.unitId === u));
  assert.ok(slot > 0, 'há uma oferta que não funde com o campo');
  const antes = p.bench.length;
  const aviso = applyAction(m, 0, { type: 'buyAndPlace', slot, cell: { col: 3, row: 0 } });
  assert.match(aviso ?? '', /limite/);
  assert.equal(p.bench.length, antes + 1, 'a unidade comprada ficou no banco');
  assert.equal(p.board.length, 3);
  // sem elixir a COMPRA falha, e aí é erro de verdade (nada muda)
  p.elixir = 0;
  const outro = p.shop.findIndex((u) => u !== null);
  if (outro >= 0) assert.throws(() => applyAction(m, 0, { type: 'buyAndPlace', slot: outro, cell: { col: 4, row: 0 } }), /elixir/);
});

test('dados: a impressão digital é estável e muda com qualquer número', () => {
  const original: GameData = { units: loadUnits(), traits: loadTraits(), config: loadConfig() };
  const fp = dataFingerprint();
  assert.match(fp, /^[0-9a-f]{8}$/);
  assert.equal(dataFingerprint(), fp, 'mesma injeção → mesma impressão');
  // JSON lido de novo (como o servidor faz) dá a mesma impressão
  initGameData(JSON.parse(JSON.stringify(original)) as GameData);
  assert.equal(dataFingerprint(), fp);
  // um único número de balanceamento diferente → outra impressão
  const mexido = JSON.parse(JSON.stringify(original)) as GameData;
  mexido.config.economy.rerollCost += 1;
  initGameData(mexido);
  assert.notEqual(dataFingerprint(), fp);
  initGameData(original);
  assert.equal(dataFingerprint(), fp);
});

test('mergeOrSwap: campo↔campo não fundível troca as células', () => {
  const m = humanMatch();
  const p = m.state.players[0];
  const a = giveUnit(m, p, 'frajola');
  const b = giveUnit(m, p, 'persa');
  m.place(0, a.uid, { col: 0, row: 0 });
  m.place(0, b.uid, { col: 1, row: 0 });
  m.mergeOrSwap(0, a.uid, b.uid);
  assert.deepEqual(p.board.find((x) => x.unit.uid === a.uid)!.cell, { col: 1, row: 0 });
  assert.deepEqual(p.board.find((x) => x.unit.uid === b.uid)!.cell, { col: 0, row: 0 });
  assert.equal(p.board.length, 2);
  assert.equal(p.bench.length, 0);
});

test('mergeOrSwap: banco→campo não fundível faz swap (A entra, B vai pro banco)', () => {
  const m = humanMatch();
  const p = m.state.players[0];
  const a = giveUnit(m, p, 'frajola'); // banco
  const b = giveUnit(m, p, 'persa');
  m.place(0, b.uid, { col: 2, row: 1 }); // campo
  m.mergeOrSwap(0, a.uid, b.uid);
  const pa = p.board.find((x) => x.unit.uid === a.uid);
  assert.ok(pa, 'A entrou no campo');
  assert.deepEqual(pa!.cell, { col: 2, row: 1 });
  assert.ok(p.bench.some((u) => u.uid === b.uid), 'B foi para o banco');
  assert.equal(p.board.length, 1);
  assert.equal(p.bench.length, 1);
});

test('mergeOrSwap: cópias idênticas fundem (não trocam)', () => {
  const m = humanMatch();
  const p = m.state.players[0];
  const a = giveUnit(m, p, 'frajola');
  const b = giveUnit(m, p, 'frajola');
  m.place(0, b.uid, { col: 0, row: 0 });
  m.mergeOrSwap(0, a.uid, b.uid);
  assert.equal(p.board.length, 1);
  assert.equal(p.board[0].unit.stars, 2);
  assert.equal(p.bench.length, 0);
});

test('auto-fill: completa o campo com unidades do banco ao iniciar o round', () => {
  const m = humanMatch();
  m.state.round = 2; // r1 é PvE (dropa loot no banco); r2 em diante é PvP
  const p = m.state.players[0];
  for (let i = 0; i < 5; i++) giveUnit(m, p, 'frajola'); // 5 no banco, campo vazio
  m.state.players.forEach((pp) => (pp.hp = 10)); // ninguém morre na batalha
  m.playRound();
  assert.equal(p.board.length, 3); // subiu até o limite
  assert.equal(p.bench.length, 2); // sobraram 2 no banco
});

test('auto-fill: campo cheio não toca no banco (no-op)', () => {
  const m = humanMatch();
  const p = m.state.players[0];
  for (let i = 0; i < 3; i++) {
    const u = giveUnit(m, p, 'frajola');
    m.place(0, u.uid, { col: i, row: 0 }); // enche o campo (limite 3)
  }
  const noBanco = giveUnit(m, p, 'persa');
  m.state.players.forEach((pp) => (pp.hp = 10));
  m.playRound();
  assert.equal(p.board.length, 3);
  assert.ok(p.bench.some((u) => u.uid === noBanco.uid), 'banco intacto');
});

test('PvE (R1): jogador vs creeps, sem streak/dano, loot custo-2 para todos', () => {
  assert.ok(isPveRound(1)); // R1 é PvE
  assert.ok(!isPveRound(2));
  const m = humanMatch();
  const p0 = m.state.players[0];
  const strong = giveUnit(m, p0, 'maine_coon', 3); // board forte: vence os creeps
  m.place(0, strong.uid, { col: 2, row: 0 });
  const p1 = m.state.players[1]; // board vazio: perde para os creeps
  m.state.players.forEach((pp) => (pp.hp = 10));
  const round = m.resolveRound(); // R1 = PvE
  const mine = round.battles.find((b) => b.pairing.a === 0)!;
  assert.equal(mine.pairing.wave, 'Ratos de Rua'); // batalha PvE tem leva
  assert.equal(mine.pairing.b, -2); // sentinela CREEP
  assert.equal(mine.result.winner, 'A'); // p0 venceu os creeps
  assert.equal(p0.streak, 0, 'PvE não conta streak');
  assert.equal(p0.hp, 10, 'PvE não tira HP');
  // loot para TODOS (vencendo ou não): p0 (venceu) E p1 (perdeu) ganham custo-2
  assert.ok(p0.bench.some((u) => unitById(u.unitId).custo === 2), 'vencedor recebe loot');
  assert.ok(p1.bench.some((u) => unitById(u.unitId).custo === 2), 'perdedor também recebe loot');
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

test('eliminação: HP ≤ 0 elimina, mortes simultâneas por desempate, partida termina', () => {
  const m = humanMatch();
  m.state.round = 2; // r1 é PvE (sem dano); PvP a partir da r2
  const [p0, p1, p2, p3] = m.state.players;
  p2.hp = 1;
  p3.hp = 1;
  m.playRound(); // tabuleiros vazios: empate geral, −1 HP em todos
  assert.ok(!p2.alive && !p3.alive);
  assert.equal(p3.placement, 4); // desempate: maior id fica pior
  assert.equal(p2.placement, 3);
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

test('eliminação: unidades do eliminado voltam ao pool', () => {
  const m = humanMatch();
  m.state.round = 2; // r1 é PvE; na r2 as duplas são (0 vs 1) e (2 vs 3)
  const [p0, p1, p2, p3] = m.state.players;
  const before = m.state.pool['persa'];
  const fraca = giveUnit(m, p2, 'persa', 2); // 2 cópias investidas
  m.state.pool['persa'] -= 2;
  m.place(2, fraca.uid, { col: 2, row: 0 });
  const forte = giveUnit(m, p3, 'maine_coon', 3); // oponente de p2 na r2
  m.place(3, forte.uid, { col: 2, row: 0 });
  p2.hp = 1; // perde a batalha e é eliminado
  p0.hp = 10;
  p1.hp = 10; // empate entre eles, sobrevivem
  m.playRound();
  assert.ok(!p2.alive, 'p2 eliminado');
  assert.ok(p3.alive);
  assert.equal(m.state.pool['persa'], before); // as 2 cópias voltaram
  assert.equal(p2.board.length, 0);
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

// ── resolveRound + beginPrep (loja comprável durante a batalha) ─────────────

test('split: resolveRound + beginPrep == playRound (mesmo estado)', () => {
  const junto = createMatch(31);
  const separado = createMatch(31);
  for (let i = 0; i < 4; i++) {
    if (junto.state.phase !== 'prep') break;
    junto.playRound(greedyBot);
    separado.resolveRound(greedyBot);
    if (separado.state.phase !== 'over') separado.beginPrep();
  }
  assert.equal(JSON.stringify(junto.state), JSON.stringify(separado.state));
});

test('resolveRound deixa em battle; a loja só troca em beginPrep', () => {
  const m = humanMatch();
  const p = m.state.players[0];
  const lojaAntes = [...p.shop];
  m.resolveRound();
  assert.equal(m.state.phase, 'battle');
  assert.deepEqual(p.shop, lojaAntes, 'a loja não pode trocar antes da prep');
  const rodadaAntes = m.state.round;
  m.beginPrep();
  assert.equal(m.state.phase, 'prep');
  assert.equal(m.state.round, rodadaAntes + 1);
});

test('fase battle: comprar/vender/rerolar valem; posicionar/fundir não', () => {
  const m = humanMatch();
  const p = m.state.players[0];
  p.elixir = 10;
  p.shop = ['vira_lata', 'vira_lata', 'frajola'];
  m.resolveRound();
  assert.equal(m.state.phase, 'battle');

  // comprar durante a batalha: debita e vai para o banco
  const comprada = m.buy(0, 0);
  assert.ok(p.bench.some((b) => b.uid === comprada.uid));
  // vender durante a batalha: devolve elixir
  const elixirPreVenda = p.elixir;
  const refund = m.sell(0, comprada.uid);
  assert.equal(p.elixir, elixirPreVenda + refund);
  // rerolar durante a batalha: não lança
  assert.doesNotThrow(() => m.reroll(0));

  // posicionar mexe no tabuleiro em combate → recusado
  const banco = giveUnit(m, p, 'persa', 1);
  assert.throws(() => m.place(0, banco.uid, { col: 2, row: 0 }), /fase/i);
});

test('beginPrep fora de battle lança', () => {
  const m = humanMatch();
  assert.throws(() => m.beginPrep(), /battle/); // ainda em prep
});

// ── Perfis de bot (Frente 2) ────────────────────────────────────────────────

test('perfis: atribuição determinística, distintos na partida, todos usados entre seeds', () => {
  for (let pid = 0; pid < 4; pid++) {
    assert.equal(profileFor(42, pid), profileFor(42, pid));
  }
  // Numa partida os 4 jogadores sempre recebem perfis DISTINTOS (GDD §4).
  // Com 6 perfis e 4 jogadores, dois ficam de fora — quais, depende da seed.
  const numa = new Set([0, 1, 2, 3].map((pid) => profileFor(42, pid)));
  assert.equal(numa.size, 4);
  // Variando a seed, todo perfil entra em jogo — nenhum é inalcançável.
  const entreSeeds = new Set(
    Array.from({ length: 50 }, (_, seed) => [0, 1, 2, 3].map((pid) => profileFor(seed, pid))).flat(),
  );
  assert.deepEqual([...entreSeeds].sort(), [...PROFILES].sort());
});

test('perfis: todo trio de bots é possível — sem viés de vizinhança no array', () => {
  // Regressão: com PROFILES[(seed + id) % n] os bots saíam sempre VIZINHOS no
  // array, então só 5 dos C(5,3)=10 trios aconteciam e o balance (mesmo
  // variedBot) nunca media os outros.
  const combos = new Set<string>();
  for (let i = 0; i < PROFILES.length; i++) {
    for (let j = i + 1; j < PROFILES.length; j++) {
      for (let k = j + 1; k < PROFILES.length; k++) {
        combos.add([PROFILES[i], PROFILES[j], PROFILES[k]].sort().join('+'));
      }
    }
  }
  const vistos = new Set<string>();
  for (let seed = 0; seed < 300; seed++) {
    const bots = [1, 2, 3].map((pid) => profileFor(seed, pid));
    assert.equal(new Set(bots).size, 3, `perfis repetidos na seed ${seed}: ${bots.join(',')}`);
    vistos.add([...bots].sort().join('+'));
  }
  assert.deepEqual([...vistos].sort(), [...combos].sort());
});

test('economista: preserva múltiplos de 5 cedo; gasta na rodada de gatilho', () => {
  const cfg = loadConfig();
  const m = humanMatch();
  const p = m.state.players[0];
  // já tem corpo em campo (regra "campo primeiro, poupança depois")
  giveUnit(m, p, 'frajola');
  giveUnit(m, p, 'telhado');
  giveUnit(m, p, 'vira_lata');
  p.shop = ['maine_coon', 'persa', 'bengal']; // 4+3+2 = dá para gastar tudo
  p.elixir = 9;
  botByProfile.economista(m, 0);
  assert.ok(p.elixir >= 5, `economista gastou os juros (sobrou ${p.elixir})`);
  assert.ok(p.board.length > 0, 'economista deve posicionar o que comprou');

  m.state.round = cfg.bots.economistaRodadaGastar;
  p.shop = ['maine_coon', 'persa', 'bengal'];
  p.elixir = 9;
  p.bench = [];
  botByProfile.economista(m, 0);
  assert.ok(p.elixir < 5, `na rodada de gastar deveria soltar a poupança (sobrou ${p.elixir})`);
});

test('rolador: completa par antes de comprar unidade mais cara', () => {
  const m = humanMatch();
  const p = m.state.players[0];
  giveUnit(m, p, 'vira_lata');
  m.state.pool['vira_lata'] -= 1;
  p.shop = ['maine_coon', 'vira_lata', 'persa'];
  p.elixir = 5; // paga o maine coon (4), mas o par de vira-lata (1) vem primeiro
  botByProfile.rolador(m, 0);
  const viraLata2 = [...p.bench, ...p.board.map((b) => b.unit)].find(
    (u) => u.unitId === 'vira_lata' && u.stars === 2,
  );
  assert.ok(viraLata2, 'rolador deveria ter fundido vira-lata 2★');
});

test('colecionador: prefere a oferta que ativa threshold de trait', () => {
  const m = humanMatch();
  const p = m.state.players[0];
  giveUnit(m, p, 'frajola'); // rua + bola de pelo (1 distinto em cada)
  m.state.pool['frajola'] -= 1;
  p.shop = ['gato_do_mato', 'telhado', null]; // gato-do-mato abre traits novos (score 2) vs telhado ativa Rua ✓2 (score 4)
  // elixir para exatamente UMA compra, seja qual for o tier das duas
  p.elixir = Math.max(unitById('gato_do_mato').custo, unitById('telhado').custo);
  botByProfile.colecionador(m, 0);
  const owned = [...p.bench, ...p.board.map((b) => b.unit)].map((u) => u.unitId);
  assert.ok(owned.includes('telhado'), 'colecionador deveria escolher telhado (ativa Gatos de Rua ✓2)');
  assert.ok(!owned.includes('gato_do_mato'));
});

test('flex: mesmo valor total que o rolador, mas trait desempata a escalação', () => {
  // Os dois compram igual (roladorBuyPolicy) e só diferem no TeamSelector, então
  // este cenário isola o desempate: 4 unidades, boardLimit 3, e as duas de custo 1
  // empatam em valor — só uma delas fecha Gatos Selvagens ✓2 com o Chibiu.
  const build = () => {
    const m = humanMatch();
    const p = m.state.players[0];
    p.elixir = 0; // sem compras nem reroll: sobra só a fase de escalação
    giveUnit(m, p, 'maine_coon'); // c4 selvagem+bola   → valor 4
    giveUnit(m, p, 'persa'); // c3 burgues+bola    → valor 3
    giveUnit(m, p, 'vira_lata'); // c1 rua+arranhador  → valor 1, uid menor
    giveUnit(m, p, 'bengal'); // c1 selvagem+caçador → valor 1, fecha Selvagem ✓2
    return { m, p };
  };
  const teamOf = (profile: 'rolador' | 'flex') => {
    const { m, p } = build();
    botByProfile[profile](m, 0);
    return p.board.map((b) => b.unit);
  };
  const totalValue = (us: { unitId: string; stars: number }[]): number =>
    us.reduce((s, u) => s + unitById(u.unitId).custo * copiesInvested(u.stars), 0);

  const rolador = teamOf('rolador');
  const flex = teamOf('flex');

  assert.equal(flex.length, 3);
  assert.equal(
    totalValue(flex),
    totalValue(rolador),
    'flex nunca sacrifica valor bruto — trait só decide empate',
  );
  assert.ok(
    flex.some((u) => u.unitId === 'bengal'),
    'flex desempata pela unidade que fecha Selvagem ✓2',
  );
  assert.ok(
    rolador.some((u) => u.unitId === 'vira_lata'),
    'rolador desempata por uid e ignora o trait',
  );
});

test('burguês: renda e reroll grátis seguem o threshold ativo, banco não conta', () => {
  const cfg = loadConfig();
  // Valores lidos do traits.json: o teste vale a REGRA (o threshold ativo manda,
  // o maior substitui o menor), não os números — que a Fase 3 ainda mexe.
  const burgues = traitById('burgues');
  const valorDe = (count: number, tipo: string) =>
    (burgues.thresholds.find((t) => t.count === count)!.effects.find((e) => e.type === tipo)
      ?.value ?? 0);
  const tiers = burgues.thresholds.map((t) => t.count).sort((a, b) => a - b);
  const menor = tiers[0];
  const maior = tiers[tiers.length - 1];

  const m = humanMatch();
  m.state.round = 7; // boardLimit 6 comporta os 4 burgueses
  const p = m.state.players[0];
  const BURGUESES = ['madame', 'siames', 'persa', 'maneki'];

  // sobe de um em um: cada vez que cruza um threshold, a renda passa a ser a dele
  const colocados: number[] = [];
  for (let i = 0; i < BURGUESES.length; i++) {
    const u = giveUnit(m, p, BURGUESES[i]);
    m.place(0, u.uid, { col: i, row: 0 });
    colocados.push(u.uid);
    const distintos = colocados.length;
    if (distintos < menor) continue;
    const ativo = distintos >= maior ? maior : menor;
    p.elixir = 0;
    p.streak = 0; // isola a renda de trait do bônus de streak (GDD v0.13)
    m.playRound();
    assert.equal(
      p.elixir,
      cfg.economy.baseIncome + valorDe(ativo, 'incomePerRound'),
      `${distintos} burgueses distintos → renda do ✓${ativo}`,
    );
    assert.equal(
      p.freeRerollsLeft,
      valorDe(ativo, 'freeRerollsPerRound'),
      `${distintos} burgueses distintos → rerolls grátis do ✓${ativo}`,
    );
  }

  // burgueses só no banco não geram bônus. Campo cheio de não-burgueses para
  // o auto-preenchimento não mover os burgueses do banco.
  const q = m.state.players[1];
  for (let i = 0; i < boardLimit(7); i++) {
    const u = giveUnit(m, q, 'frajola'); // rua/bola de pelo (não burguês)
    m.place(1, u.uid, { col: i % 5, row: Math.floor(i / 5) });
  }
  giveUnit(m, q, 'madame'); // burguês fica no banco (campo cheio)
  giveUnit(m, q, 'siames');
  q.elixir = 0;
  q.streak = 0;
  m.playRound();
  assert.equal(q.elixir, cfg.economy.baseIncome);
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

// ── Fase 4: protocolo de ações e visão por jogador ──────────────────────────
// applyAction e viewFor são a costura do servidor autoritativo: o cliente manda
// uma ação, o servidor aplica e rebroadcasta a visão. Aqui garantimos que (a)
// aplicar via protocolo é idêntico a chamar o método, e (b) a visão esconde o
// privado dos adversários e é serializável (JSON).

test('actions: applyAction é idêntico a chamar os métodos de Match', () => {
  const seed = 777;
  const viaMethods = humanMatch(seed);
  const viaActions = humanMatch(seed);

  // Mesma sequência pelos dois caminhos. Matches idênticos e determinísticos →
  // o uid comprado é o mesmo dos dois lados, então reusar u.uid é seguro.
  viaMethods.reroll(0);
  const u = viaMethods.buy(0, 0);
  viaMethods.place(0, u.uid, { col: 2, row: 0 });
  viaMethods.setShopLock(0, true);

  applyAction(viaActions, 0, { type: 'reroll' });
  applyAction(viaActions, 0, { type: 'buy', slot: 0 });
  applyAction(viaActions, 0, { type: 'place', uid: u.uid, cell: { col: 2, row: 0 } });
  applyAction(viaActions, 0, { type: 'setShopLock', locked: true });

  assert.equal(JSON.stringify(viaMethods.state), JSON.stringify(viaActions.state));
});

test('actions: ação inválida propaga o Error do core (fase e validação)', () => {
  const m = humanMatch(778);
  m.resolveRound(); // sai de 'prep' → posicionar fica indisponível
  assert.throws(() => applyAction(m, 0, { type: 'place', uid: 1, cell: { col: 0, row: 0 } }), /fase/i);
});

test('view: viewFor esconde o privado dos adversários e expõe o do dono', () => {
  const m = humanMatch(999);
  m.buy(0, 0); // dá algum estado privado ao jogador 0
  const v = viewFor(m, 0);

  assert.equal(v.you, 0);
  assert.equal(v.players.length, 4);
  assert.equal(v.round, 1);
  assert.equal(typeof v.boardLimit, 'number');
  assert.ok(v.pool && typeof v.pool === 'object'); // pool é compartilhado

  const me = v.players[0];
  assert.ok(me.self);
  assert.equal(typeof me.elixir, 'number');
  assert.ok(Array.isArray(me.bench) && Array.isArray(me.shop));
  assert.equal(typeof me.shopLocked, 'boolean');

  const opp = v.players[1];
  assert.equal(opp.self, false);
  assert.equal(opp.elixir, undefined); // privado escondido
  assert.equal(opp.bench, undefined);
  assert.equal(opp.shop, undefined);
  assert.equal(opp.shopLocked, undefined);
  assert.equal(typeof opp.hp, 'number'); // público visível
  assert.ok(Array.isArray(opp.board));
});

test('view: MatchView faz round-trip por JSON sem perda', () => {
  const m = humanMatch(1010);
  m.buy(0, 0);
  const v = viewFor(m, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
});

// ── Habilidades de capstone (GDD §3.10.3) ───────────────────────────────────
// Nenhuma habilidade existe no traits.json ainda (passo 3), então os testes da
// MÁQUINA injetam uma. Cada injeção também ZERA os efeitos de stat do
// threshold: o que está sob teste é a habilidade, e sem isso a asserção
// dependeria de números de balanceamento que mudam.

interface Injecao {
  traitId: string;
  count: number;
  /** ausente = REMOVE a habilidade daquele threshold */
  ability?: TraitAbility;
}

function comHabilidades<T>(injecoes: Injecao[], fn: () => T): T {
  const original: GameData = { units: loadUnits(), traits: loadTraits(), config: loadConfig() };
  const copia: GameData = structuredClone(original);
  for (const inj of injecoes) {
    const trait = copia.traits.find((t) => t.id === inj.traitId)!;
    const th = trait.thresholds.find((x) => x.count === inj.count)!;
    th.effects = [];
    if (inj.ability) th.ability = inj.ability;
    else delete th.ability;
  }
  initGameData(copia);
  try {
    return fn();
  } finally {
    initGameData(original);
  }
}

/** Filtra eventos por tipo ESTREITANDO o tipo (filter sozinho não estreita). */
const soDoTipo = <K extends BattleEvent['type']>(
  eventos: BattleEvent[],
  type: K,
): Extract<BattleEvent, { type: K }>[] =>
  eventos.filter((e): e is Extract<BattleEvent, { type: K }> => e.type === type);

/** Explode ao morrer, com alcance que cobre o tabuleiro inteiro. */
const EXPLODE: TraitAbility = {
  trigger: 'onDeath',
  effects: [{ type: 'aoeDamage', damage: 100000, radius: 20 }],
};

test('habilidade: só o threshold ATIVO dispara (a do menor não sobrevive)', () => {
  // Independente da ESTRUTURA de thresholds (2/4 hoje, 2/3/4 antes): habilidade
  // só no tier de baixo, tier de cima sem nenhuma. Cruzar para cima tem de
  // APAGAR a mecânica — é a regra "o maior substitui o menor" (§3.4), e é
  // justamente por ela que o traits.json repete a habilidade nos dois tiers.
  const tiers = traitById('rua').thresholds.map((t) => t.count).sort((a, b) => a - b);
  const menor = tiers[0];
  const maior = tiers[tiers.length - 1];
  const RUAS = ['frajola', 'telhado', 'vira_lata', 'noruegues']; // os 4 gatos de rua

  const injecao: Injecao[] = [
    { traitId: 'rua', count: menor, ability: { trigger: 'onBattleStart', effects: [{ type: 'markTarget' }] } },
    { traitId: 'rua', count: maior }, // sem habilidade
  ];
  const rodar = (n: number) =>
    comHabilidades(injecao, () =>
      simulateBattle({
        boardA: RUAS.slice(0, n).map((id, i) => at(id, i, 0)),
        boardB: [at('persa', 2, 0)],
      }),
    );

  assert.ok(
    rodar(menor).events.some((e) => e.type === 'ability' && e.traitId === 'rua'),
    `✓${menor} dispara a habilidade`,
  );
  assert.equal(
    rodar(maior).events.filter((e) => e.type === 'ability').length,
    0,
    `✓${maior} substitui o ✓${menor} e não tem habilidade`,
  );
});

test('habilidade: markTarget foca o inimigo de maior ATK e multiplica o dano nele', () => {
  // Caçadores (telhado + bengal, ambos alcance 3) contra um alvo FRACO perto e
  // um FORTE longe: sem marcação atacariam o perto.
  const boardA = [at('telhado', 2, 0), at('bengal', 1, 0)];
  const boardB = [at('frajola', 2, 0), at('maine_coon', 2, 1)]; // 40 atk perto · 110 atk longe

  const marcar = (damageMult: number) =>
    comHabilidades(
      [{ traitId: 'cacador', count: 2, ability: { trigger: 'onBattleStart', effects: [{ type: 'markTarget', damageMult }] } }],
      () => simulateBattle({ boardA, boardB }),
    );
  const marcado = marcar(2);
  const semBonus = marcar(1); // marca igual, dano normal — isola o multiplicador
  const semMarca = comHabilidades(
    [{ traitId: 'cacador', count: 2, ability: { trigger: 'onWake', effects: [{ type: 'markTarget' }] } }], // gatilho que nunca ocorre aqui
    () => simulateBattle({ boardA, boardB }),
  );

  const idxDe = (r: typeof marcado, unitId: string) =>
    (r.events.find((e) => e.type === 'spawn' && e.unitId === unitId) as { idx: number }).idx;
  const forte = idxDe(marcado, 'maine_coon');
  const fraco = idxDe(marcado, 'frajola');
  const caçador = idxDe(marcado, 'telhado');

  const primeiro = (r: typeof marcado) =>
    r.events.find((e) => e.type === 'attack' && e.idx === caçador) as { target: number; dmg: number };
  assert.equal(primeiro(marcado).target, forte, 'com marcação, ataca o de maior ATK');
  assert.equal(primeiro(semMarca).target, fraco, 'sem marcação, ataca o mais perto');
  // damageMult 2 sobre o alvo marcado — razão contra a MESMA marcação sem bônus,
  // não valor absoluto (calibração-livre)
  assert.equal(primeiro(semBonus).target, forte);
  assert.equal(primeiro(marcado).dmg, primeiro(semBonus).dmg * 2);
});

test('habilidade: critNextAttack guarda o crítico para o PRIMEIRO golpe, e só ele', () => {
  // Arranhadores saltam para a retaguarda e abrem com um crítico: o valor vem
  // do timing (o salto), não de um stat permanente.
  const boardA = [at('gato_sombra', 2, 0), at('madame', 1, 0)]; // arranhador ✓2
  const boardB = [at('persa', 2, 0), at('maine_coon', 1, 0)];
  const rodar = (mult: number) =>
    comHabilidades(
      [{ traitId: 'arranhador', count: 2, ability: { trigger: 'onBattleStart', effects: [{ type: 'critNextAttack', mult }] } }],
      () => simulateBattle({ boardA, boardB }),
    );
  const critico = rodar(3);
  const controle = rodar(1); // mesma habilidade, sem bônus: isola o multiplicador

  const idx = (r: typeof critico, unitId: string) =>
    (r.events.find((e) => e.type === 'spawn' && e.unitId === unitId) as { idx: number }).idx;
  const sombra = idx(critico, 'gato_sombra');

  const golpes = (r: typeof critico) => soDoTipo(r.events, 'attack').filter((e) => e.idx === sombra);
  assert.ok(golpes(critico).length >= 2, 'a batalha tem mais de um golpe do arranhador');

  // exatamente um golpe marcado como crítico, e é o primeiro
  const marcados = golpes(critico).filter((e) => e.crit);
  assert.equal(marcados.length, 1, 'uma carga, um crítico');
  assert.equal(marcados[0].t, golpes(critico)[0].t, 'o crítico é o primeiro golpe');

  // ×3 no primeiro, igual ao controle no segundo
  assert.equal(golpes(critico)[0].dmg, golpes(controle)[0].dmg * 3);
  assert.equal(golpes(critico)[1].dmg, golpes(controle)[1].dmg);
});

test('habilidade: stun impede agir mas NÃO protege do dano (ao contrário do sono)', () => {
  const boardA = [at('gato_sombra', 0, 0), at('madame', 1, 0)]; // arranhador ✓2
  // Lado B sem NENHUM trait ativo (Neko e Bengal não compartilham trait): se B
  // ativasse Bola de Pelo, a explosão dela também atordoa e a asserção deixaria
  // de ser sobre o stun sob teste.
  const boardB = [at('maneki', 0, 0), at('bengal', 1, 0)];
  const r = comHabilidades(
    [{ traitId: 'arranhador', count: 2, ability: { trigger: 'onBattleStart', effects: [{ type: 'stun', ticks: 50, radius: 20 }] } }],
    () => simulateBattle({ boardA, boardB }),
  );
  const ladoB = new Set(
    r.events.filter((e) => e.type === 'spawn' && e.side === 'B').map((e) => (e as { idx: number }).idx),
  );
  // os DOIS arranhadores disparam, então há mais eventos que unidades — o que
  // importa é que todo inimigo tenha sido atordoado, e ninguém do lado A
  const atordoados = new Set(r.events.filter((e) => e.type === 'stun').map((e) => e.idx));
  assert.deepEqual([...atordoados].sort(), [...ladoB].sort());
  const agiuCedo = r.events.some(
    (e) => e.t < 50 && (e.type === 'attack' || e.type === 'move') && ladoB.has(e.idx),
  );
  assert.ok(!agiuCedo, 'unidade atordoada não ataca nem anda');
  // e leva dano cheio enquanto isso
  assert.ok(
    r.events.some((e) => e.type === 'attack' && e.t < 50 && ladoB.has(e.target)),
    'atordoada continua sendo alvo',
  );
});

test('habilidade: onAllyDeath só acorda o bando do MESMO trait, e não o morto', () => {
  // rua ✓2 (frajola + telhado) cura o bando quando um rua morre; madame (burguês
  // + arranhador) está no mesmo lado e não pode ser curada.
  const boardA = [at('frajola', 0, 0), at('telhado', 1, 0), at('madame', 2, 0)];
  const boardB = [at('maine_coon', 2, 0), at('noruegues', 1, 0)];
  // hasteBurst e não healPct de propósito: cura em unidade com HP cheio não
  // afeta ninguém e a habilidade não emite evento (por design) — o que tornaria
  // este teste dependente de quem levou dano antes.
  const r = comHabilidades(
    [{ traitId: 'rua', count: 2, ability: { trigger: 'onAllyDeath', effects: [{ type: 'hasteBurst', mult: 1.5, ticks: 30 }] } }],
    () => simulateBattle({ boardA, boardB }),
  );
  const idx = (unitId: string) =>
    (r.events.find((e) => e.type === 'spawn' && e.unitId === unitId) as { idx: number }).idx;

  const ruas = [idx('frajola'), idx('telhado')];
  const mortesDeRua = r.events.filter((e) => e.type === 'death' && ruas.includes(e.idx));
  assert.ok(mortesDeRua.length > 0, 'algum gato de rua morre nesta batalha');

  const disparos = soDoTipo(r.events, 'ability').filter((e) => e.traitId === 'rua');
  assert.ok(disparos.length > 0, 'a morte de um rua acorda o bando');
  for (const d of disparos) {
    assert.ok(ruas.includes(d.idx), 'quem responde é portador de rua');
    assert.ok(!d.alvos.includes(idx('madame')), 'a madame não é do bando');
    for (const alvo of d.alvos) assert.ok(ruas.includes(alvo), 'só portador de rua é afetado');
    const morte = mortesDeRua.find((m) => m.t === d.t);
    assert.ok(morte, 'o disparo coincide com a morte de um rua');
    assert.ok(!d.alvos.includes(morte!.idx), 'o morto não se beneficia');
  }
});

test('habilidade: oncePerBattle vale para o LADO todo, não por unidade', () => {
  const boardA = [at('gato_sombra', 0, 0), at('gato_fantasma', 1, 0)]; // místico ✓2
  const boardB = [at('maine_coon', 2, 0), at('noruegues', 1, 0), at('mau', 0, 0)];
  const r = comHabilidades(
    [{ traitId: 'mistico', count: 2, ability: { trigger: 'onDeath', oncePerBattle: true, effects: [{ type: 'reviveOnce', pct: 0.5 }] } }],
    () => simulateBattle({ boardA, boardB }),
  );
  const revives = r.events.filter((e) => e.type === 'revive');
  assert.equal(revives.length, 1, 'uma ressurreição por batalha, no time todo');
  // e a unidade volta de fato: morre, revive e volta a aparecer viva
  const revivido = revives[0].idx;
  assert.ok(
    r.events.some((e) => e.type === 'death' && e.idx === revivido && e.t <= revives[0].t),
    'só revive quem morreu',
  );
});

test('habilidade: explosão mútua termina — a resolução nunca é recursiva', () => {
  // Os dois lados explodem ao morrer, com alcance que cobre o tabuleiro. Se um
  // gatilho disparado DENTRO da resolução entrasse na resolução corrente, morte
  // geraria morte sem fim; como ele vai para a resolução SEGUINTE, a cadeia
  // avança um elo por vez e a batalha fecha.
  const boardA = [at('frajola', 0, 0), at('persa', 1, 0)];
  const boardB = [at('frajola', 0, 0), at('persa', 1, 0)];
  const r = comHabilidades(
    [{ traitId: 'bola_de_pelo', count: 2, ability: EXPLODE }],
    () => simulateBattle({ boardA, boardB }),
  );

  const mortes = soDoTipo(r.events, 'death');
  assert.equal(new Set(mortes.map((m) => m.idx)).size, mortes.length, 'ninguém morre duas vezes');
  assert.ok(r.ticks <= loadConfig().battle.maxTicks);

  // ao menos uma morte veio da explosão, não de um ataque normal: o matador tem
  // um evento 'ability' no mesmo tick
  const explosoes = soDoTipo(r.events, 'ability');
  assert.ok(
    mortes.some((m) => explosoes.some((a) => a.t === m.t && a.idx === m.killer)),
    'a explosão matou alguém (senão o teste não exercita a cadeia)',
  );
});

test('habilidade: determinismo — mesma batalha com habilidade dá eventos idênticos', () => {
  const boardA = [at('gato_sombra', 0, 0), at('madame', 1, 0), at('frajola', 2, 0)];
  const boardB = [at('persa', 0, 0), at('maine_coon', 1, 0), at('savannah', 2, 0)];
  const rodar = () =>
    comHabilidades(
      [
        { traitId: 'arranhador', count: 2, ability: { trigger: 'onBattleStart', effects: [{ type: 'stun', ticks: 20, radius: 2 }, { type: 'hasteBurst', mult: 2, ticks: 40 }] } },
        { traitId: 'bola_de_pelo', count: 2, ability: EXPLODE },
        { traitId: 'dorminhoco', count: 2, ability: { trigger: 'onWake', effects: [{ type: 'aoeDamage', damage: 300, radius: 1 }] } },
      ],
      () => simulateBattle({ boardA, boardB }),
    );
  assert.deepEqual(JSON.parse(JSON.stringify(rodar())), JSON.parse(JSON.stringify(rodar())));
});

// ── Registro de partidas (perfil) ───────────────────────────────────────────
let seedTeste = 0;
const res = (placement: number, over: Partial<MatchResult> = {}): MatchResult => ({
  matchId: matchIdFor('bots', seedTeste++),
  accountId: 'guest_teste',
  mode: 'bots',
  placement,
  rounds: 9,
  modifier: 'padrao',
  comp: [{ unitId: 'persa', stars: 1 }],
  at: 0,
  ...over,
});
const comp = (...ids: string[]) => ids.map((unitId) => ({ unitId, stars: 1 }));

test('record: média e taxa de top-2 saem da contagem por colocação', () => {
  const s = summarize([res(1), res(2), res(4), res(1)]);
  assert.equal(s.matches, 4);
  assert.deepEqual(s.byPlacement, [2, 1, 0, 1]);
  assert.equal(wins(s), 2);
  assert.equal(topCount(s), 3);
  assert.equal(avgPlacement(s), (1 + 2 + 4 + 1) / 4);
  assert.equal(topRate(s), 0.75);
});

test('record: sem partidas não há média (null, e não zero)', () => {
  const s = emptyStats();
  assert.equal(avgPlacement(s), null);
  assert.equal(topRate(s), null);
  assert.equal(s.matches, 0);
});

test('record: sequência de top-2 quebra no 3º lugar, e a melhor sobrevive', () => {
  //           1º  2º  3º  1º  2º   → melhor = 2 (as duas primeiras), atual = 2
  const s = summarize([res(1), res(2), res(3), res(1), res(2)]);
  assert.equal(s.currentStreak, 2);
  assert.equal(s.bestStreak, 2);
  // e o 4º lugar no fim zera a atual sem tocar na melhor
  const s2 = accrue(s, res(4));
  assert.equal(s2.currentStreak, 0);
  assert.equal(s2.bestStreak, 2);
});

test('record: agregado é incremental — o total não depende da janela do histórico', () => {
  // O store guarda só as últimas N linhas, mas acumula o agregado a cada
  // partida. Somar em duas etapas tem de dar o mesmo que somar tudo de uma vez,
  // senão "partidas jogadas" travaria no tamanho da janela.
  const todas = [res(3), res(1), res(2), res(4), res(1), res(1)];
  const deUmaVez = summarize(todas);
  const emDuasEtapas = todas.slice(3).reduce(accrue, summarize(todas.slice(0, 3)));
  assert.deepEqual(emDuasEtapas, deUmaVez);
});

test('record: colocação inválida é ignorada e não envenena a média', () => {
  const s = summarize([res(1), res(0), res(9), res(1.5), res(3)]);
  assert.equal(s.matches, 2); // só o 1º e o 3º
  assert.equal(avgPlacement(s), 2);
});

test('record: matchId separa modos com a mesma seed', () => {
  assert.notEqual(matchIdFor('bots', 4242), matchIdFor('online', 4242));
  assert.equal(matchIdFor('bots', 4242), matchIdFor('bots', 4242)); // estável
});

test('record: gatos mais jogados contam PARTIDAS, não casas do tabuleiro', () => {
  const freq = unitFrequency([
    // duas cópias do Persa numa partida (1★ + 2★, coexistem) contam como 1
    res(1, { comp: [{ unitId: 'persa', stars: 1 }, { unitId: 'persa', stars: 2 }, { unitId: 'mau', stars: 1 }] }),
    res(2, { comp: comp('persa') }),
    res(3, { comp: comp('mau') }),
    res(4, { comp: [] }),
  ]);
  // 'persa' foi inserido primeiro no Map, mas empate desempata por id: 'mau' vem
  // antes. A ordem é estável, e não a de inserção.
  assert.deepEqual(freq, [
    { unitId: 'mau', count: 2 },
    { unitId: 'persa', count: 2 },
  ]);
});

test('record: gatos mais jogados ordena por frequência antes do desempate', () => {
  const freq = unitFrequency([
    res(1, { comp: comp('zzz_ultimo', 'persa') }),
    res(2, { comp: comp('zzz_ultimo') }),
  ]);
  assert.deepEqual(freq, [
    { unitId: 'zzz_ultimo', count: 2 }, // 2 partidas ganha do id menor com 1
    { unitId: 'persa', count: 1 },
  ]);
});

test('record: byMode preserva a ordem cronológica (a sequência depende dela)', () => {
  const todas = [res(1), res(3, { mode: 'online' }), res(2), res(4, { mode: 'online' })];
  const bots = byMode(todas, 'bots');
  assert.deepEqual(bots.map((r) => r.placement), [1, 2]);
  assert.equal(summarize(bots).currentStreak, 2);
  assert.equal(summarize(byMode(todas, 'online')).currentStreak, 0);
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
