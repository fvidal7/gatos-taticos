# Gatos Táticos

Autobattler felino para celular e browser (PWA): partidas de 4 jogadores, de 5 a
8 minutos, decisões na preparação e combate automático. Joga-se contra 3 bots ou
online, em sala por código. Codinome do repositório: merge-arena.

**Stack:** React 19 · Vite · Colyseus (multiplayer) · PWA · Vercel + Railway  
**Status:** no ar

- **No ar:** https://gatos-taticos.vercel.app
- **Design:** [`docs/GDD.md`](docs/GDD.md) (fonte de verdade das regras) e
  [`docs/GDD-tema-gatos.md`](docs/GDD-tema-gatos.md) (o tema)
- **Visual:** [`docs/direcao-visual.md`](docs/direcao-visual.md)
- **Deploy do multiplayer:** [`docs/deploy-multiplayer.md`](docs/deploy-multiplayer.md)
- **Guia de trabalho no código:** [`CLAUDE.md`](CLAUDE.md)

## Rodando

Requer Node 22.

```bash
npm install
npm run dev        # o jogo em http://localhost:5173
npm run server     # servidor de jogo (online) em ws://localhost:2567
```

Em dev o cliente procura o servidor no mesmo host, porta 2567, então o "Jogar
online" funciona com os dois comandos acima (e no celular pela rede local, com
`npm run dev:lan`).

## Verificação

```bash
npm run typecheck    # core e servidor sem DOM; UI com DOM
npm test             # regras do core
npm run test:server  # orquestração do multiplayer (relógio falso, sem socket)
npm run determinism  # 1000 batalhas com a mesma seed dão o mesmo resultado
npm run smoke        # servidor e cliente reais conversando por socket
npm run build        # build do PWA
```

A CI (`.github/workflows/ci.yml`) roda tudo isso a cada push. Para balanceamento:
`npm run balance`, `npm run ablation` e as sondas descritas no `CLAUDE.md`.

## Estrutura

```
data/         todo número de balanceamento (unidades, traits, economia, odds…)
src/core/     o jogo: simulação determinística, partida, loja, bots, habilidades
              (TypeScript puro, sem DOM — roda no browser, no servidor e nos CLIs)
src/ui/       PWA em React; uma tela de partida para offline e online (MatchStage)
server/       servidor autoritativo (Colyseus): orquestração, sala, contrato de fio
src/cli/      testes, verificação de determinismo e ferramentas de balanceamento
docs/         GDD, tema, direção visual, deploy, prompts de arte
tools/        pipeline dos sprites
```

A regra que organiza o resto: **a regra de jogo mora no core**. A UI e o
servidor só mandam ações validadas por ele e mostram o que ele devolve; toda
aleatoriedade usa RNG com seed; nenhum número de balanceamento fica no código.
