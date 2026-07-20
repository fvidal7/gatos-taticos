// ── Boot do servidor de jogo (Fase 4b). ─────────────────────────────────────
// Injeta os dados de jogo no core (uma vez), sobe o Colyseus com transporte
// WebSocket e registra a sala 'arena'. Roda com: npm run server
//   • porta:  PORT (env) ou 2567
//   • deploy: Railway/Fly/Render — a Vercel não segura WebSocket persistente,
//     então o PWA aponta para cá via env var (§10.6).

import { createServer } from 'node:http';
import { Server } from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { initFromDisk } from '../src/cli/node-data.js';
import { ArenaRoom } from './room.js';

initFromDisk(); // dados de jogo no core, como os CLIs fazem

const port = Number(process.env.PORT ?? 2567);
const gameServer = new Server({
  transport: new WebSocketTransport({ server: createServer() }),
});

gameServer.define('arena', ArenaRoom);

gameServer.listen(port).then(() => {
  console.log(`⚔️  Servidor Gatos Táticos ouvindo em ws://localhost:${port} (sala: 'arena')`);
});
