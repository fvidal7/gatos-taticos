// ── Regras de assento do lobby (leaf puro). ─────────────────────────────────
// Extraído do room.ts pelo mesmo motivo que o computePairings saiu do Match: são
// REGRAS, e regra no adaptador de transporte não tem teste. Aqui não entra nem
// Colyseus nem estado — só arrays de booleanos indexados por assento.

import { MAX_NAME, PROTOCOL_VERSION, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from './protocol.js';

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

/** Teto do accountId recebido: é opaco, mas não pode ser um megabyte. */
const MAX_ACCOUNT_ID = 64;

/**
 * Identidade de quem entra, a partir das opções do join — que vêm do cliente e
 * por isso não são confiáveis. Apelido aparado e cortado em MAX_NAME (é
 * retransmitido a todos da sala) e sem caracteres de controle; accountId só se
 * for texto de tamanho razoável, senão um id descartável da sessão.
 */
export function sanitizeJoin(
  options: unknown,
  sessionId: string,
  seatId: number,
): { accountId: string; displayName: string } {
  const o = (typeof options === 'object' && options !== null ? options : {}) as Record<string, unknown>;
  const rawId = typeof o.accountId === 'string' ? o.accountId.trim() : '';
  const accountId = rawId !== '' && rawId.length <= MAX_ACCOUNT_ID ? rawId : `guest-${sessionId}`;
  const rawName = typeof o.displayName === 'string' ? o.displayName : '';
  // corta por caractere (code point), não por unidade UTF-16: cortar no meio de
  // um emoji deixaria meio par substituto no nome
  const clean = rawName.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  const name = Array.from(clean).slice(0, MAX_NAME).join('').trim();
  return { accountId, displayName: name || `Jogador ${seatId + 1}` };
}

/**
 * Confere a versão do cliente contra a do servidor. Devolve a mensagem para o
 * jogador quando não batem (null = pode entrar). Os dois lados podem estar
 * atrás — um PWA preso no cache, ou um servidor que não foi publicado junto —,
 * então a mensagem não acusa nenhum dos dois.
 */
export function versionMismatch(options: unknown, serverData: string): string | null {
  const o = (typeof options === 'object' && options !== null ? options : {}) as Record<string, unknown>;
  if (o.protocol === PROTOCOL_VERSION && o.data === serverData) return null;
  return (
    'Seu jogo e o servidor estão em versões diferentes. ' +
    'Recarregue a página; se continuar, o servidor ainda não foi atualizado.'
  );
}

/**
 * Sorteia um código de sala que ainda não está em uso. `pick(n)` devolve um
 * inteiro em [0, n) — o adaptador passa o `randomInt` do node:crypto; os testes,
 * um sorteio fixo. Com 24⁴ ≈ 330 mil códigos, colisão é rara, mas a lista de
 * usados é conferida mesmo assim (e o laço tem teto, para nunca travar).
 */
export function roomCode(pick: (n: number) => number, used: ReadonlySet<string>): string {
  for (let tentativa = 0; tentativa < 1000; tentativa++) {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[pick(ROOM_CODE_ALPHABET.length)];
    if (!used.has(code)) return code;
  }
  throw new Error('Sem código de sala livre');
}
