// ── Visão por jogador (Fase 4). ─────────────────────────────────────────────
// O servidor é autoritativo e nunca manda o MatchState inteiro a um cliente —
// isso vazaria a loja e o banco dos adversários. Manda a VISÃO daquele jogador:
//
//   • Público (todos veem):  hp, streak, colocação, alive, nome e o TABULEIRO
//     de cada jogador — o scouting já expõe os boards na UI atual.
//   • Privado (só o dono):   elixir, banco, loja, cadeado e rerolls grátis.
//   • Global/compartilhado:  rodada, fase, modificador, pool e os getters
//     efetivos (boardLimit/maxHp/shopSlots, já com o modificador da v0.16).
//
// Regra nº 1 do projeto: a divisão público/privado é regra de jogo, nasce no
// core; a UI só renderiza a visão. O RoundResult (com os BattleEvent[]) é
// broadcast à parte, direto de resolveRound — os boards já são públicos, então
// os replays não vazam nada novo.
//
// A visão COMPARTILHA referências com o MatchState (não clona): serve para ser
// serializada com JSON.stringify (o servidor) ou lida como somente-leitura (a
// UI, que já trata match.player() assim). Não mute uma MatchView.

import type { Match } from './match.js';
import type { MatchModifier, MatchPhase, PlacedUnit, UnitInstance } from './types.js';

/** Um jogador na visão de outro. Os campos privados só vêm preenchidos quando
 *  `self` é true (o próprio jogador a quem esta visão pertence). */
export interface PlayerView {
  id: number;
  nome: string;
  isBot: boolean;
  hp: number;
  alive: boolean;
  placement: number | null;
  streak: number;
  board: PlacedUnit[]; // público (scouting)
  self: boolean;
  // ── privados: presentes só quando self === true ──
  elixir?: number;
  bench?: UnitInstance[];
  shop?: (string | null)[];
  shopLocked?: boolean;
  freeRerollsLeft?: number;
}

export interface MatchView {
  seed: number;
  round: number;
  phase: MatchPhase;
  modifier: MatchModifier;
  pool: Record<string, number>; // compartilhado entre os 4
  boardLimit: number; // getters efetivos (com modificador, v0.16)
  maxHp: number;
  shopSlots: number;
  you: number; // id de quem está vendo
  players: PlayerView[];
}

/** Monta a visão do jogador `viewerId` sobre o estado atual do match. */
export function viewFor(match: Match, viewerId: number): MatchView {
  const s = match.state;
  const players: PlayerView[] = s.players.map((p) => {
    const self = p.id === viewerId;
    const view: PlayerView = {
      id: p.id,
      nome: p.nome,
      isBot: p.isBot,
      hp: p.hp,
      alive: p.alive,
      placement: p.placement,
      streak: p.streak,
      board: p.board,
      self,
    };
    if (self) {
      view.elixir = p.elixir;
      view.bench = p.bench;
      view.shop = p.shop;
      view.shopLocked = p.shopLocked;
      view.freeRerollsLeft = p.freeRerollsLeft;
    }
    return view;
  });
  return {
    seed: s.seed,
    round: s.round,
    phase: s.phase,
    modifier: s.modifier,
    pool: s.pool,
    boardLimit: match.boardLimit,
    maxHp: match.maxHp,
    shopSlots: match.shopSlots,
    you: viewerId,
    players,
  };
}
