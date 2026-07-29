// ── Registro de partidas do jogador (perfil local). ─────────────────────────
// Uma LINHA por partida terminada, mais as agregações puras sobre ela. Este
// módulo não sabe onde as linhas moram: hoje é o localStorage do navegador
// (src/ui/profile.ts); na Fase 5 é o servidor, gravando a MESMA linha sob o
// MESMO accountId — o upgrade para conta real anexa email/OAuth ao id do
// convidado (§10.7), então as partidas de hoje já pertencem à conta de amanhã.
//
// Por que isto mora no core: é TypeScript puro, sem DOM, e precisa ser
// importável pela UI E pelo servidor. Mesma prateleira de view.ts e actions.ts
// — nenhum dos dois é simulação, os dois são contrato compartilhado.
//
// O que deliberadamente NÃO mora aqui: rating/MMR. Pontuação competitiva é
// autoritativa — nasce no servidor ou não nasce. Um número calculado no cliente
// é forjável e, pior, divergiria do número do servidor no dia do login ("seu
// rank mudou sozinho"). Aqui só entra estatística descritiva.

/** De onde veio a partida. As estatísticas se somam separadas: colocação média
 *  contra bot e contra humano não são a mesma grandeza, e misturá-las produz um
 *  número que não significa nada. */
export type MatchMode = 'bots' | 'online';

/** Jogadores por partida (GDD: partidas de 4). Define o range de `placement`. */
export const PLAYERS_PER_MATCH = 4;

/** Corte "positivo" da partida: 1º e 2º. É o análogo do top-4 de 8 do TFT —
 *  num campo de 4, metade sobe. É o que a sequência (streak) conta. */
export const TOP_CUT = 2;

/** Um gato do tabuleiro final. A ESTRELA vai junto: sem ela o histórico teria
 *  de desenhar tudo como 1★, o que num autobattler é dizer a coisa errada — a
 *  carry 3★ costuma ser a história inteira da partida. */
export interface CompUnit {
  unitId: string;
  stars: number;
}

/** Uma partida terminada, do ponto de vista de UM jogador. */
export interface MatchResult {
  /** Chave de deduplicação — ver matchIdFor(). Duas gravações da mesma partida
   *  (re-render, StrictMode, reconexão) colapsam numa linha só. */
  matchId: string;
  accountId: string;
  mode: MatchMode;
  /** 1..PLAYERS_PER_MATCH. */
  placement: number;
  /** Rodada em que a partida acabou PARA ESTE JOGADOR (eliminação ou vitória),
   *  não a duração total da partida — quem morre na 6 não jogou 11 rodadas. */
  rounds: number;
  /** id do modificador da partida (v0.16); 'padrao' quando não houve. */
  modifier: string;
  /** Tabuleiro com que ele entrou na última batalha. Capturado ANTES da batalha:
   *  a eliminação devolve as unidades ao pool e zera o board. */
  comp: CompUnit[];
  /** epoch ms. */
  at: number;
}

/** Agregado de um conjunto de partidas. Os campos são os mínimos que não dá
 *  para derivar dos outros; média, taxa de top e vitórias saem das funções
 *  abaixo. */
export interface ProfileStats {
  matches: number;
  /** Contagem por colocação: índice 0 = 1º lugar … índice 3 = 4º. */
  byPlacement: number[];
  /** Sequência ATUAL de partidas em top-2 (zera ao cair para 3º/4º). */
  currentStreak: number;
  /** Maior sequência de top-2 já alcançada. */
  bestStreak: number;
}

export function emptyStats(): ProfileStats {
  return {
    matches: 0,
    byPlacement: new Array<number>(PLAYERS_PER_MATCH).fill(0),
    currentStreak: 0,
    bestStreak: 0,
  };
}

export function isValidPlacement(placement: number): boolean {
  return Number.isInteger(placement) && placement >= 1 && placement <= PLAYERS_PER_MATCH;
}

/** A partida contou como "positiva" (entrou no corte). */
export function isTop(placement: number): boolean {
  return placement <= TOP_CUT;
}

/**
 * Soma UMA partida ao agregado. Puro — devolve um objeto novo.
 *
 * É incremental de propósito: o store guarda só as últimas N linhas para o
 * histórico, mas acumula o agregado por aqui a cada partida. Sem isso, "partidas
 * jogadas" travaria em N para sempre e a melhor sequência sumiria ao cair fora
 * da janela.
 *
 * Linha com colocação inválida é IGNORADA (não incrementa nada): dado corrompido
 * ou de outra versão não deve envenenar a média.
 */
export function accrue(stats: ProfileStats, r: MatchResult): ProfileStats {
  if (!isValidPlacement(r.placement)) return stats;
  const byPlacement = stats.byPlacement.slice();
  byPlacement[r.placement - 1]++;
  const currentStreak = isTop(r.placement) ? stats.currentStreak + 1 : 0;
  return {
    matches: stats.matches + 1,
    byPlacement,
    currentStreak,
    bestStreak: Math.max(stats.bestStreak, currentStreak),
  };
}

/**
 * Agrega uma lista de partidas EM ORDEM CRONOLÓGICA (mais antiga primeiro).
 * A ordem só importa para as sequências; contagens e média independem dela.
 */
export function summarize(results: readonly MatchResult[]): ProfileStats {
  return results.reduce(accrue, emptyStats());
}

/** Vitórias (1º lugar). */
export function wins(s: ProfileStats): number {
  return s.byPlacement[0] ?? 0;
}

/** Partidas dentro do corte (1º + 2º). */
export function topCount(s: ProfileStats): number {
  let n = 0;
  for (let i = 0; i < TOP_CUT; i++) n += s.byPlacement[i] ?? 0;
  return n;
}

/** Colocação média, ou null sem partidas (não existe média de nada). */
export function avgPlacement(s: ProfileStats): number | null {
  if (s.matches === 0) return null;
  let sum = 0;
  for (let i = 0; i < s.byPlacement.length; i++) sum += (i + 1) * (s.byPlacement[i] ?? 0);
  return sum / s.matches;
}

/** Fração de partidas no corte (0..1), ou null sem partidas. */
export function topRate(s: ProfileStats): number | null {
  return s.matches === 0 ? null : topCount(s) / s.matches;
}

/**
 * Chave estável da partida. A seed identifica a partida nos dois modos (offline
 * vem da Home, online vem do servidor na MatchView) e o prefixo de modo evita
 * que uma partida local e uma remota com a mesma seed colidam.
 */
export function matchIdFor(mode: MatchMode, seed: number): string {
  return `${mode}:${seed}`;
}

/** Filtra por modo, preservando a ordem cronológica. */
export function byMode(results: readonly MatchResult[], mode: MatchMode): MatchResult[] {
  return results.filter((r) => r.mode === mode);
}

/**
 * Em quantas PARTIDAS cada gato apareceu, da mais frequente para a menos.
 *
 * Conta partidas, não casas do tabuleiro: um gato 2★ e um 1★ da mesma unidade
 * podem coexistir no campo, e isso não o torna "mais jogado" naquela partida.
 *
 * Empate desempata por id para a ordem ser estável (mesma disciplina do resto do
 * core: nada que afete o que aparece na tela pode depender da ordem de um Map).
 *
 * Enxerga só as partidas que recebe — e o perfil local retém uma janela. É um
 * retrato recente, não um "desde sempre".
 */
export function unitFrequency(results: readonly MatchResult[]): { unitId: string; count: number }[] {
  const n = new Map<string, number>();
  for (const r of results) {
    for (const unitId of new Set(r.comp.map((c) => c.unitId))) {
      n.set(unitId, (n.get(unitId) ?? 0) + 1);
    }
  }
  return [...n]
    .map(([unitId, count]) => ({ unitId, count }))
    .sort((a, b) => b.count - a.count || a.unitId.localeCompare(b.unitId));
}
