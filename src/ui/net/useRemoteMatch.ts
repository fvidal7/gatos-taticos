// ── Cliente de rede (Fase 4c). ──────────────────────────────────────────────
// O análogo do servidor de bolso do offline (useLocalMatch), mas do outro lado
// do fio: conecta ao servidor Colyseus, guarda a última VISÃO (privada) e os
// resultados de rodada, e expõe send/ready/start. A UI nunca muta estado —
// manda ações, o estado chega do servidor autoritativo. A OnlineScreen adapta
// isto ao MatchFeed da tela de partida (a mesma do offline).
//
// Conexão que cai sem querer RECONECTA sozinha: o servidor guarda o assento por
// 30 s (no lobby e na partida), e no celular basta trocar de app — para mandar o
// código da sala no WhatsApp, por exemplo — para o socket morrer. O token de
// reconexão também vai para o sessionStorage (net/session.ts), para a Home
// oferecer a volta se o navegador recarregar a aba nesse meio-tempo.

import { useCallback, useEffect, useRef, useState } from 'react';
import { Client, type Room } from 'colyseus.js';
import { serverUrl } from './config.js';
import { clearSession, saveSession, touchSession } from './session.js';
import { getIdentity } from '../identity.js';
import { dataFingerprint } from '../../core/data.js';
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

/** Como entrar: criar sala nova (host), entrar por código ou voltar a uma
 *  partida depois de recarregar a página (token guardado na sessão). */
export type ConnectIntent =
  | { mode: 'create' }
  | { mode: 'join'; code: string }
  | { mode: 'reconnect'; token: string };
export type NetStatus = 'connecting' | 'connected' | 'reconnecting' | 'error';

/** Quanto tempo insistir na reconexão — a janela do servidor é de 30 s. */
const RECONNECT_WINDOW_MS = 28_000;
const RECONNECT_RETRY_MS = 2_000;
/** Fechamentos que NÃO são queda: saída de propósito (4000), fim normal
 *  (1000) e erro de protocolo (4002 — reconectar repetiria o erro). */
const NAO_RECONECTA = new Set([1000, 4000, 4002]);

export interface RemoteMatch {
  status: NetStatus;
  error: string | null;
  /** código do erro de entrada (ex.: ERR_VERSION → oferecer "Recarregar") */
  errorCode: number | null;
  seatId: number | null;
  lobby: LobbyState | null;
  view: MatchView | null;
  /** fase do servidor, com os prazos já no relógio local */
  phase: FeedPhase | null;
  /** última rodada resolvida; `roundNonce` muda a cada uma (dispara o playback) */
  round: RoundResult | null;
  roundNonce: number;
  /** última recusa/aviso do servidor; `rejectNonce` muda a cada um (toast) */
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
  // handler de lobby). null = ainda não vi lobby nenhum (a aba acabou de abrir).
  const nonceRef = useRef<number | null>(null);
  // Número da última rodada tocada: quem reconecta no meio de uma batalha
  // recebe a rodada de novo, e ela só pode tocar se for nova.
  const lastRoundRef = useRef(0);
  const [status, setStatus] = useState<NetStatus>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<number | null>(null);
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
    let retry: ReturnType<typeof setTimeout> | null = null;
    const client = new Client(serverUrl());
    const toast = (message: string) => {
      setReject(message);
      setRejectNonce((n) => n + 1);
    };

    // Liga os handlers numa sala — a da entrada e cada uma que a reconexão
    // devolver (o colyseus.js entrega um objeto Room NOVO a cada reconexão).
    const wire = (room: Room) => {
      roomRef.current = room;
      // espelho de depuração: derrubar `__room.connection.close()` simula a
      // queda de rede e exercita a reconexão
      if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__room = room;
      saveSession(room.reconnectionToken, room.roomId);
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
        // O 1º lobby só registra o número: quem volta a uma partida em andamento
        // (aba recarregada) recebe visão, fase e rodada ANTES do lobby, e zerar
        // aqui apagava justo o que tinha acabado de chegar — a tela ficava em
        // "Entrando na partida…" para sempre.
        if (nonceRef.current !== null && m.matchNonce !== nonceRef.current) {
          lastRoundRef.current = 0;
          setView(null);
          setPhase(null);
          setRound(null);
          setRoundNonce(0);
          setReadyUp(null);
        }
        nonceRef.current = m.matchNonce;
        setLobby(m);
      });
      room.onMessage(S2C.view, (m: MatchView) => {
        if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__view = m;
        setView(m);
      });
      room.onMessage(S2C.phase, (m: PhaseMsg) => {
        // O servidor manda quanto FALTA (relativo — os relógios não batem);
        // aqui vira prazo no relógio local. Prep: a contagem na tela. Battle:
        // até quando o replay pode tocar (a batalha longa acelera para caber).
        const ate = m.msLeft === null || m.msLeft === undefined ? null : Date.now() + m.msLeft;
        setPhase({
          phase: m.phase,
          round: m.round,
          endsAt: m.phase === 'prep' ? ate : null,
          replayEndsAt: m.phase === 'battle' ? ate : null,
        });
      });
      room.onMessage(S2C.round, (m: RoundResult) => {
        if (import.meta.env.DEV) {
          // espelho de depuração do que chegou pelo fio (como window.__match
          // no offline) — a rodada é o único payload que a UI não consegue
          // reconstruir sozinha
          (window as unknown as Record<string, unknown>).__round = m;
        }
        if (m.round === lastRoundRef.current) return; // reenvio de quem reconectou
        lastRoundRef.current = m.round;
        setRound(m);
        setRoundNonce((n) => n + 1);
      });
      room.onMessage(S2C.ready, (m: ReadyMsg) => setReadyUp(m));
      room.onMessage(S2C.reject, (m: RejectMsg) => toast(m.message));
      // erro reportado pelo servidor sem derrubar a conexão: vira aviso
      room.onError((code, message) => toast(message ?? `erro ${code}`));
      room.onLeave((code) => {
        if (cancelled || roomRef.current !== room) return; // saída nossa / sala trocada
        roomRef.current = null;
        if (NAO_RECONECTA.has(code)) {
          clearSession();
          setStatus('error');
          setError('A sala fechou a conexão.');
          return;
        }
        reconnect(room.reconnectionToken, Date.now());
      });
    };

    // Queda: tenta voltar ao MESMO assento enquanto o servidor o segura.
    const reconnect = (token: string, desde: number) => {
      setStatus('reconnecting');
      const tentar = () => {
        if (cancelled) return;
        client
          .reconnect(token)
          .then((room) => {
            if (cancelled) room.leave();
            else wire(room);
          })
          .catch(() => {
            if (cancelled) return;
            if (Date.now() - desde > RECONNECT_WINDOW_MS) {
              clearSession();
              setStatus('error');
              setError('A conexão caiu e não voltou a tempo.');
              return;
            }
            retry = setTimeout(tentar, RECONNECT_RETRY_MS);
          });
      };
      tentar();
    };

    const id = getIdentity();
    const opts: JoinOptions = {
      accountId: id.accountId,
      displayName: id.displayName,
      protocol: PROTOCOL_VERSION,
      data: dataFingerprint(),
    };
    // Adiado um tique: no StrictMode (dev) o efeito monta, desmonta e monta de
    // novo — conectando direto, a 1ª montagem criava uma sala (ou, pior, gastava
    // o token de reconexão com uma saída consentida) antes de ser desfeita.
    const inicio = setTimeout(() => {
      const joining =
        intent.mode === 'create'
          ? client.create('arena', opts)
          : intent.mode === 'join'
            ? client.joinById(intent.code, opts)
            : client.reconnect(intent.token);
      joining
        .then((room) => {
          if (cancelled) room.leave();
          else wire(room);
        })
        .catch((e: { message?: string; code?: number }) => {
          if (cancelled) return;
          if (intent.mode === 'reconnect') clearSession();
          setStatus('error');
          setError(
            intent.mode === 'reconnect'
              ? 'A partida não estava mais esperando por você.'
              : // sem mensagem = a requisição nem chegou ao jogo (rede, servidor
                // fora do ar): dizer isso ajuda mais que "erro desconhecido"
                e.message || 'O servidor de jogo não respondeu. Tente de novo em instantes.',
          );
          setErrorCode(typeof e.code === 'number' ? e.code : null);
        });
    }, 0);

    // A página saindo de cena (aba em segundo plano, recarregar, fechar) é o
    // momento em que a sessão pode precisar ser retomada: marca a hora.
    const marcar = () => {
      if (document.visibilityState === 'hidden') touchSession();
    };
    document.addEventListener('visibilitychange', marcar);
    window.addEventListener('pagehide', touchSession);

    return () => {
      cancelled = true;
      clearTimeout(inicio);
      if (retry) clearTimeout(retry);
      document.removeEventListener('visibilitychange', marcar);
      window.removeEventListener('pagehide', touchSession);
      // saída de propósito (Sair, voltar à Home): nada a retomar depois
      clearSession();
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
    clearSession();
    const room = roomRef.current;
    roomRef.current = null;
    room?.leave();
  }, []);

  return {
    status,
    error,
    errorCode,
    seatId,
    lobby,
    view,
    phase,
    round,
    roundNonce,
    reject,
    rejectNonce,
    readyUp,
    send,
    ready,
    start,
    rematch,
    leave,
  };
}
