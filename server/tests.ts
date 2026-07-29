// Testes da orquestração do servidor (Fase 4b).
//   npm run test:server
//
// O Arena é dirigido por um RELÓGIO FALSO: nada espera tempo real e nenhum
// socket é aberto. Provamos o loop de rodadas ponta a ponta (com bots), o
// ready-up encurtando a prep, a recusa de ação fora de fase, o "bot assume ao
// desconectar" e o sigilo da visão por assento.

import assert from 'node:assert/strict';
import { initFromDisk } from '../src/cli/node-data.js';
import type { MatchView } from '../src/core/view.js';
import type { RoundResult } from '../src/core/types.js';
import { Arena, type ArenaHooks, type ArenaPhase, type Clock, type SeatInit, type TimerHandle } from './arena.js';
import { allReadyForNext, hostSeat } from './lobby.js';

initFromDisk();

type Test = [name: string, fn: () => void];
const tests: Test[] = [];
const test = (name: string, fn: () => void) => tests.push([name, fn]);

// ── Relógio falso ────────────────────────────────────────────────────────────
// Enfileira timeouts e os dispara em ordem de tempo. Cada rodada arma exatamente
// um timer por vez, que ao disparar arma o próximo — runUntilIdle escoa a fila
// até a partida acabar (finish não arma nada).
class FakeClock implements Clock {
  private q: { id: number; fn: () => void; at: number }[] = [];
  private seq = 0;
  now = 0;

  setTimeout(fn: () => void, ms: number): TimerHandle {
    const id = ++this.seq;
    this.q.push({ id, fn, at: this.now + ms });
    return id;
  }
  clearTimeout(handle: TimerHandle): void {
    this.q = this.q.filter((t) => t.id !== handle);
  }
  /** Dispara timers em ordem até a fila esvaziar (ou estourar o guard). */
  runUntilIdle(maxSteps = 5000): number {
    let steps = 0;
    while (this.q.length > 0 && steps++ < maxSteps) {
      this.q.sort((a, b) => a.at - b.at);
      const next = this.q.shift()!;
      this.now = next.at;
      next.fn();
    }
    return steps;
  }
}

// Captura tudo o que a arena emite, para as asserções.
interface Captured {
  views: Map<number, MatchView>; // última visão por assento
  viewCount: number;
  rounds: RoundResult[];
  phases: { phase: ArenaPhase; round: number }[];
  rejects: { seatId: number; message: string }[];
}
function makeArena(seed: number, seats: SeatInit[], prepSeconds = 30) {
  const captured: Captured = { views: new Map(), viewCount: 0, rounds: [], phases: [], rejects: [] };
  const hooks: ArenaHooks = {
    onView: (seatId, view) => {
      captured.views.set(seatId, view);
      captured.viewCount++;
    },
    onRoundResult: (r) => captured.rounds.push(r),
    onPhase: (phase, round) => captured.phases.push({ phase, round }),
    onReject: (seatId, message) => captured.rejects.push({ seatId, message }),
  };
  const clock = new FakeClock();
  const arena = new Arena({
    seed,
    seats,
    clock,
    hooks,
    prepSeconds,
    summarySeconds: 4,
    battleWindowCapSeconds: 25,
  });
  return { arena, clock, captured };
}

// ── Regras de assento do lobby (puras) ──────────────────────────────────────
test('lobby: host é o menor assento CONECTADO (o criador pode ter saído)', () => {
  assert.equal(hostSeat([true, true, false, false]), 0);
  assert.equal(hostSeat([false, true, true, false]), 1); // assento 0 saiu
  assert.equal(hostSeat([false, false, false, false]), null); // sala sem ninguém
});

test('lobby: revanche começa quando todo CONECTADO está pronto', () => {
  // desconectado não conta: senão um assento abandonado travaria a sala inteira
  assert.equal(allReadyForNext([true, true, false, false], [true, true, false, false]), true);
  assert.equal(allReadyForNext([true, true, false, false], [true, false, false, false]), false);
  assert.equal(allReadyForNext([true, false, false, false], [true, true, true, true]), true);
});

test('lobby: sala sem ninguém conectado NÃO começa sozinha', () => {
  assert.equal(allReadyForNext([false, false, false, false], [true, true, true, true]), false);
});

const HUMAN: SeatInit = { accountId: 'guest-0', displayName: 'Você' };
const BOT = (n: number): SeatInit => ({ accountId: null, displayName: `Bot ${n}` });

// ── Testes ───────────────────────────────────────────────────────────────────

test('arena: 1 humano + 3 bots joga a partida inteira até "over"', () => {
  const { arena, clock, captured } = makeArena(4242, [HUMAN, BOT(1), BOT(2), BOT(3)]);
  arena.start();
  const steps = clock.runUntilIdle();
  assert.ok(steps < 5000, 'a partida deve terminar (fila de timers escoa)');
  assert.equal(arena.currentPhase, 'over');
  assert.ok(captured.rounds.length >= 1, 'ao menos uma rodada resolvida');
  assert.equal(captured.phases.at(-1)?.phase, 'over');
  // alguém venceu (colocação 1 atribuída)
  const winner = arena.match.state.players.find((p) => p.placement === 1);
  assert.ok(winner, 'a partida termina com um 1º lugar');
});

test('arena: a batalha decisiva toca antes de "over" (janela de replay na última rodada)', () => {
  // Regressão: antes, a última rodada chamava finish() no mesmo tick do resultado,
  // e o cliente pulava a batalha final direto para a classificação. Agora a fase
  // 'battle' é segurada pela janela de replay também na rodada que encerra a partida.
  const clock = new FakeClock();
  const timed: { phase: ArenaPhase; at: number }[] = [];
  const hooks: ArenaHooks = {
    onView: () => {},
    onRoundResult: () => {},
    onPhase: (phase) => timed.push({ phase, at: clock.now }),
    onReject: () => {},
  };
  const arena = new Arena({
    seed: 4242,
    seats: [HUMAN, BOT(1), BOT(2), BOT(3)],
    clock,
    hooks,
    prepSeconds: 30,
    summarySeconds: 4,
    battleWindowCapSeconds: 25,
  });
  arena.start();
  clock.runUntilIdle();
  assert.equal(arena.currentPhase, 'over');
  const overAt = timed.find((p) => p.phase === 'over')!.at;
  const lastBattleAt = timed.filter((p) => p.phase === 'battle').at(-1)!.at;
  assert.ok(overAt > lastBattleAt, 'a janela de replay deve separar a batalha final do "over"');
});

test('arena: visão do assento humano esconde loja/banco dos adversários', () => {
  const { arena, captured } = makeArena(7, [HUMAN, BOT(1), BOT(2), BOT(3)]);
  arena.start(); // enterPrep já fez broadcast
  const v = captured.views.get(0)!;
  assert.ok(v, 'o humano recebe sua visão na prep');
  assert.equal(v.you, 0);
  assert.ok(v.players[0].self && v.players[0].shop !== undefined);
  assert.equal(v.players[1].self, false);
  assert.equal(v.players[1].shop, undefined); // adversário: loja escondida
  assert.equal(v.players[1].bench, undefined);
  // bots não recebem visão (não há dono humano)
  assert.equal(captured.views.has(1), false);
});

test('arena: ready-up de todos os humanos resolve a rodada antes do timer', () => {
  const { arena, clock, captured } = makeArena(99, [HUMAN, { accountId: 'guest-1', displayName: 'P2' }, BOT(2), BOT(3)]);
  arena.start();
  assert.equal(captured.rounds.length, 0); // nada resolvido ainda
  arena.setReady(0);
  assert.equal(captured.rounds.length, 0, 'um humano pronto não basta');
  arena.setReady(1);
  // ambos prontos → resolve sem o clock avançar a prep
  assert.equal(clock.now, 0);
  assert.equal(captured.rounds.length, 1, 'todos prontos → rodada resolve na hora');
  assert.equal(arena.currentPhase, 'battle');
});

test('arena: ação fora da preparação é recusada', () => {
  const { arena, captured } = makeArena(123, [HUMAN, BOT(1), BOT(2), BOT(3)]);
  arena.start();
  arena.setReady(0); // resolve → fase battle
  assert.equal(arena.currentPhase, 'battle');
  arena.action(0, { type: 'reroll' });
  assert.equal(captured.rejects.length, 1);
  assert.match(captured.rejects[0].message, /preparação/i);
});

test('arena: ação válida na prep aplica e rebroadcasta', () => {
  const { arena, captured } = makeArena(321, [HUMAN, BOT(1), BOT(2), BOT(3)]);
  arena.start();
  const before = arena.match.state.players[0].elixir;
  const countBefore = captured.viewCount;
  arena.action(0, { type: 'reroll' }); // custa 1 elixir
  assert.equal(arena.match.state.players[0].elixir, before - 1);
  assert.ok(captured.viewCount > countBefore, 'a ação rebroadcastou as visões');
});

test('arena: desconectar um humano faz o bot assumir o assento', () => {
  const { arena } = makeArena(555, [HUMAN, BOT(1), BOT(2), BOT(3)]);
  arena.start();
  assert.equal(arena.match.state.players[0].isBot, false);
  arena.setConnected(0, false);
  assert.equal(arena.match.state.players[0].isBot, true, 'desconectado → bot assume');
  arena.setConnected(0, true);
  assert.equal(arena.match.state.players[0].isBot, false, 'reconectado → volta ao humano');
});

// ── Runner ───────────────────────────────────────────────────────────────────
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
