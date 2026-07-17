# CLAUDE.md — Gatos Táticos (autochess; codinome do repositório: merge-arena)

Autobattler simplificado para browser e mobile (PWA), estilo Merge Tactics da Supercell: partidas de 4 jogadores, 5-8 minutos, decisões na fase de preparação, combate automático. Tema 100% felino: unidades são gatos, traits são arquétipos de gato. A fonte de verdade de design é **`docs/GDD.md` (v0.8)** + **`docs/GDD-tema-gatos.md`** (tema) — consulte antes de implementar qualquer mecânica e proponha atualização do GDD quando uma decisão de design mudar.

## Estado atual

- **Fase 1 concluída**: motor de simulação headless em `/src/core` + dados em `/data`. Determinismo verificado (1000 batalhas → hash idêntico), ~0,3ms/batalha.
- **Fase 2a concluída**: loop de partida no `/core` — `match.ts` (rodadas, economia, ações validadas, pareamento round-robin com fantasma, eliminação), `shop.ts` (pool compartilhado + odds), `bot.ts` (6 perfis de bot — guloso/economista/rolador/colecionador/flex/**streaker** — atribuídos por seed via `variedBot`; knobs em `config.bots`). 36 testes; partida de bots determinística no console. A rodada é dividida em `resolveRound` (prep→battle: bots, batalha, dano) + `beginPrep` (battle→prep: renda + loja nova); `playRound` = os dois (CLIs/testes). A fase `'battle'` mantém a loja comprável durante o playback — comprar/rerolar/vender aceitam `['prep','battle']` no `actingPlayer`; posicionar/fundir só em `'prep'`.
- **Fase 2b concluída**: UI React em `/src/ui` (Vite, mobile-first, PWA) — tela única com drag-and-drop por pointer events, batalha animada por playback de `BattleEvent[]`, home/pódio/replay. Dados entram no core por injeção (`initGameData`): CLIs usam `src/cli/node-data.ts`, a UI usa `src/ui/data-init.ts`. **Deployado**: https://gatos-taticos.vercel.app (publicar: `npx vercel deploy --prod --yes`).
- **Fase 3 — ✓3 + buff APLICADO; matriz DESCARTADA (GDD v0.12)**: thresholds 2/4→2/3 + buff no ✓3 tunado por efeito (combate ~×2,0; Selvagem/Dorminhoco cortados após o balance marcá-los >60%) — commitado. Comprometer com trait passa a pagar (bot-λ +3 pp); ✓3 mediano +9,4 pp (tier-fusão); ativação 7→1 morto; nenhuma unidade >60%; ✓2 intocado. Swing residual (Dorminhoco 65% obs.) é **custo dos membros** (todos c3–c4), não o efeito. **A matriz de custos foi construída, medida e DESCARTADA (v0.12)**: derruba o swing do Dorminhoco (65→57%) MAS mata o "comprometer paga" — com buff fraco não paga, com buff forte o swing volta e ainda não paga. A equalização serve ao flex (colhedor), não ao comprometido; tensão fundamental, não tuning. Próximo eixo = **✓4 = habilidade** (payoff de mecânica, não stat). Ferramentas: `npm run balance` (winrate por unidade, ativação dos breakpoints, colocação por perfil de bot) + `npm run ablation` (efeito causal de traits **e da fusão**, lado a lado) + `npm run trait-tolerance` (bot que troca valor por trait, varrido vs o flex) + `npm run redesign-probe` (✓3 / matriz / buff em memória). Três armadilhas de método já pagas, não repita — as três têm a mesma forma, o instrumento parecendo saudável enquanto media a coisa errada: (1) **winrate por trait do balance é OBSERVACIONAL** — mede o custo dos membros (84% da variação do ✓4, r = 0,92), não o bônus; use a ablação. (2) **O benchmark de um trait é a FUSÃO, não os outros traits** — comparar traits entre si mandou nerfar o Dorminhoco, que é justamente o único competitivo (nerf cancelado). (3) **Comparar perfis de bot exige confrontos justos** — o `profileFor` antigo fatiava o array e só 5 dos 10 trios aconteciam; as amostras saíam perfeitamente uniformes (1200 exatas por perfil) enquanto os oponentes eram enviesados, e isso escondeu que o flex bate o rolador. **Achado central**: fusão 1★→2★ = +11,7 pp afetando 1 unidade; trait ✓4 mediano = +9,6 pp afetando 4. Perfis (5 seeds × 1500 partidas): **flex 38,3% · rolador 34,1% · guloso 25,5% · economista 14,6% · colecionador 12,3%**. Como flex e rolador compram igual, os ~4 pp entre eles são o valor de trait **como desempate** — trait de graça funciona; trait **como meta** (colecionador) é punido. **v0.10 — o conserto é uma CONJUNÇÃO (corrige a v0.9).** Testadas as alavancas isoladas e juntas (`redesign-probe`, 2 seeds × 1500): magnitude sozinha (buff ×2,5, ✓4 a +17,4 pp) não move o meta porque o ✓4 é **inatingível** (<1% ativação); atingibilidade sozinha (✓3, ativação 7→1 morto) não move porque o bônus atual não vale o que se abre mão; **juntas (✓3 + buff), comprometer passa a pagar** (bot-λ sobe com λ 28→31%, colecionador 13–14%, o melhor). Existe **caminho de tuning — não é obrigatório construir habilidades**. A **matriz de custos é ortogonal** (equidade/ativação, não move o meta; stats precisam ser reescalados se mexer no custo). Ressalva: a revivência é modesta — cria o 1º eixo saudável (colher trait com empurrão), não ainda o 2º arquétipo (comp dedicada co-igual à fusão; colecionador 14% ainda perde para flex 39%). "Construir traits das peças fortes" (intuição de TFT) **é o flex, e vence**. Conserto no GDD §8: começar por **✓3 + aumento calibrado do bônus** (matriz opcional p/ equidade); mecânica/nerf-fusão só se o tuning não bastar para o 2º arquétipo. **v0.13 — streak abre o eixo ECONÔMICO (não o de trait)**: bônus de renda por sequência (as duas pontas pagam → comeback, não snowball; `config.economy.streakThresholds`) + bot `streaker` (lose-streak-econ) que o mede. O streaker fica em **~24% de 1º lugar** (3 seeds-base × 1500) — ~média, ~2× o teto econômico anterior, melhor arquétipo NÃO-fusão do roster. **Cuidado de método já pago**: streak-com-bots-cegos parecia *piorar* o balance (líder abre vantagem, econ cai) — o A/B só vira útil com um bot que joga PARA streak; sem ele a régua bot-vs-bot não vê o comeback. Streak conserta um eixo e **reduz o problema da Fase 3 a um só**: o de trait (colecionador ~12% segue o piso do teste 2, §8.0).
- **Tema Gatos — levas 1 e 2 NO JOGO (GDD v0.5)**: 8 traits (Rua/Selvagem/Burguês/**Místico** × Arranhador/Bola de Pelo/Caçador/**Dorminhoco**) e 16 gatos (matriz 4×4) em `/data`; nomes de exibição dos traits no singular. Motor: economia de partida (`incomePerRound`, Burgueses) e **estado de sono** (`sleepTicks`/`wakeMult`/evento `wake`/`config.battle.sleepDamageTakenMult`, Dorminhocos). **Todas as 16 têm sprite** (`public/sprites/<id da unidade>.png`, leva pixel art) — o fallback de iniciais só aparece se um arquivo faltar. UI da batalha mostra sono (💤) e despertar. Resta da leva 2 original: Internet (evento seedado) + Curioso (GDD §3.7; sprite Gatinho Laranja pronto, estilo antigo).

## Comandos

```bash
npm run dev           # UI no browser (Vite, porta 5173)
npm run build         # build de produção (PWA)
npm run typecheck     # tsc -p . (core+cli, sem DOM) && tsc -p tsconfig.ui.json (UI)
npm run battle        # batalha de demonstração no console
npm run match         # partida completa de 4 bots no console (npm run match -- <seed>)
npm run balance       # relatório de balanceamento (npm run balance -- <batalhas> <partidas> <seed>)
npm run ablation      # efeito CAUSAL de cada trait: mesmo tabuleiro com e sem o bônus
npm run trait-tolerance # varre um bot que troca valor bruto por trait (λ) vs o flex (npm run trait-tolerance -- <partidas> <seed>)
npm run redesign-probe  # mede ✓3 / matriz equalizada / buff em memória, revertível (--preview mostra a matriz)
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
3. **Star-up por intensidade de acessórios.** Não gerar arte nova por estrela: mesma unidade com o slot [INTENSITY] do prompt aumentando acessórios. O precedente (`bengal_cacador_1star/3star.png`, leva antiga) saiu do `units.json` na troca de leva — hoje **nenhuma unidade tem arte de star-up**; a chave `spriteStars3` volta quando a leva pixel art tiver uma.
4. **Fundo branco sempre** na geração; recorte com `tools/cut_sprites_pixel.py` na leva pixel art (o `cut_sprites.py` antigo não remove a sombra elíptica que o gerador desenha sob as patas). Ele também redimensiona (256px) e quantiza a paleta — ver "Peso dos sprites" abaixo.
5. **Complexidade visual sinaliza custo/raridade:** custo 1 = 1-2 acessórios; custos altos mais elaborados.
6. Silhuetas distintas entre si em escala reduzida (testar antes de aprovar arte nova). Medido na UI: o chip vai de **44px** (loja) a ~**75px** (maior hex possível, app limitado a 480px de largura) — 80px é o teto otimista, não o caso comum.

## Assets (assets/sprites/ = fonte, public/sprites/ = servido)

**Leva pixel art (atual)**: as 16 unidades, uma a uma, nomeadas pelo **id da unidade** (`persa.png`, `mau.png`, …) — regerar arte é sobrescrever o arquivo, sem tocar no `units.json`. Os originais 1024px do Gemini ficam em `assets/sprites-novos/` (fora do git).

Pipeline: `python tools/cut_sprites_pixel.py <pasta_com_pngs> -o <saida>` (Pillow + NumPy; **não** precisa de SciPy) → recorta, remove a sombra, redimensiona e quantiza. Depois copiar para `assets/sprites/` e `public/sprites/`.

**Peso dos sprites**: PNG de 256px em paleta, ~15 KB cada (242 KB as 16). O gerador entrega 1024px RGBA a ~650 KB — se alguém pular o pipeline e copiar o original, o build vai de 570 KB para ~8,7 MB e quase tudo vira arte, num PWA mobile.

**Arte antiga** (estilo pré-pixel-art, ainda em `assets/sprites/`, fora do jogo): `persa_burgues`, `mau_egipcio`, `vira_lata_caramelo`, `ragdoll_dorminhoco`, `bengal_cacador_1star/3star`, `gatinho_laranja`. Só o Gatinho Laranja segue pendente de uso (Internet/Curioso) — e em estilo que não conversa mais com o resto.

**Pendências da leva atual** (arte entrou assim para não travar o playtest): Savannah é close-up de cabeça e tem "Z" desenhado; Najia e Jerred vieram de JPEG (Najia sem outline e em escala menor); Ragdoll também tem "Z" desenhado — o sono já é estado do core (`sleepTicks`) e a UI já renderiza 💤, então desenhá-lo no sprite o deixa dormindo para sempre (fere a regra nº 1 do projeto). Duas decisões de design em aberto: **4 unidades são bípedes sem ser Internet** (Siamês, Telhudo, Neko, Jerred + Ragdoll) contra a regra de arte nº 2, e a **complexidade não acompanha o custo** (Siamês, custo 2, é o mais elaborado; Chibiu/Jerred/Najia, custo 4, são simples) contra a nº 5.

## Roadmap

- **Tema Gatos (em andamento)**: reskin data-driven com os traits implementáveis hoje + extensões pequenas do motor (Burgueses/economia; Dorminhocos) via GDD v0.4; sprites na UI; habilidades/lendários ficam para a v0.2 de conteúdo.
- **Fase 3 — balanceamento (contínua)**: meta: nenhum trait/unidade com winrate isolado > 60% (`npm run balance` valida em ~1 min).
- **Fase 4 — multiplayer**: servidor autoritativo (Colyseus), salas de 4. A arquitetura já assume isso — não criar atalhos que acoplem estado de partida ao cliente.

## Estilo de colaboração

Felipe prefere **planejamento estruturado e confirmação antes de execução**: para tarefas não triviais, apresentar plano curto → confirmar → executar. Mudanças de design passam pelo GDD. Commits pequenos e frequentes; testes sempre verdes. Comunicação concisa, em português; Felipe itera rápido e prefere ver resultado funcionando.
