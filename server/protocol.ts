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

/**
 * Versão do CONTRATO de fio. Suba quando mudar canal, mensagem ou formato de
 * ação — cliente e servidor de versões diferentes não se entendem. Os DADOS de
 * jogo têm a própria impressão digital (`dataFingerprint` do core), conferida
 * junto na entrada da sala.
 */
export const PROTOCOL_VERSION = 2; // 2: ação buyAndPlace, msLeft nas fases, código de 4 letras

/** Código do erro de entrada por versão diferente (ServerError do onAuth). O
 *  cliente o reconhece para oferecer "Recarregar" em vez de só "Voltar". */
export const ERR_VERSION = 4409;

/**
 * Código da sala: 4 letras maiúsculas, sem as que se confundem com número (I, O)
 * — é para ser lido em voz alta e digitado no celular. Era o id interno do
 * Colyseus (9 caracteres com minúsculas, `_` e `-`), e o teclado do celular, que
 * capitaliza a 1ª letra, bastava para a entrada falhar.
 */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 4;

/** O que a pessoa digitou → o código: maiúsculas, só letras do alfabeto. */
export function normalizeRoomCode(input: string): string {
  return [...input.toUpperCase()].filter((c) => ROOM_CODE_ALPHABET.includes(c)).join('');
}

/** Limite do apelido. Mora no contrato porque vale dos dois lados: o cliente
 *  limita o campo, o servidor corta o que chegar (um cliente adulterado manda
 *  o que quiser, e o apelido é retransmitido a todos da sala). */
export const MAX_NAME = 16;

/** Opções do join (cliente → servidor): a identidade de convidado da §10 e a
 *  versão do cliente, que o servidor confere antes de dar o assento. */
export interface JoinOptions {
  accountId: string; // id do convidado (localStorage)
  displayName: string; // apelido livre
  protocol: number; // PROTOCOL_VERSION do cliente
  data: string; // dataFingerprint() do cliente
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
    /** Já pediu revanche (ou entrou durante o lobby de revanche). Só indicador
     *  (✓/⏳ no lobby): a próxima partida começa quando o anfitrião inicia. */
    readyForNext: boolean;
  }[];
}

export interface PhaseMsg {
  phase: ArenaPhase;
  round: number;
  /** quanto falta para a fase virar, em ms, no momento do envio — prep: o prazo
   *  (a contagem na tela); battle: a janela de replay (a batalha que não couber
   *  acelera). null em 'over'. Relativo, não absoluto: os relógios do servidor e
   *  do celular não batem. */
  msLeft: number | null;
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
