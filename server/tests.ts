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
import { hostSeat, roomCode, sanitizeJoin, versionMismatch } from './lobby.js';
import { MAX_NAME, PROTOCOL_VERSION, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, normalizeRoomCode } from './protocol.js';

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
  time(): number {
    return this.now;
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
  phases: { phase: ArenaPhase; round: number; msLeft: number | null }[];
  rejects: { seatId: number; message: string }[];
  readys: { ready: number[]; humans: number[] }[]; // ready-up publicado (o "1/2")
}
function makeArena(seed: number, seats: SeatInit[], prepSeconds = 30) {
  const captured: Captured = { views: new Map(), viewCount: 0, rounds: [], phases: [], rejects: [], readys: [] };
  const hooks: ArenaHooks = {
    onView: (seatId, view) => {
      captured.views.set(seatId, view);
      captured.viewCount++;
    },
    onRoundResult: (r) => captured.rounds.push(r),
    onPhase: (info) => captured.phases.push(info),
    onReject: (seatId, message) => captured.rejects.push({ seatId, message }),
    onReady: (ready, humans) => captured.readys.push({ ready, humans }),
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

test('lobby: identidade do join é saneada (o cliente pode mandar qualquer coisa)', () => {
  const ok = sanitizeJoin({ accountId: 'guest_abc', displayName: '  Felino  ' }, 'sess', 0);
  assert.deepEqual(ok, { accountId: 'guest_abc', displayName: 'Felino' });
  // apelido cortado por caractere, sem quebrar emoji, e sem caractere de controle
  const longo = sanitizeJoin({ displayName: '\u0007' + '🐱'.repeat(30) }, 'sess', 1);
  assert.equal(Array.from(longo.displayName).length, MAX_NAME);
  assert.ok(Array.from(longo.displayName).every((c) => c === '🐱'));
  // lixo vira os fallbacks: id descartável da sessão e "Jogador N" pelo assento
  assert.deepEqual(sanitizeJoin(undefined, 'sess', 2), { accountId: 'guest-sess', displayName: 'Jogador 3' });
  assert.equal(sanitizeJoin({ accountId: 'x'.repeat(65) }, 'sess', 0).accountId, 'guest-sess');
  assert.equal(sanitizeJoin({ accountId: 42, displayName: { a: 1 } }, 'sess', 3).displayName, 'Jogador 4');
});

test('lobby: versão do cliente precisa bater (protocolo e dados)', () => {
  assert.equal(versionMismatch({ protocol: PROTOCOL_VERSION, data: 'abc' }, 'abc'), null);
  assert.match(versionMismatch({ protocol: PROTOCOL_VERSION, data: 'velho' }, 'abc')!, /vers/);
  assert.match(versionMismatch({ protocol: PROTOCOL_VERSION + 1, data: 'abc' }, 'abc')!, /vers/);
  // cliente anterior ao handshake (não manda nada) também é recusado
  assert.match(versionMismatch({ accountId: 'g', displayName: 'n' }, 'abc')!, /vers/);
  assert.match(versionMismatch(undefined, 'abc')!, /vers/);
});

test('lobby: código de sala tem 4 letras do alfabeto sem I/O e não repete um em uso', () => {
  let i = 0;
  const seq = [0, 1, 2, 3, 0, 1, 2, 4]; // 1º sorteio "ABCD" (em uso), 2º "ABCE"
  const pick = (n: number) => seq[i++ % seq.length] % n;
  const code = roomCode(pick, new Set(['ABCD']));
  assert.equal(code, 'ABCE');
  assert.equal(code.length, ROOM_CODE_LENGTH);
  assert.ok(!ROOM_CODE_ALPHABET.includes('I') && !ROOM_CODE_ALPHABET.includes('O'));
  // sem saída (tudo em uso) lança em vez de travar
  assert.throws(() => roomCode(() => 0, new Set(['AAAA'])), /livre/);
});

test('lobby: o código digitado é normalizado (minúscula, espaço, traço)', () => {
  assert.equal(normalizeRoomCode(' hu-wu '), 'HUWU');
  assert.equal(normalizeRoomCode('Huwu'), 'HUWU');
  assert.equal(normalizeRoomCode('h u w u!'), 'HUWU');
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
  // Quatro assentos humanos: a rodada decisiva tem sempre alguém assistindo (com
  // um humano só, ele costuma cair antes, e as rodadas só de bots não têm janela).
  const clock = new FakeClock();
  const timed: { phase: ArenaPhase; at: number }[] = [];
  const hooks: ArenaHooks = {
    onView: () => {},
    onRoundResult: () => {},
    onPhase: ({ phase }) => timed.push({ phase, at: clock.now }),
    onReject: () => {},
  };
  const humano = (n: number): SeatInit => ({ accountId: `guest-${n}`, displayName: `P${n}` });
  const arena = new Arena({
    seed: 4242,
    seats: [humano(0), humano(1), humano(2), humano(3)],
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

// A fase quem valida é o core (SHOP_PHASES em match.ts): a loja continua
// comprável durante o playback, o tabuleiro não. Os dois testes abaixo são a
// régua de que o servidor não duplica (nem endurece) essa regra.
test('arena: a loja segue comprável durante a batalha (paridade com o offline)', () => {
  const { arena, captured } = makeArena(123, [HUMAN, BOT(1), BOT(2), BOT(3)]);
  arena.start();
  arena.setReady(0); // resolve → fase battle
  assert.equal(arena.currentPhase, 'battle');
  const p = arena.match.state.players[0];
  // O reroll custa 1 — de elixir, ou de reroll grátis se o modificador da partida
  // (Ronrom Livre) der; o que sempre cai 1 é a soma dos dois.
  const antes = p.elixir + p.freeRerollsLeft;
  arena.action(0, { type: 'reroll' });
  assert.equal(captured.rejects.length, 0, 'rerolar no playback não é recusado');
  assert.equal(p.elixir + p.freeRerollsLeft, antes - 1, 'o reroll foi aplicado');
  arena.action(0, { type: 'setShopLock', locked: true });
  assert.equal(p.shopLocked, true, 'trancar vale na batalha');
  assert.equal(captured.rejects.length, 0);
});

test('arena: mexer no tabuleiro durante a batalha é recusado', () => {
  const { arena, captured } = makeArena(123, [HUMAN, BOT(1), BOT(2), BOT(3)]);
  arena.start();
  arena.action(0, { type: 'buy', slot: 0 }); // uma unidade minha, na prep
  const p = arena.match.state.players[0];
  const uid = (p.bench[0] ?? p.board[0]?.unit)?.uid;
  assert.ok(uid !== undefined, 'a compra na prep colocou uma unidade minha em jogo');
  arena.setReady(0); // resolve → fase battle (o auto-preenchimento pode ter posto em campo)
  arena.action(0, { type: 'place', uid: uid!, cell: { col: 0, row: 0 } });
  assert.equal(captured.rejects.length, 1);
  assert.match(captured.rejects[0].message, /fase/i);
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

// ── Ready-up publicado (o contador "1/2 prontos" da prep) ────────────────────
test('arena: o ready-up é publicado — 0/2 na prep, 1/2 ao apertar', () => {
  const { arena, captured } = makeArena(77, [HUMAN, { accountId: 'guest-1', displayName: 'P2' }, BOT(2), BOT(3)]);
  arena.start();
  assert.deepEqual(captured.readys.at(-1), { ready: [], humans: [0, 1] }, 'a prep nasce 0/2');
  arena.setReady(0);
  assert.deepEqual(captured.readys.at(-1), { ready: [0], humans: [0, 1] }, 'um pronto → 1/2');
  const antes = captured.readys.length;
  arena.setReady(1);
  // O 2/2 tem de SAIR antes de a rodada resolver: quem olha vê a conta fechar e
  // só então a batalha (se emitíssemos depois, o último a apertar nunca veria).
  assert.deepEqual(captured.readys[antes], { ready: [0, 1], humans: [0, 1] }, '2/2 antes do resolve');
  assert.equal(captured.rounds.length, 1, 'todos prontos → a rodada resolveu');
});

test('arena: quem desconecta sai do DENOMINADOR do ready-up', () => {
  const { arena, captured } = makeArena(78, [HUMAN, { accountId: 'guest-1', displayName: 'P2' }, BOT(2), BOT(3)]);
  arena.start();
  arena.setReady(0);
  assert.deepEqual(captured.readys.at(-1), { ready: [0], humans: [0, 1] });
  // O assento 1 cai: vira bot, deixa de ser esperado e a rodada resolve (o único
  // humano restante já estava pronto). O último ready-up publicado é o 1/1.
  arena.setConnected(1, false);
  assert.deepEqual(captured.readys.at(-1), { ready: [0], humans: [0] }, '1/1 — o caído não é mais esperado');
  assert.equal(captured.rounds.length, 1, 'a saída destravou o resolve');
});

// ── O que quem reconecta precisa receber ──────────────────────────────────────
test('arena: a fase sai com o tempo que falta (prep: o prazo; battle: a janela)', () => {
  const { arena, clock, captured } = makeArena(4242, [HUMAN, BOT(1), BOT(2), BOT(3)]);
  arena.start();
  assert.deepEqual(captured.phases.at(-1), { phase: 'prep', round: 1, msLeft: 30_000 });
  clock.now += 12_000; // o relógio anda sem disparar nada (o timer é em 30 s)
  assert.equal(arena.phaseInfo().msLeft, 18_000, 'quem reconecta aos 12 s vê 18 s');
  arena.setReady(0);
  const battle = captured.phases.at(-1)!;
  assert.equal(battle.phase, 'battle');
  const maior = Math.max(...arena.lastRound!.battles.map((b) => b.result.seconds));
  assert.equal(battle.msLeft, Math.min(maior + 4, 25) * 1000, 'janela = maior batalha + resumo, com teto');
  assert.equal(arena.lastRound!.round, 1, 'a rodada em replay fica disponível para reenvio');
});

test('arena: readyState é o mesmo ready-up publicado (para reenviar a quem volta)', () => {
  const { arena, captured } = makeArena(77, [HUMAN, { accountId: 'guest-1', displayName: 'P2' }, BOT(2), BOT(3)]);
  arena.start();
  arena.setReady(0);
  assert.deepEqual(arena.readyState(), captured.readys.at(-1));
});

// ── Entrada não confiável e ciclo de vida ────────────────────────────────────
test('arena: lixo no canal de ação vira recusa, sem lançar nem mexer no estado', () => {
  const { arena, captured } = makeArena(321, [HUMAN, BOT(1), BOT(2), BOT(3)]);
  arena.start();
  arena.action(0, { type: 'buy', slot: 0 });
  const p = arena.match.state.players[0];
  const uid = (p.bench[0] ?? p.board[0]?.unit)!.uid;
  const antes = JSON.stringify(arena.match.state);
  const lixo: unknown[] = [
    undefined,
    null,
    'buy',
    { type: 'place', uid, cell: { col: Number.NaN, row: 0 } }, // NaN: unidade que ninguém alcança
    { type: 'place', uid, cell: { col: 1.5, row: 0 } },
    { type: 'place', uid, cell: { col: '2', row: '0' } }, // string: dois gatos na mesma casa
    { type: 'setShopLock', locked: 'sim' },
    { type: 'buy', slot: '0' },
    { type: 'hackear' },
  ];
  for (const raw of lixo) assert.doesNotThrow(() => arena.action(0, raw));
  assert.equal(captured.rejects.length, lixo.length, 'cada lixo vira uma recusa');
  assert.equal(JSON.stringify(arena.match.state), antes, 'nenhum lixo mudou o estado');
});

test('arena: sem plateia (o único humano abandonou), o resto corre sem esperar', () => {
  const { arena, clock } = makeArena(4242, [HUMAN, BOT(1), BOT(2), BOT(3)]);
  arena.start();
  arena.setConnected(0, false);
  arena.abandon(0); // saiu de propósito / a reconexão expirou
  clock.runUntilIdle();
  assert.equal(arena.currentPhase, 'over');
  assert.equal(clock.now, 0, 'nenhuma preparação nem janela de replay esperou');
});

test('arena: desconectado SEM abandonar não acelera (pode voltar a tempo)', () => {
  const { arena, clock, captured } = makeArena(4242, [HUMAN, BOT(1), BOT(2), BOT(3)]);
  arena.start();
  arena.setConnected(0, false); // trancou a tela: a reconexão ainda está aberta
  assert.equal(captured.rounds.length, 0, 'a preparação não foi pulada');
  clock.runUntilIdle();
  assert.ok(clock.now >= 30_000, 'a preparação esperou o relógio');
});

test('arena: eliminado o último humano, ele vê a própria derrota e o resto acelera', () => {
  const clock = new FakeClock();
  const timed: { phase: ArenaPhase; round: number; at: number }[] = [];
  const rounds: RoundResult[] = [];
  const arena = new Arena({
    seed: 4242,
    seats: [HUMAN, BOT(1), BOT(2), BOT(3)],
    clock,
    hooks: {
      onView: () => {},
      onRoundResult: (r) => rounds.push(r),
      onPhase: ({ phase, round }) => timed.push({ phase, round, at: clock.now }),
    },
    prepSeconds: 30,
    summarySeconds: 4,
    battleWindowCapSeconds: 25,
  });
  arena.start();
  clock.runUntilIdle();
  assert.equal(arena.currentPhase, 'over');
  const morte = rounds.find((r) => r.eliminated.includes(0));
  assert.ok(morte, 'o humano parado é eliminado em algum momento');
  const batalhaDaMorte = timed.find((t) => t.phase === 'battle' && t.round === morte!.round)!;
  const overAt = timed.find((t) => t.phase === 'over')!.at;
  assert.ok(overAt > batalhaDaMorte.at, 'a batalha da eliminação teve a janela de replay');
  const depois = timed.filter((t) => t.at > batalhaDaMorte.at);
  assert.ok(
    depois.every((t) => t.at === overAt),
    'as rodadas só entre bots, depois dela, não esperaram nada',
  );
});

test('arena: dispose cancela o timer pendente e ignora o que chegar depois', () => {
  const { arena, clock, captured } = makeArena(555, [HUMAN, BOT(1), BOT(2), BOT(3)]);
  arena.start();
  arena.dispose();
  assert.equal(clock.runUntilIdle(), 0, 'nenhum timer sobrou na fila');
  arena.setReady(0);
  arena.action(0, { type: 'reroll' });
  assert.equal(captured.rounds.length, 0);
  assert.equal(captured.rejects.length, 0);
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
