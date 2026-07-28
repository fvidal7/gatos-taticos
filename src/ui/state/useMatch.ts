// ── Estado da partida na UI. ────────────────────────────────────────────────
// A instância de Match (core) vive num ref e é MUTÁVEL; a UI re-renderiza por
// contador de versão após cada ação. Toda ação passa por act(), que traduz
// erros de validação do core em toast — a UI nunca reimplementa regra.

import { useCallback, useReducer, useRef, useState } from 'react';
import { profileFor, type BotProfile } from '../../core/bot.js';
import { createMatch, type Match } from '../../core/match.js';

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

export interface MatchController {
  match: Match;
  /** muda a cada ação — inclua nas deps de useMemo que derivam do estado */
  version: number;
  /** executa uma ação do core; erro de validação vira toast e retorna false */
  act(fn: () => void): boolean;
  toast: string | null;
  dismissToast(): void;
}

export function useMatch(seed: number): MatchController {
  const ref = useRef<{ seed: number; match: Match } | null>(null);
  if (ref.current === null || ref.current.seed !== seed) {
    ref.current = {
      seed,
      match: createMatch(seed, {
        nomes: nomesDaPartida(seed),
        isBot: [false, true, true, true],
      }),
    };
  }

  const [version, bump] = useReducer((v: number) => v + 1, 0);

  if (import.meta.env.DEV) {
    // acesso de depuração no console (nunca usar em código de produção/UI)
    const w = window as unknown as Record<string, unknown>;
    w.__match = ref.current.match;
    w.__refresh = bump;
  }
  const [toast, setToast] = useState<string | null>(null);

  const act = useCallback((fn: () => void): boolean => {
    try {
      fn();
      bump();
      return true;
    } catch (err) {
      setToast((err as Error).message);
      bump(); // mesmo em erro: o estado pode ter sido parcialmente consultado
      return false;
    }
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  return { match: ref.current.match, version, act, toast, dismissToast };
}
