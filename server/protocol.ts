// ── Contrato de fio cliente↔servidor (Fase 4b). ─────────────────────────────
// Um lugar só para os tipos e canais das mensagens, importado pelo room (aqui)
// e pelo cliente de rede (4c). O transporte é Colyseus + JSON simples (decisão
// §10.7): nada de @colyseus/schema — os payloads são objetos JSON planos
// (MatchView, RoundResult), serializados pelo MsgPack do Colyseus.

import type { MatchAction } from '../src/core/actions.js';
import type { MatchView } from '../src/core/view.js';
import type { RoundResult } from '../src/core/types.js';

// Fase da arena, definida AQUI (não em arena.ts) para o protocolo ser um leaf:
// depende só do core. Assim o cliente (UI) pode importar este contrato de fio
// sem puxar arena.ts nem o Colyseus para o bundle do browser.
export type ArenaPhase = 'prep' | 'battle' | 'over';

/** Opções do join (cliente → servidor): a identidade de convidado da §10. */
export interface JoinOptions {
  accountId: string; // id do convidado (localStorage)
  displayName: string; // apelido livre
}

/** Canais cliente → servidor. */
export const C2S = {
  action: 'action', // { action: MatchAction }
  ready: 'ready', // {} — pulou a preparação
  start: 'start', // {} — host inicia com bots nos assentos vazios
  rematch: 'rematch', // {} — quero jogar de novo: devolve a sala ao lobby
} as const;

export interface ActionMsg {
  action: MatchAction;
}

/** Canais servidor → cliente. */
export const S2C = {
  seat: 'seat', // SeatMsg — qual assento este cliente ocupa
  lobby: 'lobby', // LobbyState
  view: 'view', // MatchView (privada, só ao dono)
  round: 'round', // RoundResult (a todos; boards já são públicos)
  phase: 'phase', // PhaseMsg
  reject: 'reject', // RejectMsg — ação recusada pelo core
  ready: 'ready', // ReadyMsg — quem já pulou a preparação (contador "1/2")
} as const;

export interface SeatMsg {
  seatId: number;
}

export interface LobbyState {
  code: string; // roomId — o "código da sala" a compartilhar
  started: boolean;
  /** Quantas partidas esta sala já começou. 0 = ninguém jogou ainda; o cliente
   *  usa como chave de remontagem, para o estado de uma partida não vazar na
   *  seguinte. */
  matchNonce: number;
  seats: {
    seatId: number;
    displayName: string;
    connected: boolean;
    isBot: boolean;
    /** Já pediu revanche (ou entrou durante o lobby de revanche). Quando todos
     *  os conectados estão prontos, a próxima partida começa sozinha. */
    readyForNext: boolean;
  }[];
}

export interface PhaseMsg {
  phase: ArenaPhase;
  round: number;
}

export interface RejectMsg {
  message: string;
}

/**
 * Ready-up da preparação: o "1/2 prontos". Estado de ORQUESTRAÇÃO (vive no
 * Arena, não no Match), então não entra na MatchView — o core não sabe que
 * ready-up existe.
 *
 * `humans` é o denominador de verdade: os assentos que o `resolve` espera, isto
 * é humanos VIVOS E CONECTADOS. Quem cai vira bot e sai da lista (senão o
 * contador ficaria preso em 1/2 esperando alguém que já não joga); bots nunca
 * entram nela.
 */
export interface ReadyMsg {
  ready: number[]; // assentos que já apertaram Batalhar
  humans: number[]; // assentos esperados nesta preparação
}

// Reexportados por conveniência de quem importa o protocolo.
export type { MatchView, RoundResult, MatchAction };
