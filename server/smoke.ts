// Smoke test do TRANSPORTE (Fase 4b): sobe o servidor de verdade, conecta um
// cliente colyseus.js real e prova o caminho completo por socket —
// join → 'seat' → 'view' (privada) → 'start' → 'phase' prep → 'ready' →
// 'round' + 'phase' battle. O loop de rodadas em si já é coberto pelos testes
// do Arena (relógio falso); aqui o que se verifica é a FIAÇÃO da rede.
//   npm run smoke

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { Server } from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Client } from 'colyseus.js';
import { initFromDisk } from '../src/cli/node-data.js';
import { dataFingerprint } from '../src/core/data.js';
import { ArenaRoom } from './room.js';
import {
  ERR_VERSION,
  PROTOCOL_VERSION,
  type LobbyState,
  type MatchView,
  type PhaseMsg,
  type ReadyMsg,
  type RejectMsg,
  type RoundResult,
  type SeatMsg,
} from './protocol.js';

const PORT = 2569;

/** Espera uma condição virar verdadeira até `ms`, senão rejeita. */
function waitUntil(label: string, pred: () => boolean, ms = 8000): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      if (pred()) return resolve();
      if (Date.now() - started > ms) return reject(new Error(`timeout esperando: ${label}`));
      setTimeout(tick, 25);
    };
    tick();
  });
}

async function main(): Promise<void> {
  initFromDisk();

  const gameServer = new Server({
    transport: new WebSocketTransport({ server: createServer() }),
  });
  gameServer.define('arena', ArenaRoom);
  await gameServer.listen(PORT);

  const client = new Client(`ws://localhost:${PORT}`);
  const got = {
    seat: null as SeatMsg | null,
    view: null as MatchView | null,
    lobby: null as LobbyState | null,
    phases: [] as PhaseMsg[],
    rounds: [] as RoundResult[],
    readys: [] as ReadyMsg[],
    rejects: [] as RejectMsg[],
  };
  const version = { protocol: PROTOCOL_VERSION, data: dataFingerprint() };

  let failure: unknown = null;
  try {
    const room = await client.joinOrCreate('arena', { accountId: 'guest-smoke', displayName: 'Smoke', ...version });
    room.onMessage('seat', (m: SeatMsg) => (got.seat = m));
    room.onMessage('lobby', (m: LobbyState) => (got.lobby = m));
    room.onMessage('view', (m: MatchView) => (got.view = m));
    room.onMessage('phase', (m: PhaseMsg) => got.phases.push(m));
    room.onMessage('round', (m: RoundResult) => got.rounds.push(m));
    room.onMessage('ready', (m: ReadyMsg) => got.readys.push(m));
    room.onMessage('reject', (m: RejectMsg) => got.rejects.push(m));

    await waitUntil('assento atribuído', () => got.seat !== null);
    assert.equal(got.seat!.seatId, 0, 'primeiro a entrar é o assento 0 (host)');

    // Versão diferente não entra na sala (no lobby, antes do start: depois a
    // sala tranca e a recusa seria por outro motivo). O código do erro é o que o
    // cliente reconhece para oferecer "Recarregar".
    await waitUntil('lobby recebido', () => got.lobby !== null);
    const outro = new Client(`ws://localhost:${PORT}`);
    await assert.rejects(
      outro.joinById(got.lobby!.code, { accountId: 'guest-velho', displayName: 'Velho', protocol: 0, data: 'x' }),
      (e: { code?: number; message?: string }) => e.code === ERR_VERSION && /vers/i.test(e.message ?? ''),
    );

    room.send('start'); // host inicia; assentos vazios viram bots
    await waitUntil('fase prep após start', () => got.phases.some((p) => p.phase === 'prep'));

    assert.ok(got.view, 'recebeu a visão privada na prep');
    assert.equal(got.view!.you, 0);
    assert.ok(got.view!.players[0].self && got.view!.players[0].shop !== undefined, 'vê a própria loja');
    assert.equal(got.view!.players[1].shop, undefined, 'não vê a loja do adversário');

    // ready-up pelo fio: a prep abre 0/1 (só um humano; os bots não contam)
    await waitUntil('ready-up publicado', () => got.readys.length >= 1);
    assert.deepEqual(got.readys.at(-1), { ready: [], humans: [0] }, 'prep nasce 0/1');

    // Lixo no canal de ação vira recusa — antes, um `send('action')` sem corpo
    // derrubava o processo inteiro, e uma célula NaN entrava no tabuleiro.
    room.send('action');
    room.send('action', { action: { type: 'place', uid: 1, cell: { col: Number.NaN, row: 0 } } });
    await waitUntil('lixo recusado', () => got.rejects.length >= 2);
    assert.match(got.rejects[0].message, /malformada/);

    room.send('ready'); // pula a prep → resolve na hora (1 humano)
    await waitUntil('rodada resolvida', () => got.rounds.length >= 1);
    await waitUntil('fase battle', () => got.phases.some((p) => p.phase === 'battle'));

    assert.ok(got.rounds[0].battles.length >= 1, 'a rodada tem batalhas');
    assert.ok(
      got.readys.some((r) => r.ready.length === 1),
      'o 1/1 saiu ANTES do resolve (é o que o contador da tela mostra)',
    );
    console.log(`  ✓ transporte ok — assento ${got.seat!.seatId}, código '${got.lobby?.code}', ` +
      `${got.rounds[0].battles.length} batalha(s) na rodada ${got.rounds[0].round}`);

    await room.leave();
  } catch (e) {
    failure = e;
  } finally {
    await gameServer.gracefullyShutdown(false);
  }

  if (failure) {
    console.error('  ✗ smoke falhou');
    console.error(`    ${(failure as Error).message}`);
    process.exit(1);
  }
  console.log('\n1 smoke passou');
  process.exit(0);
}

main();
