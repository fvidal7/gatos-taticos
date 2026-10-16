// ── Partida offline: um "servidor de bolso". ────────────────────────────────
// A instância de Match (core) vive num ref e é MUTÁVEL; a tela re-renderiza por
// contador de versão após cada mudança. O hook entrega o MESMO contrato que o
// online (MatchFeed): visão, rodada e fase, como o servidor manda pelo fio. Toda
// ação passa por applyAction — o mesmo caminho do servidor —, e a recusa do core
// vira aviso (toast); a UI nunca reimplementa regra.
//
// Diferenças em relação ao servidor, todas de ritmo e nenhuma de regra:
//   • o resumo da rodada espera o toque em "Continuar" (`advance`), em vez de um
//     relógio;
//   • eliminado o jogador, o resto da partida (só bots) resolve de uma vez no
//     `advance`, para fechar o pódio sem playback.

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { applyAction, type MatchAction } from '../../core/actions.js';
import { profileFor, variedBot, type BotProfile } from '../../core/bot.js';
import { loadConfig } from '../../core/data.js';
import { createMatch, type Match } from '../../core/match.js';
import type { RoundResult } from '../../core/types.js';
import { viewFor } from '../../core/view.js';
import type { FeedPhase, MatchFeed } from './feed.js';

export const HUMAN = 0;

/**
 * Um nome por PERFIL, não por assento: o adversário na tela é a estratégia que
 * ele joga, então dá para saber contra quem se está jogando. Como profileFor é
 * a mesma fonte que variedBot usa para escolher o bot, nome e comportamento não
 * têm como divergir.
 */
const NOME_POR_PERFIL: Record<BotProfile, string> = {
  guloso: 'Golps',
  economista: 'Jogador4i20',
  rolador: 'Balonelson',
  colecionador: 'Coito',
  flex: 'toasted',
  streaker: 'MoReNoOsO',
  capstone: 'Miaustro',
};

/** Os 3 bots recebem perfis distintos, então os nomes nunca colidem. */
const nomesDaPartida = (seed: number): string[] => [
  'Você',
  ...[1, 2, 3].map((id) => NOME_POR_PERFIL[profileFor(seed, id)]),
];

const prepMs = () => loadConfig().prep.seconds * 1000;

export function useLocalMatch(seed: number): MatchFeed {
  const ref = useRef<{ seed: number; match: Match } | null>(null);
  if (ref.current === null || ref.current.seed !== seed) {
    ref.current = {
      seed,
      match: createMatch(seed, { nomes: nomesDaPartida(seed), isBot: [false, true, true, true] }),
    };
  }
  const match = ref.current.match;
  const [version, bump] = useReducer((v: number) => v + 1, 0);

  if (import.meta.env.DEV) {
    // acesso de depuração no console (nunca usar em código de produção/UI)
    const w = window as unknown as Record<string, unknown>;
    w.__match = match;
    w.__refresh = bump;
  }

  const [phase, setPhase] = useState<FeedPhase>(() => ({ phase: 'prep', round: 1, endsAt: Date.now() + prepMs() }));
  const [round, setRound] = useState<RoundResult | null>(null);
  const [roundNonce, setRoundNonce] = useState(0);
  const [notice, setNotice] = useState<{ text: string | null; nonce: number }>({ text: null, nonce: 0 });

  const say = useCallback((text: string) => setNotice((n) => ({ text, nonce: n.nonce + 1 })), []);

  const send = useCallback(
    (action: MatchAction): boolean => {
      try {
        const aviso = applyAction(match, HUMAN, action);
        if (aviso) say(aviso);
        return true;
      } catch (err) {
        say((err as Error).message);
        return false;
      } finally {
        bump();
      }
    },
    [match, say],
  );

  const ready = useCallback(() => {
    if (match.state.phase !== 'prep') return; // dois toques em Batalhar, ou o timer junto
    const r = match.resolveRound(variedBot); // a loja da rodada segue comprável no playback
    setRound(r);
    setRoundNonce((n) => n + 1);
    setPhase({ phase: 'battle', round: r.round, endsAt: null });
    bump();
  }, [match]);

  const advance = useCallback(() => {
    const st = match.state;
    if (st.phase === 'battle' && !match.player(HUMAN).alive) {
      // eliminado: o resto (só bots) resolve de uma vez, sem playback
      let guard = 0;
      while (match.state.phase === 'battle' && guard++ < 50) {
        match.beginPrep();
        match.resolveRound(variedBot);
      }
    }
    if (match.state.phase === 'over') {
      setPhase({ phase: 'over', round: match.state.round, endsAt: null });
    } else if (match.state.phase === 'battle') {
      // battle → prep: é aqui que a renda entra e a loja troca
      match.beginPrep();
      setPhase({ phase: 'prep', round: match.state.round, endsAt: Date.now() + prepMs() });
    }
    bump();
  }, [match]);

  // Timer da preparação: zerou → batalha automática.
  useEffect(() => {
    if (phase.phase !== 'prep' || phase.endsAt === null) return;
    const t = setTimeout(ready, Math.max(0, phase.endsAt - Date.now()));
    return () => clearTimeout(t);
  }, [phase, ready]);

  // A visão é recalculada a cada versão: ela compartilha referências com o
  // estado (não clona), então é a versão que diz quando algo mudou.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const view = useMemo(() => viewFor(match, HUMAN), [match, version]);

  return {
    mode: 'bots',
    meId: HUMAN,
    view,
    phase,
    round,
    roundNonce,
    notice: notice.text,
    noticeNonce: notice.nonce,
    readyUp: null,
    send,
    ready,
    advance,
  };
}
