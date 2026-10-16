# Gatos Táticos — Direção visual "quintal de dia"

Guia da reforma visual (out/2026). Referência de linguagem: Kanto Tactics
(einoow.com/kanto-tactics). Copiamos a **linguagem**, que é convenção do
gênero, e **nunca os assets**: o Kanto usa arte de terceiros, e nada dele
entra no repo.

Só a camada de apresentação muda (`src/ui`). Core, servidor, bots e balance
ficam intocados — regra nº 1.

## Decisões (Felipe, 14–15/10/2026)

| Tema | Decisão |
|---|---|
| Mundo | **Dia, no quintal**: céu claro com sol e nuvens, morros, árvores, cerca de madeira e gramado |
| Tabuleiro | **2.5D em CSS**, sem three.js. O Kanto usa 3D de verdade (three.js + react-three-fiber, ~260 KB gzip), mas o 2.5D chega perto, mantém o DnD por `elementsFromPoint` e não pesa no PWA |
| Piso | Canteiro de **grama** do lado do jogador e **terra batida** do lado inimigo (na batalha), com lateral de terra |
| Logo | **Plaquinha de coleira em forma de peixe** com "GATOS / TÁTICOS" gravado |
| Unidades | Os 16 PNGs atuais, **em pé** sobre o tabuleiro (sem a moeda do `UnitChip`) |
| Ícones, UI, cenário, efeitos | **Código** (CSS/SVG). O Gemini fica só com o que pede detalhe pintado |
| Animação | **Código**, ao vivo, sobre o PNG estático, presa ao relógio do replay |

**Histórico:** a primeira escolha foi **noite** (telhados, telha de barro e
ardósia). Ela foi implementada nas etapas 1 e 2, testada no celular e
**trocada por dia em 15/10/2026**. O preview de dia com grama e terra (o demo
da animação) ficou bem melhor. O nome do branch (`visual-noite`) ficou da
primeira escolha.

## Paleta e receita "gordinha"

O **mundo é claro** (céu, gramado, canteiro) e a **interface é azul-marinho**
por cima, como no gênero: é esse contraste que separa jogo e HUD. Os acentos
são quentes: ouro nas estrelas e na rodada, vermelho no Batalhar.

Tokens no `:root` de `src/ui/index.css`: `--ink`, `--panel`/`--panel-hi`,
`--accent` (ouro), `--rim`, `--lip`, `--text-ol`.

Toda peça interativa segue a mesma receita:

- **contorno escuro**: `border: 2px solid var(--ink)`;
- **realce interno**: `--rim` (aro claro de 1px + brilho no topo);
- **lábio sólido embaixo**: `0 4px 0 <cor escura do botão>`. O clique
  "afunda" o botão: `translateY(3px)` com o lábio caindo para 1px.

Os botões têm uma cor por papel:

- azul: ação comum;
- ouro (`.btn-battle`): ação principal fora da loja;
- vermelho: Batalhar;
- verde: grátis/pronto;
- roxo: online.

A fonte é **Fredoka** em tudo. Número sobre arte leva `text-shadow:
var(--text-ol)`.

## Ícones (`src/ui/icons/pixel.ts`)

- O pipeline é único, e é ele que garante a consistência:
  1. Cada ícone é uma **grade 16×16 de caracteres**, só com preenchimento, ou
     uma função que a gera por matemática.
  2. Ganha **contorno automático** de 1px (4-vizinhança).
  3. É centralizado em 18×18.
  4. Vira SVG `crispEdges` e um data URI cacheado (uma `<img>` por ícone).
- Paleta única (`PAL`). Grade desenhada à mão **nunca** traz contorno; `'k'`
  dentro dela é só detalhe interno (fechadura, pupila).
- Tamanhos em **múltiplos de 9** (18, 27, 36) caem em pixel inteiro em telas
  2×.
- O trait → ícone fica em `traitIcon()`. Ícone novo = grade nova + entrada no
  `ICONS`; `badIconRows()` acusa linha fora de 16 colunas.

## Tabuleiro 2.5D (`PrepBoard`)

- O `hexLayout(..., squash)` achata o plano na **projeção** (0,76). Os centros
  já saem achatados, então gatos, números e efeitos ficam em pé. Não use
  `transform: scaleY` no tabuleiro inteiro: isso amassa os números de dano.
- Cada hex é uma peça extrudada: o elemento é a **lateral** e o `::before` é a
  **face** (`--fh`, `--d` inline). As fileiras de baixo vêm depois no DOM e
  cobrem a lateral das de cima.
- O raio sai do **menor** entre os limites de largura e de altura. Só pela
  largura, em 360×640 a caixa encolhia como item flex e as peças vazavam por
  cima do banco.
- Ordem de pintura das unidades: `zIndex = 10 + row` (local; a fileira de baixo
  fica na frente).

## Densidade por altura de tela

**Teste no tamanho do celular de verdade, ~360×612**, que é a área útil do
navegador num Android comum: barra de endereço e de navegação comem ~25% da
tela. O 375×812 do preview no computador escondia o problema. Nele, banco e
loja somavam metade da altura do celular, e a batalha (8 fileiras) ficava com
hex de ~26 px.

- O tabuleiro fica com o que sobra, então é o **HUD que cede**. As variáveis
  `--bench-slot`, `--bench-fig`, `--card-portrait`, `--card-fig` e
  `--foot-icon` mudam em duas faixas: ≤780 px e ≤680 px.
- Modificador e traits dividem **uma linha**, e ela some na batalha. Em tela
  baixa os traits rolam para o lado em vez de quebrar.
- Resultado em 360×612: preparação com hex de 60 px e batalha com 42 px.

## Gato em pé (`UnitFigure`)

- A caixa é a **pegada no chão**. A arte (128%) sobe acima dela, com os pés na
  base.
- A **base** é uma elipse escura com aro na cor do custo: é a informação que a
  moeda carregava.
- A estrela também aparece no tamanho: 2★ fica com 138% e 3★ com 150%, mais
  brilho dourado.
- **Respiração** em CSS (amassa e estica de leve), desencontrada por
  `idleSeed` (uid). Fusão = pop da arte + anel que se abre no chão.

## O que é código e o que é Gemini

| Código | Gemini (pipeline de `art-prompts.md`) |
|---|---|
| UI, tabuleiro, efeitos, animação, ícones, logo, objetos simples | Arte pintada: cenário detalhado, e refazer os 3 sprites com "Z" desenhado (Ragdoll, Norueguês, Savannah) |

O cenário da partida (`ArenaBackdrop`) saiu em código: céu, sol, nuvens que
passeiam, morros, árvores, cerca e gramado são formas simples. Ele vira peça do
Gemini só se o playtest pedir mais detalhe.

## Carta da loja

A carta é uma janelinha do quintal, no **estilo carta de jogo**:

- **faixa no topo, na cor do custo** (1 cinza, 2 verde, 3 azul, 4 roxo; o
  dourado fica para o futuro custo 5), com o custo à esquerda e os traits (só
  ícones) à direita. A cor só reforça: o número segue no selo, para quem não
  distingue verde de cinza;
- o **gato grande** em pé numa ilhota de grama (o canteiro em miniatura), com
  o retrato livre — nada encosta nele;
- o nome na faixa de baixo.

A moldura interna leva a cor do custo, mas o fundo é o mesmo céu em toda
carta: tingido pelo custo, o cinza do custo 1 lia como "desabilitada". O
retrato tem a altura que a arte precisa para a orelha não passar por baixo da
faixa. A carta tem 160 px (142 px em tela baixa).

**Histórico (o Felipe escolheu):**

1. Gato pequeno e duas linhas de texto de trait, que pesavam mais que ele:
   reprovada.
2. Traits empilhados sobre o retrato: cobriam o rosto da maioria dos gatos.
3. Quatro opções comparadas lado a lado: (A) ícones na faixa do nome, que
   cortava nomes longos; (B) cantos de baixo, sobre a grama; (C) faixa de cima;
   (D) trilho lateral. **Ficou a C**, a mais limpa, mesmo custando ~28 px de
   altura do tabuleiro.
4. Faltava diferenciar o custo pela cor (só havia o aro fino). Foram
   comparados moldura grossa, faixa de cima colorida, céu por raridade e brilho
   em escala, cada um com uma carta de cada custo. **Ficou a faixa de cima
   colorida.**

## Logo e Home

- **Logo** (`components/Logo.tsx`): a coleira vermelha com costura atravessa a
  largura toda; a argola e a plaquinha de ouro em forma de peixe balançam
  juntas, presas no topo da argola. "GATOS / TÁTICOS" vem gravado no miolo do
  peixe, entre o olho e a cauda. SVG + CSS; o id do gradiente é único por
  instância.
- **Home**: o mesmo quintal da partida (`ArenaBackdrop`), não uma arte à parte.
  O logo fica no céu e o Persa fica em pé num hex extrudado do tabuleiro, no
  gramado. Em retrato o SVG escala pela altura, então o gramado começa a ~41%
  dela em qualquer celular, e o canteiro sempre cai na grama.
- O palco do mascote cabe na sobra de altura por `cqh` (container query).
  Quando o card online abre, ele encolhe sozinho, sem regra especial.
- Sozinha no gramado, a face verde do hex se confundia com a grama do fundo.
  Um fio claro em cima e um contorno escuro (filtro num invólucro, porque o
  `clip-path` cortaria a sombra) destacam a peça.

## Overlays, fichas e telas de apoio

Tudo é o **painel do HUD** (azul-marinho, receita gordinha) por cima do
quintal:

- **Overlays** (resumo da rodada, pódio): título numa placa de ouro presa na
  borda de cima do card. Uma linha por batalha (`[lado A] ⚔ [lado B]`, vencedor
  em ouro, dano com coração); pódio com medalhas 1º–4º (`.medal`, comum ao
  pódio e ao histórico).
- **Prêmio PvE**: a caixa de papelão é CSS. Ela cai, sacode, as abas abrem e o
  gato sai de dentro dela (fica espiando, com a frente da caixa na frente
  dele). Banco cheio = só poeira.
- **Fichas** (gato, trait, scout): a casca `.sheet` sobe de baixo, com alça e
  o quadradinho vermelho de fechar (`.btn-close`). O gato aparece na janelinha
  da carta da loja; o trait mostra os gatos dele em pé; o scout desenha o
  canteiro 2.5D do oponente em miniatura.
- **Lobby, esperas de rede e histórico**: o quintal atrás do card. O código da
  sala é grande e em ouro, porque é para ser lido em voz alta.
- Um componente para os dois modos: `RoundSummary`, `Podium` e `LootReveal`
  servem a partida offline e a online. O resumo online era uma cópia que tinha
  perdido o dano e o prêmio.
- O `UnitChip` (a moeda) saiu do jogo: toda unidade, em toda tela, é o gato em
  pé.

## Batalha e animação (`BattleView` + `battle/fx.ts`)

O tabuleiro inteiro fica em 2.5D, com a mesma geometria da preparação
(`board25.ts`): grama do meu lado e terra do inimigo. As peças são
desenhadas em ordem de **y de tela**, porque o espelhamento inverte a ordem
das fileiras globais. O z-index da unidade é `10 + y`.

Há duas camadas de animação:

- **Declarativa (React + CSS)**: o que se lê do replay num tick qualquer —
  posição (a viagem entre casas é transição de `left/top`), sono com os "z",
  atordoamento com as estrelinhas, números de dano, anel e nome de habilidade.
- **Imperativa (Web Animations, `fx.ts`)**: o que é instante.
  - Um **diretor** dispara cada efeito quando o playback cruza o evento,
    como os sons.
  - Investida e projétil são lançados **1 tick antes** do ataque, para o
    golpe chegar junto com o número.
  - Transform de corpo usa `composite: 'add'`, então pulo e tranco se somam.
  - As partículas usam espalhamento determinístico, sem `Math.random`.

Tudo segue o **relógio do replay**:

- **Velocidade**: o `playbackRate` de toda animação do tabuleiro, CSS e WAAPI,
  é ajustado a cada render.
- **Hit-stop**: no crítico (110 ms) e na eliminação (70 ms), congela o relógio
  e pausa as animações. Golpe normal não congela: são dezenas por batalha.
- **Tempo congelado é PAGO de volta**: o relógio corre até 30% mais rápido em
  seguida, então a duração total não muda. O servidor online dá ao replay uma
  janela fixa (maior batalha + 4 s, teto de 25 s) e corta o que passar dela.

**A batalha tem contexto de empilhamento próprio** (`isolation: isolate` no
`.battle-view`). Os z-index de dentro dela (gatos por y, números, o resultado em
300) ficam presos ali. Soltos, eles passavam por cima da caixa do prêmio e das
fichas (z 60), que abrem durante o playback.

**Verificação com o painel do browser oculto:** sem quadro renderizado, a
linha do tempo do documento e o `ResizeObserver` param. O replay até anda com
o rAF trocado por `MessageChannel`, mas as animações só avançam, e o tamanho só
atualiza, quando um screenshot força um quadro. Medir **depois** da captura.

Repertório de "marionete" sobre o PNG:

- pulo com squash & stretch e poeira na decolagem;
- antecipação → investida → tranco;
- flash branco;
- projétil em arco na cor do time;
- arranhão e tremida no crítico;
- morte com giro e "poof";
- "!" ao acordar;
- estrelinhas de atordoamento;
- pop dourado na ressurreição;
- partículas em pixel na cor do trait ao lançar habilidade.

Quadro a quadro está fora por enquanto: o Gemini não mantém consistência
entre quadros. Se o playtest pedir mais vida, o próximo passo barato é
**piscar**, com uma versão de olhos fechados feita *editando* o PNG atual.

## Etapas

1. **Preparação** (feita): tokens, ícones, canteiro 2.5D, gatos em pé, loja em
   cartas-retrato, banco com encaixes e cenário do quintal.
2. **Batalha** (feita): tabuleiro inteiro em 2.5D, com terra do lado inimigo,
   e a animação acima.
3. **Logo e demais telas** (feita): logo da plaquinha de peixe, Home de dia,
   overlays, fichas, scout, pódio, lobby e histórico. Nenhum emoji sobra na
   UI: tudo é ícone pixel (`icons/pixel.ts`, 32 ícones). Só a estrela ★ segue
   como texto, em ouro com contorno.
4. **Acabamento** (em parte feita, 16/10/2026):
   - feito: **cache offline** com sprites, ícones e fonte (antes o service
     worker só guardava js/css/html, e offline os gatos vinham quebrados);
     **Fredoka local** (`@fontsource-variable/fredoka`, só o subconjunto
     latino, ~30 KB); **online sob demanda** (o cliente de rede sai do JS
     inicial: 141 → 101 KB gzip); sprite que não carrega cai para as iniciais;
     **reduced-motion** também nos efeitos de corpo da batalha (pulo,
     investida, tranco e susto não andam; a morte só some);
   - falta: **Android fraco** — medir no aparelho antes de cortar efeito
     (contagem de partículas, respiração, `filter` nos flashes).
