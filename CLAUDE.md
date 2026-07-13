# CLAUDE.md — Gatos Táticos (autochess; codinome do repositório: merge-arena)

Autobattler simplificado para browser e mobile (PWA), estilo Merge Tactics da Supercell: partidas de 4 jogadores, 5-8 minutos, decisões na fase de preparação, combate automático. A fonte de verdade de design é **`docs/GDD.md` (v0.3)** — consulte antes de implementar qualquer mecânica e proponha atualização do GDD quando uma decisão de design mudar.

## Estado atual

- **Fase 1 concluída**: motor de simulação headless em `/src/core` + dados em `/data`. Determinismo verificado (1000 batalhas → hash idêntico), ~0,3ms/batalha.
- **Fase 2a concluída**: loop de partida no `/core` — `match.ts` (rodadas, economia, ações validadas, pareamento round-robin com fantasma, eliminação), `shop.ts` (pool compartilhado + odds), `bot.ts` (4 perfis de bot — guloso/economista/rolador/colecionador — atribuídos por seed via `variedBot`; knobs em `config.bots`). 36 testes; partida de bots determinística no console.
- **Fase 2b concluída (aguardando playtest do Felipe)**: UI React em `/src/ui` (Vite, mobile-first, PWA) — tela única com drag-and-drop por pointer events, batalha animada por playback de `BattleEvent[]`, home/pódio/replay. Os dados entram no core por injeção (`initGameData`): CLIs usam `src/cli/node-data.ts`, a UI usa `src/ui/data-init.ts`.
- **Fase 3 em andamento**: `npm run balance` (winrate por unidade/trait em batalhas isoladas + colocação em partidas de bots) e `npx tsx src/cli/sweep-damage.ts` (duração). Dano ao jogador já recalibrado (1/sobrevivente). Felipe vai redesenhar unidades/traits junto com o tema (tudo de uma vez) — segurar calibração fina de stats até lá; a ferramenta re-valida em ~1 min.

## Comandos

```bash
npm run dev           # UI no browser (Vite, porta 5173)
npm run build         # build de produção (PWA)
npm run typecheck     # tsc -p . (core+cli, sem DOM) && tsc -p tsconfig.ui.json (UI)
npm run battle        # batalha de demonstração no console
npm run match         # partida completa de 4 bots no console (npm run match -- <seed>)
npm run balance       # relatório de balanceamento (npm run balance -- <batalhas> <partidas> <seed>)
npm test              # suíte de testes do core (deve SEMPRE passar antes de commit)
npm run determinism   # verificação de determinismo (rodar após mexer em battle.ts/grid.ts)
```

Regra 1 na prática: o `tsconfig.json` raiz não tem lib DOM — se alguém importar UI no core, o typecheck quebra. A UI nunca muta `MatchState` diretamente; toda ação passa pelos métodos validados de `Match` (em dev, `window.__match`/`__refresh` existem só para depuração).

## Regras invioláveis do projeto

1. **Separação simulação/renderização.** `/src/core` é TypeScript puro: zero imports de UI, DOM, React ou framework. A UI consome `BattleEvent[]` e nunca calcula regra de jogo. Se uma regra precisar aparecer na tela, ela nasce no core e a UI só a renderiza.
2. **Nenhum `Math.random()` no core.** Toda aleatoriedade usa `createRng(seed)` de `src/core/rng.ts`. A batalha é determinística por construção; loja/pool usam RNG seedado.
3. **Data-driven.** Todo número de balanceamento (stats, thresholds, renda, juros, odds, HP, slots do banco, dimensões do grid) vive em `/data/*.json`, nunca hardcoded. Novo parâmetro de jogo = nova chave no `config.json`.
4. **Topologia só no grid.** Nada fora de `src/core/grid.ts` conhece matemática hexagonal; o resto usa a interface `Grid { neighbors, distance }`.
5. **Determinismo é feature.** Após alterar `battle.ts`, `grid.ts` ou `traits.ts`, rodar `npm run determinism`. Iterações sobre coleções que afetam resultado devem ter ordem estável (índice, nunca ordem de Map/Set não determinística).
6. **Coordenadas.** Entrada dos jogadores em coordenadas locais (row 0 = linha de frente); o motor converte para globais e espelha o lado B. Não vazar coordenadas globais para a camada de jogador/UI.

## Decisões de design travadas (GDD v0.2)

- Grid hexagonal odd-r, 5×8 (4 linhas por lado); limite de campo 3→6 (sobe nas rodadas 3/5/7); banco 4 slots (configurável).
- Fusão manual de 2 cópias idênticas: 1★→2★→3★; HP/ATK ×1,8 por estrela.
- Economia: 4 elixir/rodada + juros leves (+1 por 5 guardados, teto +2); venda devolve investido −1; reroll 1; loja 3 ofertas; pool compartilhado entre os 4 jogadores.
- 12 unidades, 6 traits (thresholds 2/4, contam unidades DISTINTAS, maior threshold substitui o menor, efeitos só nos portadores).
- **Sem habilidades ativas no MVP** — profundidade via traits + posicionamento + merge. Não implementar sistema de habilidades sem atualizar o GDD antes.
- HP do jogador 10; dano = 2 + 1/sobrevivente; empate = 1 para ambos; Frenesi nos últimos 10s (ataque ×2).

## Roadmap

- **Fase 2a — loop de partida (no `/core`)**: `match.ts` com estado dos 4 jogadores, rodadas, renda+juros, loja sorteando do pool compartilhado (odds do config), compra/venda/merge/posicionamento como ações validadas, pareamento round-robin (fantasma com 3 vivos), bots gulosos, eliminação e colocação final. Testável no console antes de qualquer UI.
- **Fase 2b — UI React (Vite + TS, mobile-first)**: tela única (HP dos 4 no topo, tabuleiro hex, banco, loja), drag-and-drop touch, batalha animada consumindo eventos (DOM/CSS transforms; PixiJS só se necessário). PWA.
- **Fase 3 — balanceamento**: script de simulação em massa sobre `src/cli/gen.ts`; meta: nenhum trait/unidade com winrate isolado > 60%.
- **Fase 4 — multiplayer**: servidor autoritativo (Colyseus), salas de 4. A arquitetura já assume isso — não criar atalhos que acoplem estado de partida ao cliente.

## Estilo de colaboração

Felipe prefere **planejamento estruturado e confirmação antes de execução**: para tarefas não triviais, apresentar plano curto → confirmar → executar. Mudanças de design passam pelo GDD. Commits pequenos e frequentes; testes sempre verdes.
