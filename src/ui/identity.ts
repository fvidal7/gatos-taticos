// ── Identidade de convidado (§10, Fase 4c). ─────────────────────────────────
// A costura que o servidor enxerga: um accountId OPACO e estável + um apelido.
// v1 = só localStorage (decisão §10.7) — sem PII, sem senha, passivo ~zero. Na
// Fase 5, o upgrade para conta real anexa email/OAuth a ESTE MESMO accountId, e
// amigos/cosméticos passam a pendurar nele. O netcode nunca vê "conta".
//
// Trade-off aceito (§10.7): limpar o navegador ou trocar de aparelho perde o id
// — curado na Fase 5 pelo login.

const ACCOUNT_KEY = 'gatos:accountId';
const NAME_KEY = 'gatos:displayName';

/** Limite do apelido, compartilhado por todos os campos que o editam (o painel
 *  online e a tela de histórico) — dois lugares com o mesmo 16 solto divergem.
 *  Mora no contrato de fio porque o servidor corta no mesmo número. */
export { MAX_NAME } from '../../server/protocol.js';

/** Como o jogador é chamado quando não escolheu apelido. O servidor usa um
 *  fallback DIFERENTE de propósito (`Jogador N`, por assento): num lobby de 4,
 *  quatro "Convidado" não distinguem ninguém, e o número do assento sim. */
export const NOME_PADRAO = 'Convidado';

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // modo privado / storage bloqueado
  }
}
function safeSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // sem persistência: a identidade dura só a sessão
  }
}

function randomId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return `guest_${c.randomUUID()}`;
  return `guest_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

/** accountId do convidado, criado no 1º acesso e persistido. */
export function getAccountId(): string {
  let id = safeGet(ACCOUNT_KEY);
  if (!id) {
    id = randomId();
    safeSet(ACCOUNT_KEY, id);
  }
  return id;
}

export function getDisplayName(): string {
  return safeGet(NAME_KEY) ?? '';
}

export function setDisplayName(name: string): void {
  safeSet(NAME_KEY, name.trim());
}

/** Identidade completa para o join (accountId + apelido). */
export function getIdentity(): { accountId: string; displayName: string } {
  return { accountId: getAccountId(), displayName: getDisplayName() };
}
