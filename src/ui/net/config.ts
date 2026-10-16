// ── Endereço do servidor de jogo (Fase 4c). ─────────────────────────────────
// Em produção vem de VITE_SERVER_URL (a URL do Colyseus na Railway/Fly, §10.6).
//
// Em DEV o padrão é o servidor LOCAL (`npm run server`), no mesmo host na porta
// 2567 — o que já funciona no celular via rede local (`npm run dev:lan`). O
// VITE_SERVER_URL é ignorado em dev de propósito: o `vercel env pull` grava um
// `.env.local` com a URL de produção, e o `.env.local` vence em dev — o cliente
// local falava com o servidor publicado sem ninguém perceber (custou uma
// verificação inteira, com o servidor no ar atrasado em relação ao código).
// Para testar contra outro servidor em dev, escolha explícita:
//   VITE_DEV_SERVER_URL=wss://… npm run dev

export function serverUrl(): string {
  const pick = import.meta.env.DEV ? import.meta.env.VITE_DEV_SERVER_URL : import.meta.env.VITE_SERVER_URL;
  const env = typeof pick === 'string' ? pick.trim() : '';
  if (env !== '') return env;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.hostname}:2567`;
}
