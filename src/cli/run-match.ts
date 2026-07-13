// Runner de console da Fase 2a: partida completa de 4 bots gulosos.
// Imprime, por rodada, economia, pareamentos, resultado das batalhas, dano e
// HP dos jogadores; ao final, a colocação de 1º a 4º.
//
//   npm run match            (seed padrão 42)
//   npm run match -- 1234    (seed explícita)

import { initFromDisk } from './node-data.js';
import { createMatch } from '../core/match.js';
import { profileFor, variedBot } from '../core/bot.js';
import { unitById } from '../core/data.js';
import type { PlayerState } from '../core/types.js';

initFromDisk();

const seed = Number(process.argv[2] ?? 42);
const match = createMatch(seed, { nomes: ['Ana', 'Beto', 'Caio', 'Duda'] });

const nome = (id: number): string => match.player(id).nome;

console.log(
  'Perfis: ' +
    match.state.players.map((p) => `${p.nome}=${profileFor(seed, p.id)}`).join('  '),
);

function fmtBoard(p: PlayerState): string {
  if (p.board.length === 0) return '(campo vazio)';
  return p.board
    .map((b) => `${unitById(b.unit.unitId).nome}${b.unit.stars > 1 ? ` ${b.unit.stars}★` : ''}`)
    .join(', ');
}

console.log(`═══ MERGE ARENA — partida de bots (Fase 2a) · seed ${seed} ═══`);

const t0 = performance.now();
const MAX_ROUNDS = 50; // trava de segurança — o GDD espera 8–12 rodadas

while (match.state.phase === 'prep' && match.state.round <= MAX_ROUNDS) {
  const round = match.state.round;
  const result = match.playRound(variedBot);

  console.log(`\n── Rodada ${round} ──`);
  for (const b of result.battles) {
    const va = b.pairing.a;
    const vb = b.pairing.b;
    const ghost = b.pairing.ghost ? ' (fantasma)' : '';
    const placar =
      b.result.winner === 'draw'
        ? 'empate'
        : `vitória de ${b.result.winner === 'A' ? nome(va) : nome(vb)}${b.result.winner === 'B' && b.pairing.ghost ? ' — fantasma' : ''}`;
    const dano = [
      b.damage.a > 0 ? `${nome(va)} −${b.damage.a} HP` : null,
      b.damage.b > 0 ? `${nome(vb)} −${b.damage.b} HP` : null,
    ].filter(Boolean).join(', ') || 'sem dano';
    console.log(`  ${nome(va)} vs ${nome(vb)}${ghost}: ${placar} em ${b.result.seconds.toFixed(1)}s (${dano})`);
  }
  for (const id of result.eliminated) {
    console.log(`  ☠ ${nome(id)} eliminado — ${match.player(id).placement}º lugar`);
  }
  const vivos = match.state.players
    .filter((p) => p.alive)
    .map((p) => `${p.nome} ${p.hp} HP · ${p.elixir}⚗`)
    .join('  |  ');
  if (vivos) console.log(`  Vivos: ${vivos}`);
}

const ms = performance.now() - t0;

console.log('\n═══ Fim de partida ═══');
const podium = [...match.state.players].sort((a, b) => (a.placement ?? 9) - (b.placement ?? 9));
for (const p of podium) {
  console.log(`  ${p.placement}º ${p.nome}${p.placement === 1 ? `  — time final: ${fmtBoard(p)}` : ''}`);
}
console.log(`\n${match.state.round} rodada(s), ${match.state.history.length} resolvidas em ${ms.toFixed(0)}ms`);

const poolNegativo = Object.entries(match.state.pool).filter(([, n]) => n < 0);
if (poolNegativo.length > 0) {
  console.error(`ERRO: pool negativo: ${JSON.stringify(poolNegativo)}`);
  process.exit(1);
}
if (match.state.phase !== 'over') {
  console.error(`ERRO: partida não terminou em ${MAX_ROUNDS} rodadas`);
  process.exit(1);
}
