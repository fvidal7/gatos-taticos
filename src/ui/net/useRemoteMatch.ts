// ── Cliente de rede (Fase 4c). ──────────────────────────────────────────────
// O análogo do servidor de bolso do offline (useLocalMatch), mas do outro lado
// do fio: conecta ao servidor Colyseus, guarda a última VISÃO (privada) e os
// resultados de rodada, e expõe send/ready/start. A UI nunca muta estado —
// manda ações, o estado chega do servidor autoritativo. A OnlineScreen adapta
// isto ao MatchFeed da tela de partida (a mesma do offline).

import { useCallback, useEffect, useRef, useState } from 'react';
import { Client, type Room } from 'colyseus.js';
import { serverUrl } from './config.js';
import { getIdentity } from '../identity.js';
import { dataFingerprint, loadConfig } from '../../core/data.js';
import type { FeedPhase } from '../state/feed.js';
import {
  C2S,
  PROTOCOL_VERSION,
  S2C,
  type JoinOptions,
  type LobbyState,
  type MatchAction,
  type MatchView,
  type PhaseMsg,
  type ReadyMsg,
  type RejectMsg,
  type RoundResult,
  type SeatMsg,
} from '../../../server/protocol.js';

/** Como entrar: criar sala nova (host) ou entrar por código. */
export type ConnectIntent = { mode: 'create' } | { mode: 'join'; code: string };
export type NetStatus = 'connecting' | 'connected' | 'error';

export interface RemoteMatch {
  status: NetStatus;
  error: string | null;
  seatId: number | null;
  lobby: LobbyState | null;
  view: MatchView | null;
  /** fase do servidor, com o prazo da preparação já no relógio local */
  phase: FeedPhase | null;
  /** última rodada resolvida; `roundNonce` muda a cada uma (dispara o playback) */
  round: RoundResult | null;
  roundNonce: number;
  /** última ação recusada pelo servidor; `rejectNonce` muda a cada uma (toast) */
  reject: string | null;
  rejectNonce: number;
  /** ready-up da prep atual (o "1/2 prontos"); null antes da 1ª preparação */
  readyUp: ReadyMsg | null;
  send(action: MatchAction): void;
  ready(): void;
  start(): void;
  /** "Quero jogar de novo": devolve a sala ao lobby, mantendo o código. */
  rematch(): void;
  leave(): void;
}

export function useRemoteMatch(intent: ConnectIntent): RemoteMatch {
  const roomRef = useRef<Room | null>(null);
  // Última partida vista nesta sala; muda ⇒ estado da anterior é lixo (ver o
  // handler de lobby). Começa em 0 porque a sala nasce sem partida nenhuma.
  const nonceRef = useRef(0);
  const [status, setStatus] = useState<NetStatus>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [seatId, setSeatId] = useState<number | null>(null);
  const [lobby, setLobby] = useState<LobbyState | null>(null);
  const [view, setView] = useState<MatchView | null>(null);
  const [phase, setPhase] = useState<FeedPhase | null>(null);
  const [round, setRound] = useState<RoundResult | null>(null);
  const [roundNonce, setRoundNonce] = useState(0);
  const [reject, setReject] = useState<string | null>(null);
  const [rejectNonce, setRejectNonce] = useState(0);
  const [readyUp, setReadyUp] = useState<ReadyMsg | null>(null);

  useEffect(() => {
    let cancelled = false;
    const client = new Client(serverUrl());
    const id = getIdentity();
    const opts: JoinOptions = {
      accountId: id.accountId,
      displayName: id.displayName,
      protocol: PROTOCOL_VERSION,
      data: dataFingerprint(),
    };
    const joining = intent.mode === 'create' ? client.create('arena', opts) : client.joinById(intent.code, opts);

    joining
      .then((room) => {
        if (cancelled) {
          room.leave();
          return;
        }
        roomRef.current = room;
        setStatus('connected');
        room.onMessage(S2C.seat, (m: SeatMsg) => setSeatId(m.seatId));
        room.onMessage(S2C.lobby, (m: LobbyState) => {
          // espelho de depuração (como __round): é por aqui que se vê o código
          // da sala, o matchNonce e quem já pediu revanche
          if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__lobby = m;
          // Partida nova na MESMA sala: o que sobrou da anterior não vale mais.
          // Este hook vive na casca e não remonta junto com a tela de partida —
          // sem zerar aqui, a tela nova nasce lendo o `phase: 'over'` e o último
          // `round` da partida passada. Custou uma verificação inteira: a tela
          // registrava a partida ANTERIOR no histórico no instante em que
          // montava, gastava o registro (que é uma vez só) e a partida nova não
          // entrava; o replay da última batalha antiga também rearmava sozinho.
          if (m.matchNonce !== nonceRef.current) {
            nonceRef.current = m.matchNonce;
            setView(null);
            setPhase(null);
            setRound(null);
            setRoundNonce(0);
            setReadyUp(null);
          }
          setLobby(m);
        });
        room.onMessage(S2C.view, (m: MatchView) => {
          if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__view = m;
          setView(m);
        });
        room.onMessage(S2C.phase, (m: PhaseMsg) =>
          setPhase({
            phase: m.phase,
            round: m.round,
            // o servidor é a autoridade do prazo; aqui é só a contagem na tela
            endsAt: m.phase === 'prep' ? Date.now() + loadConfig().prep.seconds * 1000 : null,
          }),
        );
        room.onMessage(S2C.round, (m: RoundResult) => {
          if (import.meta.env.DEV) {
            // espelho de depuração do que chegou pelo fio (como window.__match
            // no offline) — a rodada é o único payload que a UI não consegue
            // reconstruir sozinha
            (window as unknown as Record<string, unknown>).__round = m;
          }
          setRound(m);
          setRoundNonce((n) => n + 1);
        });
        room.onMessage(S2C.ready, (m: ReadyMsg) => setReadyUp(m));
        room.onMessage(S2C.reject, (m: RejectMsg) => {
          setReject(m.message);
          setRejectNonce((n) => n + 1);
        });
        room.onError((code, message) => setError(message ?? `erro ${code}`));
      })
      .catch((e) => {
        if (!cancelled) {
          setStatus('error');
          setError((e as Error).message);
        }
      });

    return () => {
      cancelled = true;
      roomRef.current?.leave();
      roomRef.current = null;
    };
    // Conecta uma vez: o intent é estável durante a vida do componente.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = useCallback((action: MatchAction) => {
    roomRef.current?.send(C2S.action, { action });
  }, []);
  const ready = useCallback(() => {
    roomRef.current?.send(C2S.ready);
  }, []);
  const start = useCallback(() => {
    roomRef.current?.send(C2S.start);
  }, []);
  const rematch = useCallback(() => {
    roomRef.current?.send(C2S.rematch);
  }, []);
  const leave = useCallback(() => {
    roomRef.current?.leave();
    roomRef.current = null;
  }, []);

  return { status, error, seatId, lobby, view, phase, round, roundNonce, reject, rejectNonce, readyUp, send, ready, start, rematch, leave };
}
