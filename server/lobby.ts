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
