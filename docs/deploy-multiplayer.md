# Deploy do multiplayer (Fase 4)

Duas peças, dois lugares:

- **PWA (cliente)** — segue na **Vercel**, como hoje (`npx vercel deploy --prod --yes`).
- **Servidor de jogo (Colyseus)** — vai para **Railway / Render / Fly**. A Vercel
  **não** mantém WebSocket persistente, então o servidor não pode morar lá (§10.6 do GDD).

O cliente acha o servidor pela env `VITE_SERVER_URL` (ver `.env.example`).

## 1. Servidor (Railway — caminho mais curto)

O servidor roda `npm start` (= `tsx server/index.ts`) e lê a porta de `PORT`
(a plataforma injeta). Não há passo de build: o `tsx` está em `dependencies`, então
`npm ci --omit=dev` já basta.

1. Novo projeto na Railway → **Deploy from GitHub repo** → este repositório.
2. A Railway detecta Node e roda `npm start` sozinha. Confirme:
   - **Start command:** `npm start`
   - **PORT:** injetada pela plataforma (o código usa `process.env.PORT`).
3. Após subir, copie a URL pública (algo como `gatos-server.up.railway.app`).
   O endpoint WebSocket é essa URL com `wss://`.

> Render/Fly são equivalentes: Node, start `npm start`, exponha a porta `PORT`.
> Health check pode ser TCP na porta (o servidor sobe o HTTP do matchmaking nela).

## 2. Cliente (Vercel)

1. Nas **Environment Variables** do projeto na Vercel, adicione:
   ```
   VITE_SERVER_URL = wss://<sua-url-do-servidor>
   ```
   (a env é inlined no BUILD — precisa existir antes do deploy).
2. Redeploy: `npx vercel deploy --prod --yes`.

## 3. Testar local (antes de deployar)

Dois terminais:

```bash
npm run server     # servidor em ws://localhost:2567
npm run dev        # PWA em http://localhost:5173 (usa o servidor local por padrão)
```

Na Home → **Jogar online** → **Criar sala** mostra um código; em outra aba/aparelho,
**Entrar** com o código cai na mesma sala. Assentos vazios viram bots ao **Iniciar**.
Para testar no celular pela rede local: `npm run dev:lan` e `npm run server`
(defina `VITE_SERVER_URL=ws://<ip-do-pc>:2567` no `.env` para o celular achar o PC).

## Notas da v1 (decisões §10.7)

- **Identidade = convidado** (localStorage): sem contas/DB ainda. Amigos, cosméticos e
  login real são a Fase 5, pendurados no mesmo `accountId`.
- **Sala por código** (sem matchmaking público). Reconexão: 30 s (bot assume enquanto isso).
- **Sem persistência no servidor**: uma sala é uma partida; ao acabar, some.
