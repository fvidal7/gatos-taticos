// ── Perfil local: onde as partidas terminadas ficam guardadas. ──────────────
// Adaptador burro sobre o localStorage. Toda a lógica de agregação é pura e
// mora em core/record.ts — este arquivo só sabe ler, escrever e sobreviver a
// dados estranhos. É o ÚNICO pedaço descartável do perfil: quando o servidor
// virar a fonte de verdade (Fase 5), troca-se a origem das linhas e o resto
// (tipo, agregação, telas) fica de pé.
//
// Chaveado pelo accountId do convidado (identity.ts), que é o MESMO id que a
// conta real vai herdar — por isso as linhas guardam o accountId: no primeiro
// login elas sobem como sendo daquela conta, sem reconciliar identidade.

import {
  accrue,
  emptyStats,
  matchIdFor,
  type CompUnit,
  type MatchMode,
  type MatchResult,
  type ProfileStats,
} from '../core/record.js';
import { getAccountId } from './identity.js';

const KEY = 'gatos:profile';
/** Formato do envelope. Mudou o formato? Sobe a versão: o que estiver gravado
 *  em versão desconhecida é DESCARTADO, não adivinhado. Sem isso, um parse de
 *  linha antiga derruba a Home — que é a primeira tela do app. */
const VERSION = 2; // v2: comp passou de string[] para {unitId, stars}[]
/** Histórico retido para exibição. O AGREGADO não passa por aqui (é acumulado
 *  em `totals` a cada partida), então cortar o histórico não apaga o total de
 *  partidas nem a melhor sequência. */
const MAX_RESULTS = 50;

interface Profile {
  v: number;
  accountId: string;
  /** Ordem cronológica, mais antiga primeiro (a sequência depende disso). */
  results: MatchResult[];
  totals: Record<MatchMode, ProfileStats>;
}

/** Dados que a tela conhece no fim da partida; o resto (id, conta, relógio)
 *  é preenchido aqui. */
export interface MatchRecordInput {
  mode: MatchMode;
  seed: number;
  placement: number;
  rounds: number;
  modifier: string;
  comp: CompUnit[];
}

function emptyProfile(accountId: string): Profile {
  return {
    v: VERSION,
    accountId,
    results: [],
    totals: { bots: emptyStats(), online: emptyStats() },
  };
}

function isStats(x: unknown): x is ProfileStats {
  const s = x as ProfileStats;
  return (
    !!s &&
    typeof s.matches === 'number' &&
    Array.isArray(s.byPlacement) &&
    typeof s.currentStreak === 'number' &&
    typeof s.bestStreak === 'number'
  );
}

/**
 * Lê o perfil do dono atual. Devolve um perfil vazio (nunca lança) quando não
 * há nada, quando o storage está bloqueado, quando o formato é de outra versão
 * ou quando o que está gravado é de OUTRO accountId — linha órfã não vira
 * estatística de quem está jogando agora.
 */
export function readProfile(): Profile {
  const accountId = getAccountId();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyProfile(accountId);
    const p = JSON.parse(raw) as Profile;
    if (p?.v !== VERSION || p.accountId !== accountId) return emptyProfile(accountId);
    if (!Array.isArray(p.results) || !isStats(p.totals?.bots) || !isStats(p.totals?.online)) {
      return emptyProfile(accountId);
    }
    return p;
  } catch {
    // storage bloqueado (modo privado) ou JSON corrompido — segue sem perfil
    return emptyProfile(accountId);
  }
}

function writeProfile(p: Profile): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // sem persistência (modo privado, cota estourada): o perfil vale só a sessão
  }
}

/**
 * Grava uma partida terminada e devolve o agregado JÁ COM ela — é o que o pódio
 * usa para dizer "sua 3ª vitória".
 *
 * Idempotente pelo matchId: o app roda em StrictMode (efeitos disparam duas
 * vezes em dev) e a tela online pode reabrir a mesma visão. Regravar a mesma
 * partida devolve o agregado inalterado em vez de contá-la duas vezes.
 *
 * Lê do storage na hora de gravar em vez de manter estado em memória: com duas
 * abas abertas, a última a escrever não apaga o que a outra registrou.
 */
export function recordMatch(input: MatchRecordInput): ProfileStats {
  const p = readProfile();
  const matchId = matchIdFor(input.mode, input.seed);
  const totals = p.totals[input.mode] ?? emptyStats();
  if (p.results.some((r) => r.matchId === matchId)) return totals; // já registrada

  const result: MatchResult = {
    matchId,
    accountId: p.accountId,
    mode: input.mode,
    placement: input.placement,
    rounds: input.rounds,
    modifier: input.modifier,
    comp: input.comp,
    at: Date.now(),
  };
  const updated = accrue(totals, result);
  writeProfile({
    ...p,
    results: [...p.results, result].slice(-MAX_RESULTS),
    totals: { ...p.totals, [input.mode]: updated },
  });
  return updated;
}

/** Agregado de um modo (bots e online contam separado — colocação média contra
 *  bot e contra humano não são a mesma grandeza). */
export function statsFor(mode: MatchMode): ProfileStats {
  return readProfile().totals[mode] ?? emptyStats();
}

/** Partidas retidas de um modo, da mais RECENTE para a mais antiga. O padrão é
 *  a janela inteira (MAX_RESULTS): quem chama decide se quer menos. */
export function recentResults(mode: MatchMode, limit = MAX_RESULTS): MatchResult[] {
  return readProfile()
    .results.filter((r) => r.mode === mode)
    .slice(-limit)
    .reverse();
}

/** Apaga o perfil (só o perfil — a identidade continua). */
export function clearProfile(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // storage bloqueado: não havia o que apagar
  }
}
