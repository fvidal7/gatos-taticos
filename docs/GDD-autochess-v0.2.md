# GDD — Autochess (nome provisório: "Merge Arena")

**Versão:** 0.2 · **Data:** 12/07/2026 · **Status:** decisões de fundação travadas, aguardando validação por protótipo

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

### 3.2 Fusão

Fusão **manual de 2 cópias idênticas** do mesmo nível, arrastando uma sobre a outra: 1★ + 1★ = 2★; 2★ + 2★ = 3★. Teto no MVP: 3★. Cada estrela multiplica HP e ATK por **1,8**. A fusão manual (em vez do auto-merge de 3 cópias do TFT) é mais tátil no mobile e dá ao jogador a decisão de segurar cópias no banco.

### 3.3 Economia

Recurso único: **Elixir**.

| Regra | Valor |
|---|---|
| Renda por rodada | 4 (fixa, sem bônus de vitória/streak) |
| Juros leves | +1 elixir por cada 5 guardados ao fim da rodada, teto de +2 (renda máx. 6) |
| Elixir inicial (rodada 1) | 5 |
| Venda de unidade | devolve o custo total investido − 1 |
| Reroll da loja | 1 elixir |
| Loja | 3 ofertas, atualiza automaticamente a cada rodada |

Sem streaks (aceleram snowball em partidas de 10 HP). Os juros leves criam a decisão "gasto agora ou poupo?" sem a matriz econômica completa do TFT; o teto de +2 impede que poupar domine como estratégia. Se as partidas esticarem no playtest por causa da renda extra, o ajuste compensatório é no dano ao jogador (seção 3.6), não na economia.

**Pool compartilhado:** todos os 4 jogadores compram do mesmo pool finito. Cópias no pool por unidade: custo 1 → 10, custo 2 → 8, custo 3 → 6, custo 4 → 4.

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

#### Traits

| Trait | 2 unidades | 4 unidades | Implementação |
|---|---|---|---|
| Protetor | −20% dano recebido | −35% dano recebido | multiplicador de dano recebido |
| Bruto | +20% HP máx | +40% HP máx | multiplicador de HP na montagem |
| Caçador | +25% vel. de ataque | +50% vel. de ataque | multiplicador de attack speed |
| Assassino | spawnam na retaguarda inimiga | idem + 25% dano | teleporte no início da batalha |
| Místico | escudo inicial de 20% do HP | escudo de 40% do HP | HP temporário no início |
| Vampírico | 15% de roubo de vida | 30% de roubo de vida | cura = dano causado × X |

Todos os efeitos são multiplicadores de atributo ou eventos de início de batalha — nada exige lógica de habilidade em tempo real, mantendo a simulação simples.

#### Unidades (atributos 1★)

| Unidade | Custo | Traits | HP | ATK | Vel. atq (atq/s) | Alcance |
|---|---|---|---|---|---|---|
| Recruta | 1 | Protetor, Bruto | 700 | 40 | 0,7 | 1 |
| Arqueira | 1 | Caçador, Místico | 450 | 50 | 0,9 | 3 |
| Ladino | 1 | Assassino, Caçador | 500 | 55 | 1,0 | 1 |
| Morcego | 1 | Vampírico, Assassino | 420 | 45 | 1,2 | 1 |
| Guardião | 2 | Protetor, Místico | 950 | 50 | 0,65 | 1 |
| Lanceiro | 2 | Bruto, Caçador | 800 | 65 | 0,8 | 1 |
| Cultista | 2 | Vampírico, Místico | 550 | 65 | 0,85 | 3 |
| Sombra | 2 | Assassino, Místico | 600 | 75 | 0,95 | 1 |
| Colosso | 3 | Protetor, Bruto | 1400 | 60 | 0,6 | 1 |
| Berserker | 3 | Bruto, Caçador | 1000 | 90 | 0,95 | 1 |
| Espectro | 3 | Assassino, Vampírico | 750 | 95 | 1,0 | 1 |
| Lorde Carmesim | 4 | Protetor, Vampírico | 1600 | 110 | 0,8 | 1 |

Números iniciais para playtest — serão calibrados por simulação em massa na Fase 3. Nomes e tema visual são placeholders (ver seção 8, Questões em aberto).

### 3.5 IA de combate

Regras mínimas, determinísticas:

1. **Alvo:** inimigo vivo mais próximo (distância hexagonal via `Grid.distancia`); desempate por menor índice de unidade.
2. **Movimento:** se o alvo está fora de alcance, move 1 célula na direção dele a cada intervalo de movimento (0,5s), escolhendo entre os 6 vizinhos o que minimiza a distância ao alvo; se ocupado, tenta o segundo melhor; se todos ocupados, espera.
3. **Ataque:** se o alvo está em alcance, ataca a cada `1 / velocidade` segundos. Dano = ATK do atacante × modificadores de trait.
4. **Sem** crítico, esquiva, colisão de projéteis ou empurrão no MVP.

### 3.6 Dano ao jogador e eliminação

HP inicial de cada jogador: **10**. Ao perder uma batalha: dano = **2 + 1 por unidade inimiga sobrevivente**. Empate (timeout com unidades vivas dos dois lados após o Frenesi): ambos perdem 1 HP. HP ≤ 0 elimina o jogador; o último vivo vence. Colocação final: 1º a 4º.

---

## 4. Estrutura da partida

- **4 jogadores por partida.** No MVP: 1 humano + 3 bots.
- **Pareamento:** rotação round-robin entre os vivos. Com 3 vivos, o jogador sem par enfrenta o "fantasma" (cópia do tabuleiro) de um dos outros vivos, escolhido por rotação. Com 2 vivos, enfrentam-se sempre.
- **Bots do MVP:** estratégia gulosa — compram a unidade mais cara que podem, priorizam pares para fusão, posicionam melee na frente e ranged atrás. Suficiente para validar o loop; não precisam ser bons.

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

---

## 7. Roadmap

| Fase | Entrega | Critério de aceite |
|---|---|---|
| 1. Sim headless | `/core` + `/data` rodando batalhas no Node | 1000 batalhas com mesma seed produzem resultado idêntico; testes de trait passando |
| 2. Protótipo jogável | UI React completa, partida vs 3 bots | Partida inteira jogável no celular, início ao fim, sem crash |
| 3. Balanceamento | script de simulação em massa | nenhuma unidade/trait com winrate isolado > 60% nos cenários de teste |
| 4. Multiplayer | Colyseus, salas de 4, servidor simula | 4 clientes reais completam uma partida sincronizada |
| 5. Meta | contas, progressão, "Rulers", cosméticos | fora do escopo deste documento |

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
