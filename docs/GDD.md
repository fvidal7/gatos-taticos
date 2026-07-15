# GDD — Autochess (nome provisório: "Gatos Táticos"; antes "Merge Arena")

**Versão:** 0.5 · **Data:** 14/07/2026 · **Status:** Fases 1 e 2 implementadas e validadas; tema Gatos Táticos leva 2 aplicada (8 traits, 16 gatos)

**Mudanças da v0.5:** leva 2 de conteúdo — origem **Gatos Místicos** (escudo inicial) e classe **Dorminhocos** (mecânica de sono no motor: dormem protegidos e acordam amplificados). Roster expandido para a **matriz 4×4 (16 gatos)**; 8 traits, mantendo thresholds 2/4. Motor ganhou o estado de sono (`sleepTicks`/`wakeMult`/evento `wake`, primeira alteração de `battle.ts` desde a Fase 1). Sprites do Mau Egípcio e Ragdoll na UI.

**Mudanças da v0.4:** tema felino aplicado ao MVP — 6 traits (origens Rua/Selvagem/Burguês + classes Arranhadores/Bolas de Pelo/Caçadores) e 12 gatos (seção 3.4); nova categoria de efeito de trait: **economia de partida** (`incomePerRound`, Gatos Burgueses) — responde ao achado "juros fracos" da simulação; roadmap de conteúdo em levas (seção 3.7). Design completo do tema em `docs/GDD-tema-gatos.md`.

**Mudanças da v0.3:** dano ao jogador recalibrado por simulação (base 2 → 0); regras de pool/loja detalhadas (renormalização de odds, devolução na venda/eliminação); venda de unidade fundida especificada; desempate de eliminações simultâneas; pareamento round-robin especificado (método do círculo, fantasma alternado); gestos de UX consolidados (compra-sobre-cópia funde; timer de preparação com botão pular).

**Mudanças da v0.2:** grid quadrado → hexagonal; economia ganhou juros leves; tamanho do banco explicitado como parâmetro configurável; trait econômico anotado como candidato à v0.2 de conteúdo.

---

## 1. Visão geral

Autobattler simplificado para browser e mobile, no espírito do Merge Tactics (Supercell): partidas de 4 jogadores com 5 a 8 minutos de duração, decisões rápidas e combate automático legível. A profundidade vem de três eixos — economia, composição de traits e posicionamento — e não de volume de conteúdo.

**Pilares de design:**

1. **Partida curta e completa** — toda partida termina em menos de 10 minutos, sem estado persistente entre partidas no MVP.
2. **Toda decisão cabe num polegar** — interface touch-first; comprar, vender, posicionar e fundir são todos gestos de arrastar.
3. **Combate como consequência, não como habilidade** — o jogador vence na fase de preparação; a batalha só revela o resultado.

**Plataformas:** web responsiva (PWA). Empacotamento nativo (Capacitor) fica para depois da validação.

---

## 2. Core loop

Cada partida é uma sequência de rodadas com duas fases:

**Fase de Preparação (30s):** o jogador recebe renda, compra unidades na loja, posiciona no tabuleiro, funde cópias idênticas e vende o que não quer.

**Fase de Batalha (até 40s):** os tabuleiros dos dois jogadores pareados se enfrentam automaticamente. O perdedor perde HP proporcional às unidades inimigas sobreviventes. Nos últimos 10 segundos ("Frenesi"), todas as unidades atacam 2× mais rápido para evitar empates por timeout.

O ciclo repete até restar um jogador vivo. Duração alvo: 8 a 12 rodadas.

---

## 3. Decisões de fundação (travadas)

### 3.1 Grid

Grid **hexagonal**, 5 colunas × 8 linhas em layout offset (4 linhas por jogador), uma unidade por célula. No código, o grid usa **coordenadas axiais** (referência: Red Blob Games), o que reduz vizinhança e distância a duas funções simples. Todo o `/core` acessa o tabuleiro por uma interface `Grid { vizinhos(cel), distancia(a, b) }` — o resto da simulação (targeting, movimento, alcance) é agnóstico à topologia.

Hex foi escolhido em vez de quadrado porque os 6 vizinhos equidistantes eliminam o problema das diagonais (movimento mais orgânico, alcances consistentes), pelo mesmo motivo que TFT e Merge Tactics usam hex. O custo extra fica concentrado na UI da Fase 2 (renderização das células e hit-testing do drag-and-drop).

**Limite de unidades em campo:** começa em 3 e aumenta +1 nas rodadas 3, 5 e 7 (máximo 6). **Banco:** 4 slots no início — valor definido em `config.json` e tratado como knob de playtest, sem custo de refatoração para mudar. Banco pequeno é decisão de design (cria tensão entre segurar cópias para fusão ou vender), mas o número exato será calibrado jogando.

**Auto-preenchimento do campo (v0.4):** ao iniciar a batalha, se o jogador tem menos unidades em campo do que o limite e ainda há unidades no banco, unidades **aleatórias** do banco sobem para completar o campo (rede de segurança contra ir à luta com espaço vazio). Posição por alcance: melee na frente, ranged no fundo, colunas do centro para a borda. Aleatoriedade via o RNG seedado do match (determinístico). Para os bots é inócuo — eles já preenchem o campo com os melhores; na prática só cobre o esquecimento do humano.

### 3.2 Fusão

Fusão de **2 cópias idênticas** do mesmo nível: 1★ + 1★ = 2★; 2★ + 2★ = 3★. Teto no MVP: 3★. Cada estrela multiplica HP e ATK por **1,8**.

**Auto-fusão na compra (v0.4, estilo TFT)** — decisão revista: comprar uma unidade que já tem uma cópia idêntica de mesmo nível **funde automaticamente**, cascateando (1★+1★→2★ que, com um 2★ já em posse, vira 3★). A unidade comprada nunca ocupa o banco quando funde, então a **compra não é bloqueada por banco/campo cheios** desde que complete uma fusão — a cópia existente sobe de estrela onde estiver (mantém a posição no tabuleiro). Só há erro de "banco cheio" quando a compra não completa fusão e não há vaga. A v0.3 previa fusão manual arrastando cópia sobre cópia; o gesto manual (`Match.merge`) permanece disponível, mas com auto-fusão ele raramente é necessário. Motivo da mudança: com espaço cheio, perder a oportunidade de fusão por falta de slot era frustrante; o comportamento TFT é mais fluido no mobile.

### 3.3 Economia

Recurso único: **Elixir**.

| Regra | Valor |
|---|---|
| Renda por rodada | 4 (fixa, sem bônus de vitória/streak) |
| Juros leves | +1 elixir por cada 5 guardados ao fim da rodada, teto de +2 (renda máx. 6) |
| Elixir inicial (rodada 1) | 5 |
| Venda de unidade | devolve o custo total investido − 1, com piso de 1 (`sellMinRefund`) — custo 1 · 1★ renderia 0, o piso a mantém em 1 |
| Reroll da loja | 1 elixir |
| Loja | 3 ofertas, atualiza automaticamente a cada rodada |

Sem streaks (aceleram snowball em partidas de 10 HP). Os juros leves criam a decisão "gasto agora ou poupo?" sem a matriz econômica completa do TFT; o teto de +2 impede que poupar domine como estratégia. Se as partidas esticarem no playtest por causa da renda extra, o ajuste compensatório é no dano ao jogador (seção 3.6), não na economia.

**Pool compartilhado:** todos os 4 jogadores compram do mesmo pool finito. Cópias no pool por unidade: custo 1 → 10, custo 2 → 8, custo 3 → 6, custo 4 → 4.

Regras do pool (v0.3, conforme implementação):

- O sorteio da loja **não reserva** cópias — só a compra remove do pool; duas ofertas simultâneas podem apontar para a última cópia (a validação acontece na compra).
- Se um custo sorteável não tem nenhuma unidade com estoque, suas odds são **renormalizadas** entre os custos disponíveis; pool inteiro vazio produz slot vazio.
- **Venda** devolve as cópias investidas ao pool (1★ = 1, 2★ = 2, 3★ = 4) e rende `custo × cópias − 1` de elixir.
- **Jogador eliminado** devolve todas as suas unidades (banco + campo) ao pool.

**Probabilidades da loja por rodada (custo 1/2/3/4):**

| Rodadas | Odds |
|---|---|
| 1–2 | 80 / 20 / 0 / 0 |
| 3–4 | 55 / 30 / 15 / 0 |
| 5–6 | 40 / 35 / 20 / 5 |
| 7+ | 30 / 35 / 25 / 10 |

### 3.4 Conteúdo do MVP

**12 unidades e 6 traits.** Cada unidade tem exatamente 2 traits; cada trait tem exatamente 4 membros. Thresholds de ativação: **2 e 4** unidades distintas do trait em campo.

**Sem habilidades ativas no MVP (v0.1).** Toda a profundidade vem de atributos, traits e posicionamento. Habilidades por unidade entram na v0.2, depois que o core loop estiver validado.

#### Traits (v0.5 — tema Gatos, levas 1 e 2)

Estrutura do tema: cada unidade tem **1 Origem + 1 Classe** (`docs/GDD-tema-gatos.md`). Origens Rua/Selvagem/Burguês/**Místico** + classes Arranhador/Bola de Pelo/Caçador/**Dorminhoco** (matriz 4×4). Os nomes de exibição dos traits são no **singular** (`data/traits.json`, ex.: "Gato de Rua", "Arranhador") — a prosa deste doc usa o plural quando fala dos portadores.

| Trait | 2 unidades | 4 unidades | Implementação |
|---|---|---|---|
| Gato de Rua (origem) | +15% roubo de vida | +30% | cura = dano causado × X |
| Gato Selvagem (origem) | +25% vel. de ataque | +28% | multiplicador de attack speed |
| Gato Burguês (origem) | +1 elixir/rodada | +2 elixir/rodada | efeito de economia de partida |
| Gato Místico (origem) | escudo inicial 20% do HP | escudo 30% do HP | HP temporário no início (v0.5) |
| Arranhador (classe) | spawnam na retaguarda inimiga | idem + 25% dano | teleporte no início da batalha |
| Bola de Pelo (classe) | +20% HP máx | +28% HP máx | multiplicador de HP |
| Caçador (classe) | +15% dano | +30% dano | multiplicador de dano causado |
| Dorminhoco (classe) | dormem 3s e acordam +25% atk/vel. | +40% | **estado de sono no motor (v0.5)** |

**Dorminhocos (v0.5):** os portadores começam a batalha dormindo por `battle` ticks (config, ~3s) — não atacam nem se movem e recebem só `sleepDamageTakenMult` do dano (config 0.35). Ao acordar, ATK e vel. de ataque são multiplicados por `wakeMult`. Cria decisão de posicionamento (proteger o Dorminhoco até acordar). Determinístico.

Os números desta tabela são referência da calibração em curso — a fonte de verdade é `data/traits.json` (validação contínua via `npm run balance`).

**Achado de balanceamento (leva 1):** os thresholds ✓4 de Bolas de Pelo (62%) e Gatos Selvagens (60%) ficam no limite do critério de winrate isolado. A investigação mostrou que o excesso é **viés composicional**, não do bônus: um controle — Gatos Burgueses ✓4, cujo efeito (elixir) é nulo em batalha isolada — pontua só 42%, enquanto Bolas de Pelo/Selvagens obrigam Chibiu (custo 4, maior tanque) e outras unidades caras em campo. Reduzir os bônus de +35% para +28% derrubou o winrate em apenas ~2 pp, confirmando a origem estrutural; cortar mais igualaria ✓4 a ✓2 e mataria o breakpoint. Fica como está até o redesenho do elenco (o membro custo-4 compartilhado é a alavanca real).

Todos os efeitos são multiplicadores de atributo, eventos de início de batalha **ou efeitos de economia de partida** (v0.4: aplicados na virada de rodada aos portadores em campo — ex.: Gatos Burgueses) — nada exige lógica de habilidade em tempo real, mantendo a simulação simples.

#### Unidades (atributos 1★, v0.5 — os 16 gatos, matriz 4×4)

| Unidade | Custo | Origem/Classe | HP | ATK | Vel. atq (atq/s) | Alcance |
|---|---|---|---|---|---|---|
| Caramelo | 1 | Rua/Arranhador | 500 | 55 | 1,0 | 1 |
| Frajolinha | 1 | Rua/Bola de Pelo | 700 | 40 | 0,7 | 1 |
| Zé Matin | 1 | Selvagem/Arranhador | 420 | 45 | 1,2 | 1 |
| Pinsher Felino | 1 | Burguês/Arranhador | 450 | 50 | 1,0 | 1 |
| Telhudo | 2 | Rua/Caçador | 500 | 60 | 0,9 | 3 |
| Bengal | 2 | Selvagem/Caçador | 550 | 70 | 0,85 | 3 |
| Siamês | 2 | Burguês/Caçador | 550 | 65 | 0,85 | 3 |
| Sombra | 2 | Místico/Arranhador | 560 | 72 | 0,95 | 1 |
| Persa | 3 | Burguês/Bola de Pelo | 1400 | 60 | 0,6 | 1 |
| Savannah | 3 | Selvagem/Dorminhoco | 750 | 95 | 1,0 | 1 |
| Neko | 3 | Burguês/Dorminhoco | 700 | 85 | 0,9 | 3 |
| Fantasma | 3 | Místico/Bola de Pelo | 1350 | 58 | 0,6 | 1 |
| Ragdoll | 3 | Místico/Dorminhoco | 950 | 85 | 0,85 | 1 |
| Chibiu | 4 | Selvagem/Bola de Pelo | 1600 | 110 | 0,8 | 1 |
| Jerred | 4 | Rua/Dorminhoco | 1750 | 100 | 0,8 | 1 |
| Najia | 4 | Místico/Caçador | 800 | 100 | 0,9 | 3 |

Matriz 4×4 — cada célula Origem×Classe é um gato único, fechando 4 membros por trait sem duplicatas. Os nomes são display-only (`data/units.json`); os `id` são a chave estável. Achado de calibração da leva 2: os traits novos ✓4 puxam winrate isolado alto (Dorminhoco ~77%) por **viés composicional** — seus membros são caros (3×c3 + 1×c4); o ✓2, caso comum, fica saudável (~57%). Mesma dinâmica documentada na leva 1.

#### Roadmap de conteúdo (3.7)

- **Leva 2 — ✅ implementada (parcial)**: origem Místico (escudo) + classe Dorminhoco (sono) no jogo. Faltam da leva 2 original: origem **Internet** (evento aleatório no início — usa o `seed` reservado de `BattleSetup`) e classe **Curioso** (derruba objeto: dano/atordoamento). Sprite do Gatinho Laranja já pronto para o Internet.
- **v0.2 de conteúdo (habilidades)**: mana/habilidades ativas (Miadores, bênção de Bastet), Gatos Pretos (crítico/esquiva), Apartamento (território — requer redesenho: melee abandona o hex inicial ao perseguir), lendárias custo 5 (Schrödinger, O Laranja, Bastet, Dom Bigodes), mecânicas assinatura completas (sete vidas, zoomies, bola de pelo ao morrer, sangramento).
- **Sistemas futuros**: itens (Catnip), Caixas de Papelão.

### 3.5 IA de combate

Regras mínimas, determinísticas:

1. **Alvo:** inimigo vivo mais próximo (distância hexagonal via `Grid.distancia`); desempate por menor índice de unidade.
2. **Movimento:** se o alvo está fora de alcance, move 1 célula na direção dele a cada intervalo de movimento (0,5s), escolhendo entre os 6 vizinhos o que minimiza a distância ao alvo; se ocupado, tenta o segundo melhor; se todos ocupados, espera.
3. **Ataque:** se o alvo está em alcance, ataca a cada `1 / velocidade` segundos. Dano = ATK do atacante × modificadores de trait.
4. **Sem** crítico, esquiva, colisão de projéteis ou empurrão no MVP.

### 3.6 Dano ao jogador e eliminação

HP inicial de cada jogador: **10**. Ao perder uma batalha: dano = **1 por unidade inimiga sobrevivente** (v0.3 — o dano base de 2 da v0.2 foi zerado após varredura de 300 partidas simuladas por candidato: com base 2 a mediana era 6 rodadas e só 2% das partidas atingiam o alvo de 8–12; com base 0 a mediana é 8 e 68% ficam no alvo, mantendo a proporcionalidade aos sobreviventes). Empate (timeout com unidades vivas dos dois lados após o Frenesi): ambos perdem 1 HP. HP ≤ 0 elimina o jogador; o último vivo vence. Colocação final: 1º a 4º.

**Eliminações simultâneas (v0.3):** processadas em bloco ao fim da rodada; entre mortos na mesma rodada, fica com a pior colocação quem tiver menor HP final, depois menor HP antes do dano, depois maior índice de jogador.

---

## 4. Estrutura da partida

- **4 jogadores por partida.** No MVP: 1 humano + 3 bots.
- **Pareamento (v0.3, conforme implementação):** round-robin pelo **método do círculo** sobre os vivos ordenados por índice, rotacionado pelo número da rodada — com 4 vivos, ninguém repete oponente antes de enfrentar os outros dois. Com 3 vivos, quem cai no "bye" enfrenta o **fantasma** (cópia do tabuleiro) de um dos outros dois, alternado por rodada; o fantasma nunca recebe dano de jogador. Com 2 vivos, enfrentam-se sempre.
- **Bots (v0.3 — perfis):** 4 perfis determinísticos, atribuídos por seed+jogador (os 3 bots de uma partida recebem perfis distintos); knobs em `config.bots`:
  - **guloso** — compra a mais cara que pode, prioriza pares, melee na frente / ranged atrás (o baseline do MVP);
  - **economista** — garante corpo em campo e depois poupa múltiplos de 5 pelos juros; libera tudo na rodada 5 ou com HP ≤ 5;
  - **rolador** — caça completadores de par com reroll (1/turno, piso de 5 elixir) para fundir cedo;
  - **colecionador** — pontua ofertas e escala o time pela cobertura de thresholds de trait.
  - Calibração por simulação (1000 partidas): 1º lugar 41,6% / 28% / 14% / 16% — rolador é o mais forte sem dominar (teto 45%). **Achados de design**: fusão (×1,8) domina o meta e os juros são fracos demais para sustentar o arquétipo econômico — considerar no redesign de conteúdo (candidatos: buff do teto de juros ou trait econômico da v0.2 de conteúdo).

---

## 5. Simulação (contrato técnico)

O motor de combate é um **módulo TypeScript puro, determinístico e headless**:

- **Tick fixo de 100ms** (10 ticks/s). Toda a lógica avança em ticks; a renderização interpola.
- **RNG com seed** (mulberry32 ou similar). Mesma seed + mesmo estado inicial = mesmo resultado, sempre. Nenhum `Math.random()` no core.
- **Entrada:** `BattleSetup { boardA, boardB, seed }` → **Saída:** lista de `BattleEvent` (moveu, atacou, curou, morreu) + `BattleResult { vencedor, sobreviventes }`.
- A UI consome os eventos e anima; nunca calcula regra. Isso garante testes em massa no Node, replays de graça e migração limpa para servidor autoritativo na fase multiplayer.

**Modelo de dados (data-driven, em `/data/*.json`):**

```typescript
Unit  { id, nome, custo, hp, atk, attackSpeed, alcance, traits: [TraitId, TraitId] }
Trait { id, nome, thresholds: [{ count: 2, efeito }, { count: 4, efeito }] }
GameState { players: Player[], rodada, fase, pool: Record<UnitId, number>, seed }
Player { id, hp, elixir, banco: UnitInstance[], board: (UnitInstance | null)[][] }
UnitInstance { unitId, estrelas, posicao? }
```

**Estrutura de pastas:**

```
/core     → simulação: grid, combate, economia, traits, bots (TS puro, zero dependências de UI)
/data     → units.json, traits.json, config.json (odds da loja, renda, juros, HP, slots do banco, limite de campo, dimensões do grid — todo número de balanceamento vive aqui)
/ui       → React: loja, banco, HUD, drag-and-drop, telas
/battle   → renderização da batalha (DOM/CSS animado no MVP; PixiJS se precisar)
/server   → Fase 4: servidor autoritativo (Colyseus / WebSockets)
```

**Stack:** React + TypeScript + Vite, DOM/CSS para a arena (transforms animados dão conta de um grid 5×8 com ~12 unidades), PWA para mobile. Next.js/Vercel entram quando houver backend (contas, matchmaking).

---

## 6. UX — tela única de partida

Layout vertical (mobile-first): barra superior com HP e avatar dos 4 jogadores → tabuleiro ao centro → banco (4 slots) → loja (3 ofertas + botão de reroll + elixir atual). Gestos: arrastar da loja para o banco/campo compra; arrastar cópia sobre cópia funde; arrastar para a loja vende. Durante a batalha, loja e banco continuam acessíveis (compras vão para o banco).

Decisões de UX da v0.3 (conforme implementação):

- **Comprar soltando sobre uma cópia idêntica funde direto** (compra + fusão num gesto); se a fusão for inválida, a unidade fica no banco e o motivo aparece num toast.
- **Timer de preparação** de 30s (`config.prep.seconds`) com o botão "Batalhar" pulando a espera; o timer zera a cada rodada.
- A batalha é resolvida instantaneamente pelo motor e a UI reproduz os eventos; durante o playback, a loja exibida já é a da rodada seguinte (compras vão para o banco, como especificado).
- Erros de validação nunca são pré-checados pela UI: a ação vai ao motor e a recusa vira toast — garante que a regra mora num lugar só.
- Jogador eliminado antes do fim: as rodadas restantes dos bots são resolvidas instantaneamente para fechar o pódio.

---

## 7. Roadmap

| Fase | Entrega | Critério de aceite | Status |
|---|---|---|---|
| 1. Sim headless | `/core` + `/data` rodando batalhas no Node | 1000 batalhas com mesma seed produzem resultado idêntico; testes de trait passando | ✅ concluída |
| 2. Protótipo jogável | UI React completa, partida vs 3 bots | Partida inteira jogável no celular, início ao fim, sem crash | ✅ concluída (13/07/2026) |
| 3. Balanceamento | script de simulação em massa | nenhuma unidade/trait com winrate isolado > 60% nos cenários de teste | próxima — `sweep-damage.ts` já é o embrião |
| 4. Multiplayer | Colyseus, salas de 4, servidor simula | 4 clientes reais completam uma partida sincronizada | — |
| 5. Meta | contas, progressão, "Rulers", cosméticos | fora do escopo deste documento | — |

**Fora do escopo do MVP:** habilidades ativas por unidade (v0.2), **trait econômico** estilo Goblin do Merge Tactics — ex. "Mercador: 2/4 em campo geram +1/+2 elixir por rodada" — candidato forte para a segunda leva de conteúdo (v0.2), itens/equipamentos, Modifiers por partida, Rulers, PvE/creeps, progressão entre partidas, monetização.

---

## 8. Questões em aberto

1. **Tema e direção de arte** — o MVP roda com placeholders (formas + ícones), mas o tema define nomes e identidade. Fantasia genérica, sci-fi, ou algo autoral?
2. **Nome do jogo** — "Merge Arena" é provisório.
3. **Tempo da fase de preparação** — 30s é o chute inicial; ajustar em playtest (Merge Tactics é mais rápido que TFT justamente aqui).
4. **Reroll** — manter a 1 elixir ou remover para simplificar ainda mais? Decidir em playtest.

---

## 9. Validação (perguntas do playtest da Fase 2)

O protótipo terá sucesso se, jogando contra bots: (a) a partida terminar em menos de 10 minutos; (b) existir mais de uma composição viável para vencer; (c) reposicionar unidades entre rodadas mudar visivelmente o resultado; (d) o jogador sentir vontade de jogar "só mais uma".

**Playtest inicial (13/07/2026, celular via rede local):** roda liso, sem crash — critério de aceite da Fase 2 atendido. Duração observada com o dano da v0.2 era curta (5–8 rodadas), o que motivou a recalibração da seção 3.6. Perguntas (b), (c) e (d) seguem abertas para playtests mais longos e para a Fase 3.
