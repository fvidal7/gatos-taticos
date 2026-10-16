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

> ⚠️ **`npm run dev` NÃO usa o servidor local se houver `.env.local`.** O `vercel`
> CLI gera esse arquivo ao puxar as envs do projeto, e ele traz
> `VITE_SERVER_URL=wss://…railway.app` — que **vence** em dev (precedência do Vite:
> `.env.[mode].local` > `.env.[mode]` > `.env.local` > `.env`, e a env do shell
> vence todas). Resultado: você testa contra o deploy de PRODUÇÃO sem perceber, e
> se ele estiver atrasado em relação ao código local a partida se comporta como
> uma versão antiga (já aconteceu: a Railway rodando thresholds 2/3/4 depois do
> repo ter descido as habilidades para o ✓2 — nenhuma habilidade disparava).
>
> Para forçar o servidor local por uma sessão, sem mexer no `.env.local`:
>
> ```bash
> printf 'VITE_SERVER_URL=ws://localhost:2567\n' > .env.development.local
> ```
>
> …e apague o arquivo quando terminar (ele tem prioridade sobre tudo o mais).
> Como conferir contra quem você está jogando: no console, `__round` (espelho de
> depuração da rodada recebida, só em DEV) — os `activeThreshold` que aparecem lá
> têm de bater com os `count` do `data/traits.json` local.

Na Home → **Jogar online** → **Criar sala** mostra um código; em outra aba/aparelho,
**Entrar** com o código cai na mesma sala. Assentos vazios viram bots ao **Iniciar**.
Para testar no celular pela rede local: `npm run dev:lan` e `npm run server`
(defina `VITE_SERVER_URL=ws://<ip-do-pc>:2567` no `.env` para o celular achar o PC).

## Notas da v1 (decisões §10.7)

- **Identidade = convidado** (localStorage): sem contas/DB ainda. Amigos, cosméticos e
  login real são a Fase 5, pendurados no mesmo `accountId`.
- **Sala por código** (sem matchmaking público). Reconexão: 30 s (bot assume enquanto isso).
- **Sem persistência no servidor**: uma sala é uma partida; ao acabar, some.
