// ── Sessão online pendente: dá para voltar à partida depois de recarregar. ──
// O servidor segura o assento por 30 s quando a conexão cai sem querer
// (RECONNECT_SECONDS em server/room.ts). Dentro da mesma aba isso basta: o
// useRemoteMatch reconecta sozinho. Mas no celular o navegador às vezes DESCARTA
// a aba que ficou em segundo plano e a recarrega na volta — o app nasce na Home,
// sem saber da partida. Por isso o token de reconexão fica no sessionStorage
// (sobrevive ao recarregar, morre com a aba), junto com a hora em que a página
// saiu de cena: dentro da janela, a Home oferece "Voltar à partida".

const KEY = 'gatos:sessaoOnline';
/** Um pouco menos que os 30 s do servidor: oferecer e já ter expirado frustra. */
const JANELA_MS = 27_000;

interface Sessao {
  token: string;
  code: string;
  /** última vez que a página estava viva com a conexão (ms, Date.now) */
  at: number;
}

function ler(): Sessao | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<Sessao>;
    if (typeof s.token !== 'string' || typeof s.code !== 'string' || typeof s.at !== 'number') return null;
    return s as Sessao;
  } catch {
    return null;
  }
}

function gravar(s: Sessao): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // sem storage: a reconexão automática da própria aba continua valendo
  }
}

/** Guarda (ou renova) o token da conexão atual. */
export function saveSession(token: string, code: string): void {
  gravar({ token, code, at: Date.now() });
}

/** Marca "a página estava viva agora" — chamado quando ela some de cena. */
export function touchSession(): void {
  const s = ler();
  if (s) gravar({ ...s, at: Date.now() });
}

/** Saída de propósito (ou partida encerrada): nada a retomar. */
export function clearSession(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nada a limpar
  }
}

/** Sessão que ainda dá tempo de retomar, ou null. `expiresAt` (ms, Date.now) é
 *  quando a janela acaba — a Home tira a oferta da tela nessa hora. */
export function pendingSession(): { token: string; code: string; expiresAt: number } | null {
  const s = ler();
  if (!s) return null;
  if (Date.now() - s.at > JANELA_MS) {
    clearSession();
    return null;
  }
  return { token: s.token, code: s.code, expiresAt: s.at + JANELA_MS };
}
