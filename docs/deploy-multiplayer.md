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

> **Importante — não deixe o cliente ser buildado no servidor.** O `package.json`
> tem um script `build` (`vite build`, do CLIENTE). Builders auto-detectados rodam
> esse `build` sozinhos, o que é desperdício e QUEBRA se as devDeps forem omitidas
> (o `vite` é devDependency). O `nixpacks.toml` na raiz já zera o passo de build e
> fixa o start em `npm start`. Se a sua plataforma usar outro builder (ex.: Railpack)
> e ignorar o `nixpacks.toml`, faça o mesmo pelo painel: **Build Command vazio** +
> **Start Command `npm start`**.

1. Novo projeto na Railway → **Deploy from GitHub repo** → este repositório.
2. A Railway roda `npm start` (via `nixpacks.toml`). Confirme no painel:
   - **Start command:** `npm start`  ·  **Build command:** vazio
   - **PORT:** injetada pela plataforma (o código usa `process.env.PORT`).
3. Após subir, copie a URL pública (algo como `gatos-server.up.railway.app`).
   O endpoint WebSocket é essa URL com `wss://`. **Passe-a para atualizar o
   `.env.production` do cliente** (hoje ele aponta para um nome esperado que só
   resolve depois que o serviço existe).

> Render/Fly são equivalentes: Node, start `npm start`, exponha a porta `PORT`,
> build vazio. Health check pode ser TCP na porta (o servidor sobe o HTTP do
> matchmaking nela).

## 2. Cliente (Vercel)

1. Nas **Environment Variables** do projeto na Vercel, adicione:
   ```
   VITE_SERVER_URL = wss://<sua-url-do-servidor>
   ```
   (a env é inlined no BUILD — precisa existir antes do deploy).
2. Redeploy: `npx vercel deploy --prod --yes`.

## Publique os dois JUNTOS (handshake de versão)

Na entrada da sala o servidor confere a versão do cliente: o `PROTOCOL_VERSION`
(`server/protocol.ts`, contrato de fio) e a impressão digital dos dados de jogo
(`dataFingerprint()` do core, um hash de `units.json` + `traits.json` +
`config.json`). Se não baterem, recusa com o código `4409` e o jogador vê "versões
diferentes — recarregue". Isso troca um bug fantasma (os dois lados simulando
regras diferentes sem erro) por uma mensagem clara, mas tem uma consequência:
**mexeu em qualquer número do `/data` ou no protocolo, publique servidor e cliente
na mesma leva** — senão ninguém entra até o outro lado subir. Mudou o formato de
mensagem ou de ação? Suba o `PROTOCOL_VERSION`.

## 3. Testar local (antes de deployar)

Dois terminais:

```bash
npm run server     # servidor em ws://localhost:2567
npm run dev        # PWA em http://localhost:5173
```

> **Em dev o cliente usa o servidor LOCAL por padrão** (`ws://<host>:2567`), mesmo
> que exista `.env.local`. Até out/2026 não era assim: o `vercel env pull` grava um
> `.env.local` com `VITE_SERVER_URL=wss://…railway.app`, que vence em dev, e o
> cliente local falava com a PRODUÇÃO sem ninguém perceber — com a Railway atrasada
> em relação ao código, nenhuma habilidade disparava e parecia bug de UI. Agora o
> `serverUrl()` (`src/ui/net/config.ts`) só lê `VITE_SERVER_URL` no build de
> produção. Para testar contra outro servidor em dev, peça explicitamente:
>
> ```bash
> VITE_DEV_SERVER_URL=wss://gatos-taticos-production.up.railway.app npm run dev
> ```
>
> Versão diferente entre cliente e servidor nem entra na sala (handshake, acima).

Na Home → **Jogar online** → **Criar sala** mostra um código; em outra aba/aparelho,
**Entrar** com o código cai na mesma sala. Assentos vazios viram bots ao **Iniciar**.
Para testar no celular pela rede local: `npm run dev:lan` e `npm run server` — o
cliente procura o servidor no mesmo host da página, então o celular acha o PC
sozinho.

## Notas da v1 (decisões §10.7)

- **Identidade = convidado** (localStorage): sem contas/DB ainda. Amigos, cosméticos e
  login real são a Fase 5, pendurados no mesmo `accountId`.
- **Sala por código** (sem matchmaking público). Reconexão: 30 s (bot assume enquanto isso).
- **Sem persistência no servidor**: uma sala é uma partida; ao acabar, some.
