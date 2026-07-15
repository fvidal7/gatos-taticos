# CLAUDE.md — Gatos Táticos (autochess; codinome do repositório: merge-arena)

Autobattler simplificado para browser e mobile (PWA), estilo Merge Tactics da Supercell: partidas de 4 jogadores, 5-8 minutos, decisões na fase de preparação, combate automático. Tema 100% felino: unidades são gatos, traits são arquétipos de gato. A fonte de verdade de design é **`docs/GDD.md` (v0.3)** + **`docs/GDD-tema-gatos.md`** (tema) — consulte antes de implementar qualquer mecânica e proponha atualização do GDD quando uma decisão de design mudar.

## Estado atual

- **Fase 1 concluída**: motor de simulação headless em `/src/core` + dados em `/data`. Determinismo verificado (1000 batalhas → hash idêntico), ~0,3ms/batalha.
- **Fase 2a concluída**: loop de partida no `/core` — `match.ts` (rodadas, economia, ações validadas, pareamento round-robin com fantasma, eliminação), `shop.ts` (pool compartilhado + odds), `bot.ts` (4 perfis de bot — guloso/economista/rolador/colecionador — atribuídos por seed via `variedBot`; knobs em `config.bots`). 36 testes; partida de bots determinística no console.
- **Fase 2b concluída**: UI React em `/src/ui` (Vite, mobile-first, PWA) — tela única com drag-and-drop por pointer events, batalha animada por playback de `BattleEvent[]`, home/pódio/replay. Dados entram no core por injeção (`initGameData`): CLIs usam `src/cli/node-data.ts`, a UI usa `src/ui/data-init.ts`. **Deployado**: https://gatos-taticos.vercel.app (publicar: `npx vercel deploy --prod --yes`).
- **Fase 3 — diagnóstico fechado, redesign em aberto (GDD v0.7)**: `npm run balance` (winrate por unidade, ativação dos breakpoints, colocação por perfil de bot) + `npm run ablation` (efeito causal de traits **e da fusão**, lado a lado). Duas armadilhas de método já pagas, não repita: (1) **winrate por trait do balance é OBSERVACIONAL** — mede o custo dos membros (84% da variação do ✓4, r = 0,92), não o bônus; use a ablação. (2) **O benchmark de um trait é a FUSÃO, não os outros traits** — comparar traits entre si mandou nerfar o Dorminhoco, que é justamente o único competitivo (nerf cancelado). **Achado central**: fusão 1★→2★ = +11,7 pp afetando 1 unidade; trait ✓4 mediano = +9,6 pp afetando 4 — duas unidades em fusão rendem mais que quatro num trait inteiro, então o eixo "traits" não existe hoje (bot que só funde: 43% de 1º; bot que persegue traits: 12,6%). Thresholds 2/3 foram testados: ressuscitam a ativação (7 breakpoints mortos → 1) e **não** movem o meta — ativação ≠ relevância estratégica. Decisões em aberto no GDD §8, na ordem: fazer traits competirem com fundir (raiz) → matriz de custos → formato do ✓4.
- **Tema Gatos — levas 1 e 2 NO JOGO (GDD v0.5)**: 8 traits (Rua/Selvagem/Burguês/**Místico** × Arranhador/Bola de Pelo/Caçador/**Dorminhoco**) e 16 gatos (matriz 4×4) em `/data`; nomes de exibição dos traits no singular. Motor: economia de partida (`incomePerRound`, Burgueses) e **estado de sono** (`sleepTicks`/`wakeMult`/evento `wake`/`config.battle.sleepDamageTakenMult`, Dorminhocos). Sprites na UI (`public/sprites/`): Caramelo, Bengal (1★/3★), Persa, **Najia, Ragdoll**; fallback = círculo com iniciais. UI da batalha mostra sono (💤) e despertar. Resta da leva 2 original: Internet (evento seedado) + Curioso (GDD §3.7; sprite Gatinho Laranja pronto).

## Comandos

```bash
npm run dev           # UI no browser (Vite, porta 5173)
npm run build         # build de produção (PWA)
npm run typecheck     # tsc -p . (core+cli, sem DOM) && tsc -p tsconfig.ui.json (UI)
npm run battle        # batalha de demonstração no console
npm run match         # partida completa de 4 bots no console (npm run match -- <seed>)
npm run balance       # relatório de balanceamento (npm run balance -- <batalhas> <partidas> <seed>)
npm run ablation      # efeito CAUSAL de cada trait: mesmo tabuleiro com e sem o bônus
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

## Decisões de design travadas (GDD v0.3)

- Grid hexagonal odd-r, 5×8 (4 linhas por lado); limite de campo 3→6 (sobe nas rodadas 3/5/7); banco 4 slots (configurável). **Auto-preenchimento (GDD 3.1 v0.4)**: ao iniciar a batalha, unidades aleatórias do banco completam o campo se houver espaço (RNG do match, posição por alcance).
- **Fusão de 2 cópias idênticas**: 1★→2★→3★; HP/ATK ×1,8 por estrela. **Auto-fusão na compra (estilo TFT, GDD 3.2 v0.4)**: comprar a 2ª cópia funde automaticamente e cascateia; a compra não é bloqueada por espaço cheio quando completa fusão. Gesto manual (`Match.merge`) ainda existe.
- Economia: 4 elixir/rodada + juros leves (+1 por 5 guardados, teto +2); venda devolve investido −1 com piso 1 (`sellMinRefund`, evita custo-1-1★ valer 0); reroll 1; loja 3 ofertas; pool compartilhado entre os 4 jogadores.
- 12 unidades, 6 traits (**thresholds 2/4** — os 2/4/6 do doc de tema são aspiração pós-MVP; contam unidades DISTINTAS, maior threshold substitui o menor, efeitos só nos portadores).
- **Sem habilidades ativas no MVP** — profundidade via traits + posicionamento + merge. Não implementar sistema de habilidades sem atualizar o GDD antes. Mecânicas do tema que dependem disso (mana/Místicos completo, Miadores, lendários custo 5, itens/Catnip, Caixas de Papelão) são v0.2 de conteúdo.
- HP do jogador 10; dano = 1/sobrevivente; empate = 1 para ambos; Frenesi nos últimos 10s (ataque ×2).
- Stack: **Vite + React + TS** (o handoff citava Next.js; o repo usa Vite e já está deployado na Vercel).

## Regras de produção de arte (decisões fechadas — não reabrir sem motivo)

1. **Geração:** Gemini (Imagen) com master prompt fixo — ver `docs/art-prompts.md`. Sempre em sessão limpa por unidade, com imagem de referência aprovada (Persa ou Mau) anexada: "same art style and same quadruped posture as this reference".
2. **Trait Internet = bípedes.** Unidades da origem Internet são bípedes/antropomórficas de propósito (linguagem visual da trait). Todas as demais são quadrúpedes.
3. **Star-up por intensidade de acessórios.** Não gerar arte nova por estrela: mesma unidade com o slot [INTENSITY] do prompt aumentando acessórios. Precedente: `bengal_cacador_1star.png` / `bengal_cacador_3star.png`.
4. **Fundo branco sempre** na geração; recorte com `tools/cut_sprites.py` (flood-fill de componentes conectados à borda). Se brilhos brancos internos vazarem, subir WHITE_THRESHOLD de 235 → 245.
5. **Complexidade visual sinaliza custo/raridade:** custo 1 = 1-2 acessórios; custos altos mais elaborados.
6. Silhuetas distintas entre si em 80px (testar legibilidade em escala reduzida antes de aprovar arte nova).

## Assets prontos (assets/sprites/, PNG transparente, recortados)

| Arquivo | Unidade | Origem/Classe | Status |
|---|---|---|---|
| persa_burgues.png | Persa | Burguês / Bola de Pelo | ✅ referência de estilo |
| mau_egipcio.png | Najia (raça: Mau Egípcio) | Místico / Caçador | ✅ referência de estilo |
| vira_lata_caramelo.png | Caramelo (raça: vira-lata) | Rua / Arranhador | ✅ |
| ragdoll_dorminhoco.png | Ragdoll | Apartamento / Dorminhoco | ✅ |
| bengal_cacador_1star.png | Bengal 1★ | Selvagem / Caçador | ✅ |
| bengal_cacador_3star.png | Bengal 3★ | Selvagem / Caçador | ✅ |
| gatinho_laranja.png | Gatinho Laranja | Internet / Curioso | ✅ (bípede por design) |

Ferramenta: `python tools/cut_sprites.py <pasta_com_pngs> -o assets/sprites` (Pillow, NumPy, SciPy).

## Roadmap

- **Tema Gatos (em andamento)**: reskin data-driven com os traits implementáveis hoje + extensões pequenas do motor (Burgueses/economia; Dorminhocos) via GDD v0.4; sprites na UI; habilidades/lendários ficam para a v0.2 de conteúdo.
- **Fase 3 — balanceamento (contínua)**: meta: nenhum trait/unidade com winrate isolado > 60% (`npm run balance` valida em ~1 min).
- **Fase 4 — multiplayer**: servidor autoritativo (Colyseus), salas de 4. A arquitetura já assume isso — não criar atalhos que acoplem estado de partida ao cliente.

## Estilo de colaboração

Felipe prefere **planejamento estruturado e confirmação antes de execução**: para tarefas não triviais, apresentar plano curto → confirmar → executar. Mudanças de design passam pelo GDD. Commits pequenos e frequentes; testes sempre verdes. Comunicação concisa, em português; Felipe itera rápido e prefere ver resultado funcionando.
