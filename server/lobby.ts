// ── Regras de assento do lobby (leaf puro). ─────────────────────────────────
// Extraído do room.ts pelo mesmo motivo que o computePairings saiu do Match: são
// REGRAS, e regra no adaptador de transporte não tem teste. Aqui não entra nem
// Colyseus nem estado — só arrays de booleanos indexados por assento.

/**
 * Quem pode iniciar a partida: o MENOR assento com cliente conectado.
 *
 * Era fixo no assento 0, o que criava uma sala sem saída — se o host saísse
 * depois da partida, ninguém mais conseguia começar a próxima, e o código da
 * sala virava lixo com gente dentro. "Menor assento conectado" transfere o
 * papel sozinho, sem eleição nem mensagem nova.
 *
 * Devolve null quando não há ninguém conectado (sala só de bots, prestes a ser
 * descartada pelo Colyseus).
 */
export function hostSeat(connected: readonly boolean[]): number | null {
  const i = connected.findIndex((c) => c);
  return i === -1 ? null : i;
}

/**
 * A próxima partida pode começar sozinha: todo mundo que está na sala já pediu
 * revanche (ou entrou durante a janela e veio para jogar).
 *
 * Só vale para REVANCHE, nunca para a primeira partida: no primeiro lobby o
 * host está sozinho e conectado, e "todos os conectados prontos" seria
 * verdadeiro no instante em que ele cria a sala — a partida começaria com 3
 * bots antes de ele mandar o código para alguém.
 */
export function allReadyForNext(
  connected: readonly boolean[],
  readyForNext: readonly boolean[],
): boolean {
  const conectados = connected.filter(Boolean).length;
  if (conectados === 0) return false;
  return connected.every((c, i) => !c || readyForNext[i]);
}
