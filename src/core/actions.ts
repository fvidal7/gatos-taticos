// ── Protocolo de ações de preparação (Fase 4). ──────────────────────────────
// Uma união SERIALIZÁVEL que espelha os métodos de preparação validados de
// Match. É o contrato cliente→servidor: o cliente manda um MatchAction, o
// servidor autoritativo aplica com applyAction, que apenas despacha para o
// método correspondente. Toda a validação continua no core — os métodos lançam
// Error em ação inválida (fase errada, elixir insuficiente, célula ocupada…),
// e o servidor traduz o throw numa rejeição ao cliente (como o toast faz hoje).
//
// Nada aqui conhece rede, DOM ou UI. Determinístico por construção: não sorteia
// (o RNG mora em Match). Adicionar uma ação nova = uma variante aqui + um case
// no switch; o `never` final garante que nenhuma fique sem despacho.

import type { Match } from './match.js';
import type { Cell } from './types.js';

export type MatchAction =
  | { type: 'buy'; slot: number }
  | { type: 'sell'; uid: number }
  | { type: 'reroll' }
  | { type: 'setShopLock'; locked: boolean }
  | { type: 'place'; uid: number; cell: Cell }
  | { type: 'bench'; uid: number }
  | { type: 'merge'; src: number; dst: number }
  | { type: 'swap'; a: number; b: number }
  | { type: 'mergeOrSwap'; src: number; dst: number };

/**
 * Aplica uma ação em nome de `playerId`, delegando ao método validado de Match.
 * Propaga o Error do core quando a ação é inválida — o chamador (servidor)
 * decide o que fazer com a rejeição. Não retorna valor: o efeito é a mutação do
 * estado, que o servidor rebroadcasta via viewFor.
 */
export function applyAction(match: Match, playerId: number, action: MatchAction): void {
  switch (action.type) {
    case 'buy':
      match.buy(playerId, action.slot);
      return;
    case 'sell':
      match.sell(playerId, action.uid);
      return;
    case 'reroll':
      match.reroll(playerId);
      return;
    case 'setShopLock':
      match.setShopLock(playerId, action.locked);
      return;
    case 'place':
      match.place(playerId, action.uid, action.cell);
      return;
    case 'bench':
      match.bench(playerId, action.uid);
      return;
    case 'merge':
      match.merge(playerId, action.src, action.dst);
      return;
    case 'swap':
      match.swap(playerId, action.a, action.b);
      return;
    case 'mergeOrSwap':
      match.mergeOrSwap(playerId, action.src, action.dst);
      return;
    default: {
      const _exhaustive: never = action;
      throw new Error(`Ação desconhecida: ${JSON.stringify(_exhaustive)}`);
    }
  }
}
