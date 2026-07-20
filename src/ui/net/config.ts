// ── Endereço do servidor de jogo (Fase 4c). ─────────────────────────────────
// Em produção vem de VITE_SERVER_URL (a URL do Colyseus na Railway/Fly, §10.6);
// em dev, o padrão é o mesmo host na porta 2567 (`npm run server`), o que já
// funciona no celular via rede local (`npm run dev:lan`).

export function serverUrl(): string {
  const env = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (env && env.trim() !== '') return env.trim();
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.hostname}:2567`;
}
