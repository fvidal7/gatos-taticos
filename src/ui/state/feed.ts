// ── O que a tela de partida consome — o MESMO contrato nos dois modos. ──────
// Antes, MatchScreen (offline) e OnlineScreen tinham ~300 linhas espelhadas, e
// cada recurso novo precisava ser religado nas duas; o online divergiu mais de
// uma vez (o resumo perdeu o dano e o prêmio, o destaque do jogador ficou preso
// no assento 0). Agora existe UMA tela (MatchStage) e dois fornecedores:
//   • offline: useLocalMatch, um "servidor de bolso" com o Match na memória;
//   • online:  o useRemoteMatch, adaptado em OnlineScreen.
// Os dois entregam visão, rodada e fase como o servidor entrega pelo fio; a tela
// não sabe de que lado está.

import type { MatchAction } from '../../core/actions.js';
import type { MatchMode } from '../../core/record.js';
import type { MatchPhase, RoundResult } from '../../core/types.js';
import type { MatchView } from '../../core/view.js';
import type { ReadyMsg } from '../../../server/protocol.js';

/** Fase vista pela tela + o prazo da preparação em relógio LOCAL (Date.now). */
export interface FeedPhase {
  phase: MatchPhase;
  round: number;
  /** fim da preparação (ms, Date.now); null fora da prep */
  endsAt: number | null;
  /** fase 'battle' online: até quando o servidor segura o replay (ms, Date.now)
   *  — a batalha que não couber acelera. null = sem limite (offline). */
  replayEndsAt?: number | null;
}

export interface MatchFeed {
  /** separa as estatísticas do perfil (bots e online nunca se somam) */
  mode: MatchMode;
  /** assento do jogador local (null enquanto o servidor não disse) */
  meId: number | null;
  view: MatchView | null;
  phase: FeedPhase | null;
  /** última rodada resolvida; `roundNonce` muda a cada uma (dispara o playback) */
  round: RoundResult | null;
  roundNonce: number;
  /** recusa ou aviso do core (toast); `noticeNonce` muda a cada um */
  notice: string | null;
  noticeNonce: number;
  /** ready-up online (o "1/2"); null no offline */
  readyUp: ReadyMsg | null;
  /** Manda uma ação de jogo. false = o core recusou NA HORA (offline); o online é
   *  otimista (true) e a recusa chega depois, como `notice`. Serve para o som:
   *  offline só toca se a ação valeu, como sempre foi. */
  send(action: MatchAction): boolean;
  /** "Batalhar": pula o resto da preparação */
  ready(): void;
  /** Só offline: sai do resumo da rodada (o online avança pelo servidor). */
  advance?(): void;
}
