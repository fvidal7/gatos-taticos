# GDD — Autochess (nome provisório: "Gatos Táticos"; antes "Merge Arena")

**Versão:** 0.21 · **Data:** 16/10/2026 · **Status:** Fases 1, 2 e 4 implementadas e validadas (o servidor de produção precisa ser republicado — ver v0.21); tema leva 2 aplicada (8 traits, 16 gatos); Fase 3 em andamento — matriz ALVO e as 8 habilidades **implementadas** (§3.10, passos 1–5; a mecânica mora no ✓2), teste 2 do §7 ainda reprovado (2,37×, piso no eixo econômico); perfil local implementado (§11)

> **Nota de manutenção (v0.18):** o cabeçalho e o changelog do topo estavam congelados na v0.12, enquanto o corpo já avançou até v0.17 (§3.8 modificadores v0.16, §3.9 R1 PvE v0.17, streak v0.13 em §3.3) — mudanças que entraram como conteúdo mas não ganharam bloco de changelog aqui. Esta v0.18 apenas retoma o cabeçalho e adiciona a §10; **não reconstruí retroativamente os blocos v0.13–v0.17** (a rastreabilidade deles está no `CLAUDE.md`). Reconciliar isso é um item de limpeza à parte.

**Mudanças da v0.21 — robustez do online e uma tela só (nenhuma regra de jogo mudou).** Uma revisão de qualidade, não de design; o que vale registrar aqui é o que mexe no contrato entre as partes:

1. **O core passou a validar o FORMATO do que chega do fio** (`parseAction`): o tipo TS não existe em runtime, e o `place` aceitava célula `NaN` (unidade que ninguém alcança — empate garantido), fracionária e string (dois gatos na mesma casa). Regra nº 1 de sempre: a validação nasce no core, não no servidor.
2. **Cliente e servidor conferem a versão na entrada da sala** (protocolo + impressão digital dos dados). Com versões diferentes os dois simulariam regras diferentes em silêncio — já aconteceu (§3.10.9). Consequência operacional: mudança no `/data` publica servidor e cliente juntos.
3. **Arrastar da loja para uma casa é UMA ação** (`buyAndPlace`): no online o uid da compra nasce no servidor, então o gesto do §6 só comprava. A compra vale mesmo que a casa não receba a unidade (limite, ocupada) — ela fica no banco e o motivo volta como aviso.
4. **Ritmo de quem não joga mais**: eliminado o último humano da sala, o resto (só bots) resolve sem preparação nem janela de replay, como o offline sempre fez — os eliminados vão direto ao pódio. Desconectado conta como plateia até a janela de reconexão expirar.
5. **Reconexão de verdade** (§10.7): o servidor já guardava o assento por 30 s, mas o cliente nunca voltava. Agora volta sozinho — inclusive no LOBBY, onde trocar de app para mandar o código derrubava o socket e perdia o lugar. O código da sala virou 4 letras sem I/O, para ler em voz alta.
6. **A janela de replay é informada ao cliente** (`msLeft` na mensagem de fase): a batalha que não caberia nela acelera, em vez de ser cortada no meio (~2% das batalhas a 1×, medido em 6.860 batalhas de bots).
7. **Sonda de economia (`npm run economy-probe`, nova) — o piso do teste 2 é, em boa parte, o INSTRUMENTO.** Medido em 3 seeds × 1.500 partidas, sem mudar regra nenhuma:

   | variante | economia (streaker) por seed | teste 2 |
   |---|---|---|
   | hoje (juros teto 2, streak 1/2/3) | 17,8 · 17,7 · 20,4% | 2,58 · 2,60 · 2,23× |
   | juros teto 3 | 18,5 · 17,8 · 20,8% | 2,46 · 2,59 · 2,21× |
   | streak +1 por degrau (2/3/4) | 20,9 · 16,9 · 18,2% | 2,20 · 2,86 · 2,69× |
   | streak só no topo (1/2/4) | 17,6 · 17,7 · 20,4% | 2,59 · 2,61 · 2,25× |
   | **[bot] streaker gasta tudo no spike (8 rerolls, era 3)** | **19,8 · 23,4 · 23,0%** | **2,25 · 1,84 · 1,90×** |
   | juros teto 3 + o mesmo bot | 21,1 · 23,1 · 23,8% | 2,08 · 1,87 · 1,90× |

   As alavancas de REGRA quase não movem o eixo: o streak mais forte engorda também quem vence em sequência (o trait sobe para 48–49%) e piora a razão em 2 das 3 seeds. O motivo apareceu num teste pareado: subir o teto de juros muda o elixir em 75% das partidas e a colocação em **nenhuma** (100 de 100) — **os bots não convertem renda extra em força**, porque o reroll por turno é travado (1 a 3) e o elixir fica parado. Soltar o spike do streaker (knob de bot) sobe a economia em +2,0 a +5,7 pp e o teste 2 passa em 2 das 3 seeds. Outra constatação de instrumento: o spike pela rodada (R6) nunca morde — o streaker dispara sempre antes, por HP ≤ 5 (a variante "spike na R7" sai idêntica, dígito a dígito). É a 6ª armadilha de novo, no eixo econômico: antes de mexer em número de economia, decidir se a régua do eixo passa a ser o streaker que gasta tudo (muda a medida, não o jogo). **Em aberto para o Felipe.** Junto com o desempate de trait (+0,6 a +1,4 pp, medido na mesma revisão), o eixo chegaria perto de 24%.

**Achado de operação (16/10/2026):** a URL do servidor em `.env.production` responde "Application not found" na Railway — o "Jogar online" de produção está fora do ar até o servidor ser republicado.

**Mudanças da v0.20 — persistência entre partidas: a CAMADA 1 (perfil local) está no ar.** Nenhuma regra de jogo mudou; o jogo passou a lembrar do jogador. O desenho inteiro está na **§11**; em uma frase: **o que persiste hoje é estatística descritiva no device, e rating fica reservado ao servidor.** A decisão que faz a sequência valer a pena é a §10.7 — como a conta real da Fase 5 herda o **mesmo `accountId`**, as partidas gravadas hoje já pertencem à conta de amanhã, e o "merge no primeiro login" é upload, não reconciliação de identidade.

**Mudanças da v0.19 — o instrumento tinha uma 4ª armadilha, e com ela consertada o diagnóstico da Fase 3 MUDA.** Nenhuma regra de jogo foi alterada nesta versão; mudou o que sabemos sobre elas.

1. **A 4ª armadilha de método: seed-base sem passo.** Todo CLI de medição varria `i` de 0 a N−1 somando à seed-base crua (`createMatch(SEED_BASE + const + i)`). Duas bases consecutivas compartilham portanto **N−1 das N amostras**: rodar "5 seeds × 1500" media a MESMA amostra cinco vezes, com 4 partidas novas — e a coincidência entre "seeds" se lia como robustez. Corrigido em `src/cli/seeds.ts` (`SEED_STRIDE = 10_000_000`), usado por `balance`, `ablation`, `trait-tolerance`, `redesign-probe` e `capstone-probe`. Tem a mesma forma das outras três: o instrumento parecia saudável enquanto media a coisa errada.

2. **Re-medição (3 seeds de fato independentes × 1500 partidas / 2000 pares).** Duas afirmações centrais deste documento não sobrevivem:

   | | novo (3 seeds) | documentado antes |
   |---|---|---|
   | flex 1º | **43,6%** | 38,3% |
   | rolador 1º | **37,9%** | 34,1% |
   | guloso 1º | **22,7%** | 25,5% |
   | streaker 1º | **19,9%** | ~20% (confirmado) |
   | economista 1º | **16,1%** | 14,6% |
   | colecionador 1º | **9,5%** | 12,3% |
   | fusão 1★→2★ (causal) | **+8,8 a +9,2 pp** | +11,7 pp |
   | trait ✓3 mediano (causal) | **+10,3 a +11,8 pp** | +9,4 pp |

   - **O teste 2 do §7 está PIOR do que se registrava:** o spread flex/colecionador era 3,1× e é **4,6×**.
   - **"Uma fusão vale mais que um trait inteiro" (achado central da v0.7) CAI.** Nas três seeds, o ✓3 mediano supera a fusão 1★→2★. Depois do buff da v0.11, **a magnitude do bônus de trait já é suficiente** — o eixo continua morto por outro motivo.

3. **Etapa 0 — a sonda do capstone (`npm run capstone-probe`, novo).** O `balance` não podia responder se um ✓4 seria alcançável: só o colecionador tenta traits, e ele espalha cobertura em vez de comprometer com um. A sonda põe um **caçador de capstone** (comprometido com UM trait desde a R1) no assento 0, com o controle correto — *o mesmo bot com o compromisso desligado*, mesmos knobs de reroll, mesmas seeds (comparar com o flex do assento 1 mediria o assento). O controle reproduz o flex (30,8% vs 30,5%), o que valida a régua. Resultado em 3 seeds:

   | | seed 1 | seed 2 | seed 3 |
   |---|---|---|---|
   | ✓4 alcançado, gasto normal | 3,8% | 3,6% | 3,4% |
   | ✓4 alcançado, rolando atrás dele | 19,9% | 18,6% | 18,3% |
   | preço de comprometer, gasto normal | −9,0 pp | −8,6 pp | −8,0 pp |
   | preço de comprometer, rolando | **+8,9 pp** | **+5,5 pp** | **+8,1 pp** |

4. **O diagnóstico novo: o gargalo é o CUSTO DE MONTAGEM, não a magnitude.** Decompondo com o controle isolado: rolar **sem** comprometer vale ~0 (30,3% vs 30,8%); comprometer **sem** rolar custa −8 a −9 pp; os dois **juntos** pagam +5,5 a +8,9 pp. É uma conjunção — mesma forma do achado da v0.10, num eixo que este documento ainda não nomeava: **consistência de montagem**. E ela concilia o que parecia contradição: a ablação (+10,4 pp no ✓3) mede o mesmo tabuleiro com e sem o bônus, ou seja, **não cobra o preço de montar aquele tabuleiro**. O bônus é maior que uma fusão; o preço de montagem come o bônus inteiro e mais um pouco.

5. **A prova do custo de montagem: a ativação do ✓3 é função monotônica da soma de custos dos membros.**

   | trait | membros (custo) | soma | ativação ✓3 |
   |---|---|---|---|
   | Arranhador | 1+2+3+2 | 8 | 21,2% |
   | Gato de Rua | 1+1+2+4 | 8 | 15,2% |
   | Caçador | 2+1+2+4 | 9 | 15,0% |
   | Gato Burguês | 3+3+2+1 | 9 | 9,4% |
   | Gato Selvagem | 2+4+1+3 | 10 | 6,5% |
   | Bola de Pelo | 1+4+3+3 | 11 | 2,1% |
   | Dorminhoco | 4+3+1+3 | 11 | 2,2% |
   | Gato Místico | 2+3+4+3 | 12 | 2,6% |

   Não é o efeito de cada trait que decide quem é jogado — é o preço da entrada. Metade do elenco de traits é inalcançável por construção.

6. **Descartadas nesta versão, com número:** **limite de campo 7** no late game (sobe o ✓4 de 3,8% para 5,4% e deixa o preço igual ou pior — alavanca fraca); e a **forma "3 distintas + 1 fundida"** como capstone (31,3% contra 33,0% do ✓3 puro: quem tem ✓3 já tem uma fundida em quase todos os casos, então ela não pede nada a mais). O lado bom desta última: trait e fusão **já convivem** hoje, então a premissa de que "num campo de 6 as duas são excludentes" (§8) é mais fraca do que este documento assumia.

7. **O conserto proposto (§3.10, PROPOSTA — nada implementado):** **✓4 = habilidade** (a forma travada no §8 decisão 0, mantida) **+ matriz ALVO de custos** — seis movimentos que preservam a distribuição do elenco e derrubam a amplitude de custo de trait de 8–12 para 9–10, tornando os quatro traits caros colecionáveis. A matriz entra por uma **razão nova** (atingibilidade do capstone), não pela razão que a v0.12 descartou (equidade, que não movia o meta).

**Mudanças da v0.18 — modelo de IDENTIDADE proposto como a costura da Fase 4 (§10), ainda não implementado.** Decisão de arquitetura ao abrir o multiplayer: **nem sala-por-seed pura (descartável) nem contas-completas-antes-de-testar (front-loada o risco errado)**. Separam-se três coisas hoje tratadas como uma — **netcode** (risco alto, independe de identidade), **identidade** (risco baixo, problema resolvido) e **social/cosmético** (depende de identidade). O conserto: **desenhar a costura de identidade agora (Fase 4) e implementá-la com convidado (guest), adiando contas reais (Fase 5)**. O netcode nunca vê "conta" — vê um `accountId` opaco + `displayName`; o assento (0–3) é por-partida, nunca identidade. Assim v1 (convidado) e v2 (conta real) compartilham sala/matchmaking/batalha idênticos, e cosmético/amigo já penduram no `accountId` que existe desde o dia 1 — sem construir nada descartável e sem o passivo (LGPD/senha) de guardar credencial num jogo pré-alpha. Nada de código; §10 é proposta aguardando aprovação, conforme a regra "mudança de design passa pelo GDD".

**Mudanças da v0.12 — a matriz de custos foi construída, medida e DESCARTADA (corrige a v0.11).** A v0.11 promoveu a matriz a "próximo tempo confirmado" porque ela derruba o swing do Dorminhoco (65% → 57%). Mas isso olhou só um lado. Construída de fato (8 movimentos + stats reescalados por mediana, `redesign-probe --preview`) e medida sobre o buff aplicado, ela **mata o "comprometer paga"** — o ganho central da v0.11:

- **Matriz + buff cirúrgico** (o aplicado): comprometer deixa de pagar (bot-λ cai com λ nas 2 seeds; colecionador 12% → 9,8%). A matriz consertou o swing e desfez a conquista.
- **Matriz + buff FORTE** (cirúrgico ×2,5, para tentar compensar): o **pior dos dois** — o swing volta (Dorminhoco 66%, Selvagem 65%) **e** comprometer *ainda* não paga. Nenhuma magnitude abre janela: buff fraco não paga, buff forte é swingy e mesmo assim não paga.
- **Por quê (fundamental, não tuning):** a matriz espalha os membros de cada trait por {1,2,3,4}, então ativar um ✓3 passa a exigir um conjunto específico *cruzando custos* — um desvio maior do tabuleiro ótimo-por-valor, logo comprometer custa mais e rende menos. A equidade da matriz serve ao **colhedor de graça** (flex), não ao comprometido. Matriz e comprometer-via-stat estão em tensão fundamental.
- **Consequência:** a matriz **não** é o próximo tempo. Seu único ganho limpo (desmanchar o swing de custo-de-membro do Dorminhoco) é obtível por um movimento **alvo** (espalhar só os membros do Dorminhoco), muito menor que a equalização inteira, se quisermos pagar por aquele stomp raro (0,8%). O caminho para o 2º arquétipo volta a ser o **✓4 = habilidade** (§8 decisão 0): a habilidade dá ao comprometimento um payoff que **não** é stat (não alimenta o flex nem escala com swing). A matriz fica **caracterizada e pronta** (reescalonamento validado) caso um redesign futuro a justifique por outra razão.

**Mudanças da v0.11 — o conserto da decisão 0 foi APLICADO (`data/traits.json`).** Primeira mudança de balanceamento real da Fase 3, não mais experimento revertido:

- **Thresholds 2/4 → 2/3** nos oito traits (comprometer com 3 distintas deixa 3 slots para fundir num campo de 6). **✓2 intacto** de propósito — é o splash grátis, não quero fortalecer o flex; o buff vai só no ✓3, a recompensa de comprometer.
- **Buff do ✓3 tunado por efeito** (não em bloco): combate ~×2,0 (Caçador +60% dano, Bola de Pelo +55% HP), condicionais/defensivos contidos (Rua/Místico ~×1,5 → 45%), renda intocada (o threshold já facilita). **Selvagem e Dorminhoco cortados** depois que o `balance` os marcou >60% (Selvagem +40%, Dorminhoco +30% no despertar — abaixo do original, porque agora o pack está buffado).
- **Resultado medido:** comprometer moderadamente **passa a pagar** (bot-λ +3 pp em λ0,5, 2 seeds; no baseline qualquer comprometimento *piorava*). Efeito causal do ✓3 mediano = **+9,4 pp**, tier-fusão (+10,9). Ativação: **7 → 1** breakpoint morto. Nenhuma unidade >60% isolado; pacing/economia/HP intactos (só mudaram números de trait). Testes que fixavam valor viraram calibração-livre (leem do `traits.json`).
- **Efeito modesto, de propósito:** cria o *primeiro* eixo saudável (vale inclinar-se para trait), não o *segundo* arquétipo (comp dedicada co-igual à fusão) — colecionador ~12%, ainda abaixo dos bots de fusão. Ir além = matriz de custos + o capstone **✓4 = habilidade** (RESERVADO na decisão 0 §8: forma travada — thresholds 2/3/4, os 4 membros disparam uma habilidade, não um stat; construído junto com o sistema de habilidades, depois da matriz).
- **Swing residual = custo dos membros, não o efeito, e a matriz é a prova.** Dois traits ficam >60% observacional (Dorminhoco 65%, Selvagem 62%), mas a ablação mostra causal saudável (Selvagem +8,7 pp, na mediana). O Dorminhoco fica em 65% mesmo com o wake **abaixo do original** porque seus 4 membros são todos c3–c4 (3 distintos = 3 unidades caras — a armadilha observacional §3.4). **Medido: a matriz equalizada derruba o Dorminhoco ✓3 de 65% → 57%** sem tocar no trait, espalhando Savannah→c1 e Neko→c2. *(Isso pareceu promover a matriz a próximo tempo — mas a v0.12 a testou pelo outro lado e DESCARTOU: ela mata o "comprometer paga". Ver topo.)*

**Mudanças da v0.10 — o conserto é uma CONJUNÇÃO, e corrige a v0.9.** A v0.9 concluiu "estrutural, não calibração" porque magnitude sozinha e esforço sozinho falharam. Faltava testar as duas alavancas *juntas*, e a matriz de custos com stats reescalados — feito agora em `npm run redesign-probe` (4+2 condições em memória, revertível). O quadro completo (2 seed-bases × 1500 partidas):

| condição | colecionador 1º% | comprometer (bot-λ com λ↑) | breakpoints mortos |
|---|---|---|---|
| baseline (2/4) | 11,3% | **cai** (26→25) | 7 de 16 |
| ✓3 (2/3) | 10–12% | **cai** (31→30) | 1 |
| matriz equalizada | 9,0% | cai | 8 (pior) |
| ✓3 + matriz | 9,7% | cai | 0 |
| **✓3 + buff ×2,5** | **13–14%** | **SOBE** (28→31) | 1 |
| ✓3 + buff + matriz | 11,0% | sobe/estável | 0 |

Três leituras:

1. **Atingibilidade sozinha não revive o eixo.** ✓3 ressuscita a ativação (7 → 1 morto; com a matriz, 0), confirmando a v0.7 agora com o instrumento sem viés — mas o colecionador **cai** e comprometer continua não pagando. Tornar o breakpoint alcançável não basta se o bônus não vale o que se abre mão.

2. **A matriz de custos é ORTOGONAL ao meta.** Equalizada (com stats reescalados por mediana de tier — mover só o custo contaminaria) ela não move o colecionador e não paga comprometer; sozinha até piora a ativação (✓4 uniformemente caro). Seu papel é **equidade/uniformidade** entre traits, não reviver o eixo — e não acrescenta nada por cima do ✓3+buff.

3. **A conjunção ✓3 + buff é a célula que funciona.** É a **primeira** condição em que comprometer **paga**: o bot-λ *sobe* com λ (28→31%) em vez de cair, e o colecionador é o melhor de todas (13–14%). Nem a magnitude sozinha (v0.9: ✓4 forte mas inatingível) nem a atingibilidade sozinha (✓3 alcançável mas fraco) bastaram; as duas juntas, sim. **Existe um caminho de tuning** — não é obrigatório construir um sistema de habilidades.

**Ressalva de tamanho (honestidade):** a revivência é **modesta**. Traits saíram de "punidos" para "levemente recompensados na margem"; uma comp de trait *dedicada* (colecionador 14%) ainda perde para os bots de fusão (flex 39%, rolador 34%). ✓3+buff cria o *primeiro* eixo saudável (trait vale a pena colher com um empurrão), não o *segundo* arquétipo co-igual à fusão (comp dedicada). Ir além pede buff maior, mecânica, ou nerf na fusão. O que a v0.10 fecha é a *direção*: começar por **✓3 + aumento calibrado do bônus** (matriz opcional, para equidade). A magnitude foi varrida (ver §8 decisão 0): o cruzamento em que comprometer passa a pagar é **×2,0** (×1,5 é fronteira, ×2,5 quase não melhora e é mais swingy) — aplicar tunando por efeito em torno de ×2,0, não em bloco.

**Mudanças da v0.9:** a sub-pergunta mais barata da decisão 0 (§8) — *"o problema do trait é calibração ou é estrutural?"* — foi testada por **dois lados independentes**, e os dois deram estrutural. Nenhuma regra mudou; foram experimentos revertidos.

1. **Lever de magnitude — buffar os efeitos (`traits.json`, ×2,5).** Bônus multiplicados por 2,5× (dano +75%, HP +70%, escudo 75%, despertar dobrando o ataque). A ablação confirma que pegou: efeito causal do ✓4 mediano foi de **+9,6 → +17,4 pp** — o ✓4 passou a valer *mais que uma fusão* (+8,8 pp). **E mesmo assim** o colecionador não saiu do último lugar (12,4% → 14,2%, ainda atrás do economista; 3 seeds × 1500). Prêmio maior, mesma hierarquia. *Buff de número não resolve.*

2. **Lever de esforço — bot paramétrico de tolerância a trait (`npm run trait-tolerance`).** Um bot que compra e funde como o flex mas topa abrir mão de λ de valor bruto por ganho de trait, varrido de λ≈0 (flex) a λ alto (rumo ao colecionador), medido contra o flex no mesmo campo. Resultado em 2 seed-bases: em λ≤0,5 (uso magro, tipo flex) Δ≈0; a partir de λ≥1 (sacrifício real de valor) o bot **piora monotonicamente** e estabiliza pior (−2,7 a −5,4 pp). *A tolerância ótima é ~0: o flex já está no ótimo; não há valor de trait deixado na mesa.*

**Síntese, e uma correção de moldura.** "Construir traits a partir das peças fortes" — a intuição de TFT — **é o flex, e ele é o melhor perfil (38,3%)**. Isso *inclui* fundir; as peças fortes são as fundidas. O que perde é *forçar* cobertura (colecionador), e a v0.9 mostra que forçar perde **em qualquer dose e em qualquer magnitude**. Some as duas correções da v0.8: o eixo trait existe só na forma **"colher de graça"**; a forma **"comprometer-se com uma comp"** (topar uma unidade pior por um breakpoint) não é viável — não por os bots serem tímidos (o bot-λ afinado não bate o flex) nem por os números serem pequenos (×2,5 não move), mas porque o breakpoint que pagaria (✓4) é **inatingível** (ativa <1%): comprometer-se paga o custo todo jogo e quase nunca coleta o prêmio. O buff aumentou o prêmio, não as chances. *(Refinado na v0.10, ver topo: buff sozinho falha porque o ✓4 é inatingível — mas **✓3 + buff juntos** fazem comprometer pagar. É conjunção, não "só estrutural". Existe caminho de tuning.)*

**Mudanças da v0.8:** terceira correção de **instrumento**, mesma família das duas anteriores — nenhuma regra de jogo mudou. O sorteio de perfis de bot (`profileFor`) era `PROFILES[(seed + id) % n]`, o que dava sempre perfis **vizinhos no array**: dos C(5,3) = 10 trios de bots possíveis, só 5 aconteciam. Como o `balance` usa o mesmo `variedBot`, **os confrontos que nunca saíam nunca eram medidos** — e cada perfil era comparado contra um conjunto de oponentes diferente. O sorteio agora é uma permutação com o RNG seedado (10 trios, ~10% cada, determinismo por seed preservado). O que isso muda:

1. **Os números de perfil foram remedidos** (5 seeds × 1500 partidas): flex **38,3%** de 1º · rolador **34,1%** · guloso **25,5%** · economista **14,6%** · colecionador **12,3%**. O "rolador 43%" da v0.6 é anterior à entrada do flex no roster e não vale mais como referência.
2. **Trait como desempate vale ~4 pp — e o viés escondia isso.** O flex compra e funde **exatamente** como o rolador; a única diferença é usar trait para desempatar entre unidades de valor igual. Com o viés, os dois **empatavam** e o sinal alternava entre seeds (36,6 vs 36,8 · 36,8 vs 36,1 · 35,5 vs 36,2 — 1500 partidas cada), o que se lia como "trait de graça não vale nada". Com os confrontos justos, o flex passa o rolador em **5 de 5 seeds** (38,3% vs 34,1%; colocação média 2,10 vs 2,23) e é **o melhor perfil do MVP**.
3. **O achado central da v0.7 continua de pé, com uma nuance.** Fundir segue dominando: o flex ganha porque funde igual ao rolador, não porque persegue trait — quem persegue (colecionador, 12,3%) segue em último. A distinção que importa para a decisão 0 (§8) é entre trait **de graça** (desempate: +4 pp, já funciona) e trait **como meta** (pagar caro por breakpoint: punido). O eixo "traits" não está morto; está restrito a desempate.

**Armadilhas de método já pagas (não repita).** As três têm a mesma forma — o instrumento parecia saudável enquanto media a coisa errada: (1) winrate por trait é **observacional** e mede o custo dos membros (r = 0,92), não o bônus → use a ablação; (2) o benchmark de um trait é a **fusão**, não os outros traits → comparar traits entre si mandou nerfar o único competitivo; (3) comparar perfis exige **confrontos justos** → amostras perfeitamente uniformes (1200 exatas por perfil) mascaravam oponentes enviesados.

**Mudanças da v0.7:** a **fusão foi medida na mesma métrica dos traits** e o diagnóstico da Fase 3 fechou. Uma fusão 1★→2★ vale **+11,7 pp** afetando 1 unidade; o trait ✓4 mediano vale **+9,6 pp** afetando 4. Ou seja: duas unidades investidas em fusão rendem mais que quatro investidas num trait inteiro — "a fusão domina o meta" (§4) deixou de ser impressão e virou número. Três consequências, todas corrigindo a v0.6:

1. **O nerf do Dorminhoco está cancelado** (§3.4, §8). Comparado à fusão — a alternativa real do jogador — o Dorminhoco (+20,3 pp) é o único trait perto de ser uma escolha racional; os outros seis é que estão ~2× fracos. A v0.6 o chamou de "único desbalanceado" por compará-lo com a mediana dos outros traits em vez de compará-lo com o custo de oportunidade.
2. **O critério do §7 foi corrigido** pelo mesmo motivo: o benchmark de um trait é a **fusão**, não a mediana dos outros traits. O critério da v0.6 teria mandado nerfar o único trait saudável.
3. **Thresholds 2/3 foram testados e não resolvem** (§3.4): a ativação sobe muito (7 breakpoints mortos → 1), mas a hierarquia estratégica não se move (colecionador 12,6% → 12,3%). Ativação e relevância estratégica são coisas diferentes.

**Mudanças da v0.6:** correção de **metodologia de balanceamento** — nenhuma regra de jogo mudou, mudou o instrumento que decide se ela está certa. O critério "winrate isolado 40–60%" media, para traits, o **custo dos membros** e não o bônus: 84% da variação do winrate ✓4 é explicada só pela soma de custo dos membros do trait (r = 0,92, n = 8). Novo instrumento: `npm run ablation` mede o efeito **causal** de cada trait (mesmo tabuleiro, mesmo oponente, com e sem o bônus), validado por controle negativo. Consequências registradas: critério da Fase 3 reescrito (§7); 3 dos 4 alarmes anteriores eram falsos e o Dorminhoco é o único trait desbalanceado (§3.4); 7 dos 16 breakpoints são **conteúdo morto** e o ✓4 é matematicamente inviável no formato atual (§3.4); a matriz de custos por trait tem amplitude 5–13 (§3.4). As decisões de redesign que esses achados exigem estão em aberto (§8).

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
| Renda por rodada | base 4 + juros + **bônus de streak** + trait de economia |
| Juros leves | +1 elixir por cada 5 guardados ao fim da rodada, teto de +2 (renda máx. sem streak = 6) |
| **Bônus de streak (v0.13)** | por `\|streak\|`: 2 → +1, 3 → +2, 4+ → +3 (`config.economy.streakThresholds`) |
| Elixir inicial (rodada 1) | 5 |
| Venda de unidade | devolve o custo total investido − 1, com piso de 1 (`sellMinRefund`) — custo 1 · 1★ renderia 0, o piso a mantém em 1 |
| Reroll da loja | 1 elixir |
| Loja | 3 ofertas, atualiza automaticamente a cada rodada |

**Streaks (v0.13 — decisão revertida, com dado).** As versões anteriores tiravam streaks temendo *snowball* em partidas de 10 HP. A v0.13 as reintroduz porque **as duas pontas pagam igual**: `streak` é um inteiro com sinal (vitórias seguidas positivo, derrotas seguidas negativo, empate preserva) e o bônus vale sobre `|streak|`. Isso torna a ponta da **derrota** uma válvula de *comeback* (o perdedor junta elixir para virar), não só o *snowball* do vencedor. Atualização junto do dano (`resolveRound`): o solo conta pelo fantasma; o dono do fantasma só pela batalha real dele. O bônus entra na renda no `beginPrep`.

Os juros leves seguem criando a decisão "gasto agora ou poupo?"; o teto de +2 impede que só poupar domine. Se as partidas esticarem no playtest por causa da renda extra, o ajuste compensatório é no dano ao jogador (seção 3.6).

**O que o dado diz (medido — `npm run balance`, 3 seeds-base disjuntas × 1500 partidas).** Streak **cria um arquétipo econômico viável**, que antes não existia. O perfil de bot **`streaker`** (lose-streak-econ: perde cedo de propósito para acumular juros + bônus de derrota e dar o *spike* tardio) fica em **~24% de 1º lugar — meio do pelotão, ~a média de 25%**, empatado com o guloso e quase o **dobro** do teto econômico anterior (economista ~14%). É o **arquétipo não-fusão mais saudável do roster** (colecionador/trait ~12%). Ressalva honesta: **não é co-igual à fusão** (flex/rolador ~38%) e **não fecha o teste 2 do §8.0** — aquele critério é limitado pelo *pior* perfil (o colecionador, eixo de trait), que o streak não toca. Streak conserta o eixo *econômico*; o eixo de *trait* continua sendo o gargalo do §8.0.

**Pool compartilhado:** todos os 4 jogadores compram do mesmo pool finito. Cópias no pool por unidade: custo 1 → 10, custo 2 → 8, custo 3 → 6, custo 4 → 4.

Regras do pool (v0.15, conforme implementação):

- **A loja RESERVA (v0.15 — reverte a v0.3).** Cada oferta visível **remove** sua cópia do pool enquanto está na tela; uma unidade na loja de alguém não pode aparecer na de outro ao mesmo tempo. As ofertas não compradas **voltam ao pool** quando a loja muda (reroll, virada de rodada com loja destravada, eliminação); **comprar** só consome a cópia já reservada. Isso elimina a corrida por "última cópia" e o antigo `pruneStaleShops` (removido). *Antes (v0.3): o sorteio não reservava e a validação era na compra — modelo trocado a pedido de design.*
- **Lock da loja (v0.15):** o jogador pode **travar** a loja (`Match.setShopLock`); travada, as 3 ofertas **persistem** para a próxima rodada (seguem reservadas) em vez de rerolar. **Rerolar destrava**; comprar não destrava. Bots não usam o lock (ficam sempre destravados), então o meta dos bots é medido sem ele.
- Se um custo sorteável não tem nenhuma unidade com estoque, suas odds são **renormalizadas** entre os custos disponíveis; pool inteiro vazio produz slot vazio.
- **Venda** devolve as cópias investidas ao pool (1★ = 1, 2★ = 2, 3★ = 4) e rende `custo × cópias − 1` de elixir.
- **Jogador eliminado** devolve ao pool todas as suas unidades (banco + campo) **e as ofertas reservadas da loja**.

**Efeito da reserva no meta (medido, `balance` 1500 partidas).** A escassez passa a morder de verdade e reequilibra levemente: o **rolador cai** (39 → 35% de 1º lugar — o reroll-spam rende menos com o pool apertado) e o **flex fica claro no topo** (~40%), coerente com "construir das peças fortes é o flex, e vence" (§9b). Nenhuma unidade passa de 60% (a métrica de batalha isolada não usa a loja), spread ligeiramente menor, determinismo mantido.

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

**Balanceamento dos traits (v0.6 — medição causal).** As v0.4/v0.5 registravam que os desvios de winrate por trait eram "viés composicional" e os deixavam como estavam. A v0.6 confirma o diagnóstico e o **quantifica**: `npm run ablation` simula o mesmo tabuleiro contra o mesmo oponente com e sem o bônus do trait, então custo, estrelas, posições e demais traits são idênticos nos dois braços e o delta é o efeito causal do bônus. O método se auto-valida por **controle negativo**: Gatos Burgueses, cujo único efeito (`incomePerRound`) a batalha ignora por construção, mede exatamente 0,0 pp — o script detecta esse caso a partir do `traits.json` e o rotula sozinho.

Efeito causal do bônus, em pontos percentuais de winrate (2000 pares por linha, IC95 ≈ ±1,5):

| Trait | ✓2 | ✓4 | Winrate ✓4 observado (viesado) |
|---|---|---|---|
| Dorminhoco | +6,3 | **+20,3** | 76,8% |
| Caçador | +3,5 | +11,5 | 56,2% |
| Gato Místico | +3,2 | +10,3 | 66,0% |
| Gato Selvagem | +4,7 | +9,6 | 52,9% |
| Bola de Pelo | +4,3 | +9,4 | 52,5% |
| Arranhador | +1,9 | +6,9 | 26,3% |
| Gato de Rua | +1,8 | +6,8 | 52,5% |
| Gato Burguês | 0,0 | 0,0 | 39,5% (controle) |

**Três dos quatro alarmes do critério antigo eram falsos.** Gato Místico ✓4 (66%) foi acusado por carregar membros caros — seu bônus (+10,3) é *menor* que o do Caçador (+11,5), que nunca foi flagado por ter membros mais baratos. Gato Burguês ✓4 (39,5% "fraca") tem efeito de economia que a batalha não mede. Arranhador ✓4 (26,3%, aparentemente o pior trait do jogo) tem bônus saudável: o que o afunda é o elenco, não o efeito. Os seis ✓4 não-controle ficam entre +6,8 e +11,5, com o Dorminhoco isolado em +20,3.

**A fusão como benchmark (v0.7) — e por que o "nerf do Dorminhoco" foi cancelado.** Comparar traits *entre si* é o mesmo erro de método da v0.5, só que mais sutil: a mediana dos traits não é a alternativa do jogador. A alternativa é **fundir**. Medida com a mesma ablação (`npm run ablation` reporta as duas lado a lado):

| | efeito causal | unidades afetadas | por unidade |
|---|---|---|---|
| **Fusão 1★→2★** | **+11,7 pp** | 1 | +11,7 |
| **Fusão 2★→3★** | **+16,9 pp** | 1 | +16,9 |
| Trait ✓2 mediano | +3,5 pp | 2 | +1,8 |
| Trait ✓4 mediano | +9,6 pp | 4 | +2,4 |

A decisão real do jogador com **duas unidades de mesmo custo** é: duas cópias (funde) ou duas distintas (ativa ✓2)? Mesmo elixir — fundir rende +11,7 pp, o trait rende +3,5. E o número que fecha o caso: **uma fusão, com 2 unidades, vale mais que um ✓4 inteiro, que exige 4** (+11,7 vs +9,6) — metade das unidades, metade dos slots, mais resultado. `statMultPerStar: 1.8` (+80% de HP e ATK) é o eixo do jogo; os traits, com +15% a +30%, são decoração.

Logo, para quatro unidades distintas num ✓4 empatarem com as duas fusões que você faria com elas, o ✓4 precisaria valer **~+23 pp** (extrapolação: duas fusões não foram medidas somadas). Nessa régua, **o Dorminhoco (+20,3) é o único trait perto de ser uma escolha racional, e os outros seis estão ~2× fracos demais**. A v0.6 mandava nerfá-lo; isso teria removido o único trait que competia com fundir e o relatório teria aplaudido. **Nerf cancelado** (§8.3).

Hipótese a testar, não conclusão: o Dorminhoco é o único trait com **mecânica** de verdade no motor (dorme protegido, acorda amplificado) e lidera com folga, o que é o princípio do `GDD-tema-gatos.md` — *"toda trait tem uma mecânica assinatura, nunca apenas +stat flat"* — funcionando. Mas Caçador ✓4 (+11,5) é stat puro e vem em segundo, então a mecânica não explica tudo.

**Thresholds 2/3: testado, não resolve (v0.7).** Trocar os oito ✓4 por ✓3 sobre a matriz atual **ressuscita a ativação** — conteúdo morto cai de 7 de 16 para 1 de 16 — e **não move o meta**: colecionador 12,6% → 12,3%, rolador 43,0% → 41,9%. Os traits passaram a ativar por acidente (Arranhador ✓3 em 39,3% dos tabuleiros, sem ninguém perseguir), e bônus que cai no colo não é decisão. Duas previsões se confirmaram: a desigualdade da matriz persiste no ✓3 (Arranhador custa 3 e ativa 39,3%; Dorminhoco custa 9 e ativa 0,7% — 56×), e o ✓2 degenera em passagem (Arranhador ✓2 caiu para 18,3% de 1º lugar, a pior linha do relatório). **Lição de método: ativação ≠ relevância estratégica.** O alvo não é ativação alta — 39% é tão ruim quanto 0,7%, por motivos opostos; é a faixa em que perseguir o trait custa algo.

> **Ressalva (v0.8):** os números de perfil deste teste (colecionador 12,6% → 12,3%, rolador 43,0% → 41,9%) foram medidos **antes** da correção do viés de confronto. Como o viés afeta os dois lados da comparação igualmente, o **sinal** (ativação sobe, meta não se move) deve se sustentar; as taxas absolutas, não. Se a decisão 0 ou 2 (§8) depender de comparar perfis aqui, remeça com o `profileFor` atual.

**Conteúdo morto (v0.6).** Em ~4000 tabuleiros de partida real, **7 dos 16 breakpoints ativam em menos de 1%** — todos os ✓4 exceto Arranhador (Dorminhoco ✓4 saiu 1 vez em 4000). Estão escritos aqui e no `traits.json`, mas não existem no jogo; calibrar o efeito deles não muda nada enquanto a ativação não subir. `npm run balance` agora reporta a ativação como coluna e marca esses casos com ☠.

**Matriz de custos por trait (v0.6).** Como cada gato tem 1 origem + 1 classe, o elenco forma uma matriz 4×4 em que **cada custo pertence a dois traits ao mesmo tempo** — mexer no custo de uma unidade move duas somas, e nenhum trait pode ser ajustado isoladamente. A soma dos custos dos 4 membros varia de **5 (Arranhador: 1+1+1+2) a 13 (Dorminhoco: 3+3+3+4)** — 2,6×. Isso não afeta o poder do bônus (a ablação o controla), mas **é a causa direta do conteúdo morto**: medido sobre 1000 partidas, cada +1 de custo no trait corta a ativação do ✓4 em ~45% (ativação ≈ 89% × e^(−0,60 × custo)). Daí o Arranhador (custo 5) ser o único ✓4 vivo, com 5,6%.

**O ✓4 é inviável no formato atual — e equalizar custos, sozinho, não resolve.** A soma dos custos de todos os traits é fixa em 2 × 39 = 78, logo a média por trait é **9,75** por construção do elenco. Na curva acima, custo ~10 prevê **~0,2% de ativação**: uma matriz perfeitamente equalizada mataria *todos* os ✓4, inclusive o único vivo hoje. Para o ✓4 respirar (~2,4%) cada trait precisaria custar ~6, o que exigiria um elenco somando 24 (média 1,5/gato) e destruiria a curva de custo do jogo. Ou seja: **equidade entre traits e viabilidade do ✓4 são dois problemas distintos** — o primeiro se resolve na matriz de custos, o segundo só no formato (threshold, limite de campo, ou o poder da fusão). São as decisões §8.1 e §8.2, nessa ordem.

Todos os efeitos são multiplicadores de atributo, eventos de início de batalha **ou efeitos de economia de partida** (v0.4: aplicados na virada de rodada aos portadores em campo — ex.: Gatos Burgueses) — nada exige lógica de habilidade em tempo real, mantendo a simulação simples.

#### Unidades (atributos 1★, v0.5 — os 16 gatos, matriz 4×4)

| Unidade | Custo | Origem/Classe | HP | ATK | Vel. atq (atq/s) | Alcance |
|---|---|---|---|---|---|---|
| Caramelo | 1 | Rua/Arranhador | 500 | 55 | 1,0 | 1 |
| Frajolinha | 1 | Rua/Bola de Pelo | 700 | 40 | 0,7 | 1 |
| Bengal | 1 | Selvagem/Caçador | 430 | 46 | 0,85 | 3 |
| Neko | 1 | Burguês/Dorminhoco | 450 | 44 | 0,9 | 3 |
| Telhudo | 2 | Rua/Caçador | 500 | 60 | 0,9 | 3 |
| Siamês | 2 | Burguês/Caçador | 550 | 65 | 0,85 | 3 |
| Sombra | 2 | Místico/Arranhador | 560 | 72 | 0,95 | 1 |
| Zé Matin | 2 | Selvagem/Arranhador | 520 | 58 | 1,15 | 1 |
| Persa | 3 | Burguês/Bola de Pelo | 1400 | 60 | 0,6 | 1 |
| Savannah | 3 | Selvagem/Dorminhoco | 750 | 95 | 1,0 | 1 |
| Fantasma | 3 | Místico/Bola de Pelo | 1350 | 58 | 0,6 | 1 |
| Ragdoll | 3 | Místico/Dorminhoco | 950 | 85 | 0,85 | 1 |
| Pinsher Felino | 3 | Burguês/Arranhador | 900 | 78 | 1,05 | 1 |
| Chibiu | 4 | Selvagem/Bola de Pelo | 1600 | 110 | 0,8 | 1 |
| Jerred | 4 | Rua/Dorminhoco | 1750 | 100 | 0,8 | 1 |
| Najia | 4 | Místico/Caçador | 800 | 100 | 0,9 | 3 |

Matriz 4×4 — cada célula Origem×Classe é um gato único, fechando 4 membros por trait sem duplicatas. Os nomes são display-only (`data/units.json`); os `id` são a chave estável.

A distribuição de tiers do elenco é **4×c1, 4×c2, 5×c3, 3×c4** (soma 39). Até a v0.17 ela caía de forma **desigual sobre as classes** — o Arranhador herdara três custo-1 e o Dorminhoco, três custo-3 e um custo-4 — enquanto as origens já vinham espalhadas pela curva. A **v0.18** corrige isso (ver nota abaixo); matriz atual:

| | Arranhador | Bola de Pelo | Caçador | Dorminhoco | **soma** |
|---|---|---|---|---|---|
| **Rua** | Caramelo 1 | Frajolinha 1 | Telhudo 2 | Jerred 4 | **8** |
| **Selvagem** | Zé Matin 2 | Chibiu 4 | Bengal 1 | Savannah 3 | **10** |
| **Burguês** | Pinsher 3 | Persa 3 | Siamês 2 | Neko 1 | **9** |
| **Místico** | Sombra 2 | Fantasma 3 | Najia 4 | Ragdoll 3 | **12** |
| **soma** | **8** | **11** | **9** | **11** | 39 |

**Redistribuição de custos por classe (v0.18).** *Problema:* as classes estavam estratificadas por custo (Arranhador todo barato — 3×c1; Dorminhoco todo caro), enquanto as origens já se espalhavam. Como a loja das rodadas 1–2 é 80% c1 e 3 dos 4 c1 eram Arranhador, o início de toda partida degenerava em ✓3 Arranhador de graça, e as classes caras (Dorminhoco) só apareciam tarde. *Correção:* duas trocas de custo **dentro da mesma origem** — Zé Matin ↔ Bengal (Selvagem) e Pinsher ↔ Neko (Burguês) —, preservando as somas por origem e a distribuição de tiers (4/4/5/3). Só as somas por **classe** mudam: **5/11/10/13 → 8/11/9/11** (amplitude 2,6× → 1,4×). Custo-1 passa a ser **1 de cada classe** (Caramelo arr · Frajolinha bola · Bengal caçador · Neko dorminhoco). *Medido (`npm run balance`):* Arranhador ✓2 deixa de flodar — ativação 41,6%, em linha com Caçador 41,4% / Rua 39,9% — e vira a trait de menor contribuição; o **streaker** (régua do eixo econômico) fica intacto em 22,4%; as 16 unidades seguem em 40–60% isolado; determinism PASS. *Ajuste fino aberto:* Neko (c1) saiu o mais fraco (23,4% de 1º) e Pinsher (c3) o c3 mais forte (40,7%). Consistente com o achado v0.12 (espalhar custo favorece o flex e não conserta o eixo de trait — colecionador ~9% neste 1-seed): esta mudança ataca a **mesmice do início e a equidade entre classes**, é **ortogonal** à viabilidade do ✓4 (§8.2). Efeito colateral de design: com cada trait agora espalhada por tiers, completar ✓3 exige juntar unidades de custos diferentes, e o **4º membro** (tier distinto) vira splash pela **outra** trait dele — a "sobra" do ✓3 vira flexibilidade, não desperdício.

**Winrate por unidade: critério ATENDIDO ✓** — as 16 ficam dentro de 40–60% em batalha isolada (Jerred/Chibiu ~58% no topo, Caramelo 45,3% no piso). Ao contrário do winrate por trait, essa medida não sofre o viés de custo: é a própria unidade que está sendo medida.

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

HP inicial de cada jogador: **10**. Ao perder uma batalha: dano = **base(rodada) + 1 por unidade inimiga sobrevivente**. Empate (timeout com unidades vivas dos dois lados após o Frenesi): ambos perdem **base(rodada) + 1**. HP ≤ 0 elimina o jogador; o último vivo vence. Colocação final: 1º a 4º.

**Dano-base ESCALANTE (v0.14, `config.playerDamage.baseByRound`).** O base cresce só na cauda da partida: **rodadas 1–7 → 0, 8–10 → +1, 11+ → +2**. Por que escalar em vez de um base flat: a v0.2 usou base flat 2 e foi **rejeitada** por encurtar tudo (varredura de 300 partidas: mediana 6, só 2–3% no alvo 8–12); o base 0 flat dava mediana 8 e 69% no alvo, mas com uma **cauda de ~4% de partidas passando de 12 rodadas**. A escalação preserva o pacing bom (base 0 até a rodada 7, onde a maioria termina) e aperta só o rabo longo — resolve stalemates de late-game sem mexer na mediana.

**Medido (v0.14, `sweep-damage` 300 partidas + `balance` 3 seeds × 1500):** o schedule 1–7:0 / 8–10:1 / 11+:2 mantém a **mediana em 8**, corta o **p90 de 11 para 10**, zera a **cauda >12 (4% → 0%)** e ainda sobe o alvo (69% → **72%**). Começar a escalar mais cedo (rodada 6) é agressivo demais (alvo cai a 55%). **Interação com o streaker checada:** o arquétipo lose-streak-econ fica **~24% de 1º lugar, inalterado** — ele dá o *spike* na rodada 6 / HP ≤ 5, antes de a cauda apertar, então a escalação não o pune. O ajuste compensatório para duração continua sendo aqui (não na economia).

**Eliminações simultâneas (v0.3):** processadas em bloco ao fim da rodada; entre mortos na mesma rodada, fica com a pior colocação quem tiver menor HP final, depois menor HP antes do dano, depois maior índice de jogador.

### 3.8 Modificadores de partida (v0.16)

**1 regra global por partida**, sorteada pela **seed** do match (determinística; `Match` expõe `state.modifier`) e **aplicada aos 4 jogadores** — justa por construção, todo mundo joga sob a mesma regra. Revelada num banner no início, com chip persistente no HUD (toca para reexibir). É o eixo de *replayability* barato (o "evento seedado" que o trait Internet previa).

**Vocabulário de efeitos** (fixo — cada um com um hook no `Match`; adicionar um modificador que combine efeitos existentes é só dado, `config.matchModifiers`):

| efeito | hook |
|---|---|
| `board` +N | `match.boardLimit` (getter) |
| `freeRerolls` +N/rodada | `reroll` usa o grátis antes do elixir; recarrega no `beginPrep` |
| `shopSlots` +N | nº de ofertas em todo `rollShop` |
| `playerHp` +N | HP inicial (`match.maxHp` getter) |
| `startElixir` +N | elixir inicial |

**Lista inicial (v0.16):** Padrão (nada) · Território Amplo (`board` +1) · Ronrom Livre (`freeRerolls` 1) · Vitrine Farta (`shopSlots` +1) · Nove Vidas (`playerHp` +5) · Cofre Cheio (`startElixir` +6). Só 1 é de economia (Cofre) — o resto é tabuleiro, loja e combate. A UI lê os **valores efetivos via getters** do Match (regra num lugar só, regra nº 1).

**Medido (`balance` 1500 partidas):** como os 4 recebem o mesmo modificador, o **spread de perfis fica estável** (~3,3×) e **nenhuma unidade passa de 60%** (a batalha isolada nem usa a loja). O `streaker` dilui um pouco (~24 → 20%: alguns modificadores — Cofre, Nove Vidas — reduzem a vantagem do econ tardio) mas segue viável. Determinismo mantido (o sorteio é seedado).

### 3.9 Rodada PvE de abertura (v0.17)

A **R1 é PvE**: cada jogador enfrenta a mesma **leva de creeps** (monstros neutros) em vez de outro jogador — onboarding suave, renda garantida e amortece o snowball de sorte do pareamento inicial. `config.pve.rounds` é uma lista (por ora `[1]`; dá para acrescentar respiros no meio sem código).

- **Creeps** são unidades neutras em `units.json` com `creep: true`: têm stats para o combate, mas **custo 0, sem traits, e ficam FORA da loja/pool/boards aleatórios** (filtro em `createPool`/`randomBoard`; `rollShop` já os ignora por serem custo 0). Reusam todo o motor de batalha e o `UnitFigure` (o gato em pé da UI). Leva da R1 = "Ratos de Rua" — **1 Rato + 1 Pombo + 1 Gambá** (v0.19; antes 2 Ratos + 1 Pombo, equalizado para 1/1/1 com a entrada do 3º creep). Três nichos distintos: **Rato** (melee equilibrado, hp 250/atk 30/as 0.8/alc 1), **Pombo** (ranged, hp 200/atk 25/as 0.9/alc 3), **Gambá** (tanque lento, hp 350/atk 35/as 0.7/alc 1). A troca mantém a leva ~equivalente: 2 corpos melee travando + pombo atrás, DPS total ~71 inalterado, HP 700→800 (+14%, imperceptível numa R1 com dano 0). Os três têm sprite pixel art (`rato.png`/`pombo.png`/`gamba.png`) — estilo de **facção inimiga bípede** de propósito distinto dos gatos quadrúpedes (a regra de arte nº 2 não os cobre; são creeps, não unidades jogáveis).
- **Onboarding-safe:** perder **não tira HP** (`pve.damage: 0`) e a rodada PvE **não conta streak** (o streak só começa no 1º PvP).
- **Loot para TODOS** (vencendo ou não): uma unidade do custo `pve.winLootCost` (custo 2), sorteada do pool, com auto-fusão se completar par (banco cheio sem fusão devolve a cópia). *Atrelar o loot à vitória foi medido e descartado: inflava o flex (board forte vence e snowballa: 40→45%) e esmagava o streaker (board fraco perde e fica sem: 20→11%). Loot-para-todos remove a assimetria — streaker volta a ~20%, flex a ~41%.*
- **Reveal do prêmio (caixa de papelão, v0.18):** antes o loot só *aparecia* no banco sem explicação ("não dá pra saber de onde vem"). Agora o core **expõe o desfecho como dado** — `LootDrop { unitId, kind: 'novo'|'fusao'|'perdido', uid, stars }` no `PairingBattle` da PvE (só dado; a UI não recalcula regra, regra nº 1 intacta; ordem do RNG inalterada → determinismo mantido). A UI **segura** o chip `novo` fora do banco durante o playback e, ao fim da batalha, revela uma **caixa 📦** (emoji + CSS, zero-asset, coerente com os SFX sintetizados) que abre e o gato **aterrissa** no banco (som + pulse). Copy adaptada ao desfecho: venceu → *"Amassou eles! Largaram essa caixa"*; perdeu → *"Te amassaram, mas deixaram cair a caixa"*; `fusao` mostra o ★N; `perdido` (banco cheio) **avisa** em vez do silêncio antigo. O `RoundSummary` também lista *"🎁 Prêmio: X"* para quem pula a animação.
- **Representação:** `Pairing` ganha `wave` (nome da leva) e `b = CREEP (-2)`; `resolveRound` ramifica em PvE. A UI toca como batalha normal (título "Você vs Ratos de Rua", creeps do lado B) e o resumo lista "X vs Ratos de Rua 🐭 venceu/perdeu".
- **Medido:** a R1 PvE alonga a partida em ~1 rodada (mediana 8 → 9, ainda no alvo 8–12), sem quebrar o spread de perfis nem o teto de 60% por unidade. Determinismo mantido.

---

### 3.10 Capstone ✓4 = habilidade, e a matriz ALVO de custos (v0.19)

> **Status: IMPLEMENTADO** — forma do capstone travada (3.10.0), matriz aplicada (3.10.6), máquina e as 8 habilidades no ar com a mecânica no ✓2 (3.10.4, 3.10.8) e na tela (3.10.9). O texto abaixo preserva a passada de design como foi escrita. Esta seção é a "passada de design antes do código" que o §8 decisão 0 exige. Ela responde ao diagnóstico da v0.19 (topo): a magnitude do bônus já basta; o que mata o eixo de trait é o **custo de montagem**.

#### 3.10.0 O capstone é RARO por design — e o gate é o membro custo 4

Medindo a atingibilidade **no ✓4** (e não no ✓3, que é o breakpoint que hoje existe no `traits.json`), os oito traits se separam por um critério só, com limpeza total:

| trait | tem membro custo 4? | ✓4 com gasto normal |
|---|---|---|
| Arranhador | **não** | 7,0% |
| Gato Burguês | **não** | 6,8% |
| Gato Místico | sim (Najia) | 3,0% |
| Gato de Rua | sim (Jerred) | 2,0% |
| Bola de Pelo | sim (Chibiu) | 2,0% |
| Caçador | sim (Najia) | 1,8% |
| Gato Selvagem | sim (Chibiu) | 1,5% |
| Dorminhoco | sim (Jerred) | 1,3% |

**A atingibilidade do ✓4 não é governada pela soma de custos — é governada por o trait conter ou não uma unidade custo 4.** Como o elenco tem 3 unidades c4 e cada uma pertence a 2 traits, exatamente 6 dos 8 traits estão travados por construção, e **nenhum rearranjo de `units.json` que preserve a distribuição do elenco muda isso** (medido em quatro matrizes distintas: mediana do ✓4 entre 2,0% e 3,8% em todas).

**Decisão: aceitar o capstone como raro** (o caminho A das três alternativas avaliadas; B era mudar a regra de contagem para estrelas, C era uma alavanca de montagem na loja). Justificativa por dado, na régua que o próprio projeto já usa:

- a régua de **conteúdo morto** é ativação <1% (§3.4). Os ✓4 ficam em **1,3–7,0%** com gasto normal — raros, mas acima da linha;
- para quem **de fato compromete e rola** — o arquétipo que o capstone existe para premiar — sobem para **15–38%**. É uma perseguição real, não uma loteria;
- o membro c4 de cada trait vira, de propósito, a **unidade-chase** daquele trait. Isso dá ao c4 um papel que ele não tinha e casa com a fantasia ("o gato lendário que fecha a comp").

**Dívida aceita e registrada:** Arranhador e Gato Burguês não têm membro c4, então seus capstones são **~3× mais fáceis** que os outros seis. É desigualdade real, assumida conscientemente em troca de custo zero de implementação. Se ela incomodar em playtest, o conserto conhecido é mover um membro de cada um desses dois para c4 (e compensar), com o reescalonamento de stats de sempre — não exige código.

#### 3.10.1 As duas peças, e por que são inseparáveis

O conserto tem duas metades que resolvem problemas diferentes e **não funcionam sozinhas** — a mesma lição que a v0.10 pagou:

- **A matriz ALVO** conserta *quem consegue montar* — **no ✓3**. Sem ela, 4 dos 8 traits ativam ✓3 em ~2% e o tier intermediário é conteúdo morto por construção, qualquer que seja o efeito. *(Correção da v0.19: a redação anterior atribuía à matriz o conserto do capstone. Ela não faz isso — ver 3.10.0. Serve ao ✓3, que com thresholds 2/3/4 é um tier real.)*
- **A habilidade ✓4** conserta *por que valer a pena montar*. Sem ela, baratear membros só serve ao flex, que colhe trait de graça — foi exatamente isso que a v0.12 mediu ao descartar a matriz por equidade.

Juntas: a matriz torna o caminho até o capstone **transitável**, a habilidade o torna **compensador**. Medida do preço a bater: comprometer custa **−6,8 pp** de 1º lugar depois da matriz (−9,0 antes), então a habilidade precisa valer no mínimo isso — ordem de grandeza de uma fusão (+9 pp).

#### 3.10.2 Matriz ALVO — quatro movimentos, distribuição preservada (medida)

Não é a equalização completa da v0.12 (descartada). É o **movimento alvo** que a própria v0.12 apontou como alternativa: mexer só no necessário para os traits caros virarem colecionáveis.

**Esta matriz endereça o ✓3, não o capstone** (3.10.0). Isso não a torna opcional: com thresholds 2/3/4 o ✓3 é o tier que o jogador atravessa a caminho do ✓4, e antes dela metade dos traits nem esse caminho tinha.

**Para o ✓3, a métrica é a soma das 3 unidades mais baratas do trait, não das 4** — ele pede três distintas de quatro, então o membro mais caro costuma ser irrelevante. A primeira tentativa desta seção somava os quatro e por isso escolheu movimentos errados (ver 3.10.6). O inverso também vale e é o achado da 3.10.0: **para o ✓4 a métrica é o membro mais caro**, porque lá o quarto membro é obrigatório. Duas métricas diferentes para dois breakpoints diferentes — usar a de um para decidir o outro foi o erro que a 3.10.0 corrige.

| | Arranhador | Bola de Pelo | Caçador | Dorminhoco |
|---|---|---|---|---|
| **Gato de Rua** | Caramelo 1 | Frajolinha 1 | Telhudo 2**→3** | Jerred 4 |
| **Gato Selvagem** | Zé Matin 2 | Chibiu 4 | Bengal 1 | Savannah 3 |
| **Gato Burguês** | Pinsher 3 | Persa 3 | Siamês 2 | Neko 1 |
| **Gato Místico** | Sombra 2**→3** | Fantasma 3**→2** | Najia 4 | Ragdoll 3**→2** |

Custo das 3 mais baratas, por trait:

| trait | antes | depois | | trait | antes | depois |
|---|---|---|---|---|---|---|
| Gato de Rua | 4 | 5 | | Gato Místico | **8** | **7** |
| Arranhador | 5 | 6 | | Bola de Pelo | **7** | **6** |
| Caçador | 5 | 6 | | Dorminhoco | **7** | **6** |
| Gato Selvagem | 6 | 6 | | Gato Burguês | 6 | 6 |

**Amplitude 4–8 → 5–7, com seis dos oito traits em exatamente 6.** Os quatro traits que ativavam demais esfriam; os três travados destravam.

**Por que exatamente estes quatro movimentos.** Só duas descidas bastam (Fantasma e Ragdoll destravam Místico, Bola de Pelo **e** Dorminhoco de uma vez — Ragdoll é membro de dois deles). As duas subidas compensatórias mantêm a distribuição do elenco em 4×c1/4×c2/5×c3/3×c4, então `shopOdds` e `poolCopies`, que são calibrados por custo, **seguem válidos sem retoque**. E das quatro unidades c2 promovíveis, só uma é **gratuita**: promover Telhudo encarece Gato de Rua (4→5) e Caçador (5→6) sem passar de 6. Qualquer segunda promoção joga alguma trait para 7 — Zé Matin manda o Selvagem, Siamês manda o Burguês, Sombra manda o Místico. **Sombra é a menos cara das três**: o Místico sai de 8 e vai para 7, ou seja, ainda melhora. É por isso que a trait que "sobra" em 7 é justamente a que estava pior.

**Stats andam junto com o custo** (senão Fantasma a custo 2 com HP 1350 quebra a curva de poder). Reescala pela mediana de tier, a mesma máquina já validada no `redesign-probe`:

| unidade | de | para | HP | ATK |
|---|---|---|---|---|
| Fantasma | c3 | c2 | 1350 → 760 | 58 → 46 |
| Ragdoll | c3 | c2 | 950 → 535 | 85 → 68 |
| Telhudo | c2 | c3 | 500 → 888 | 60 → 75 |
| Sombra | c2 | c3 | 560 → 994 | 72 → 90 |

**Pendências que esta matriz abre** (a v0.12 já as tinha caracterizado): reconciliar tema (`GDD-tema-gatos.md` — Ragdoll é raça cara indo a custo 2) e a **regra de arte nº 5** (complexidade visual sinaliza raridade) — nenhuma exige arte nova, mas exige decisão consciente. Nenhum sprite é invalidado.

#### 3.10.3 O sistema de habilidades — o mínimo que serve

Este é o sistema que o MVP adiou ("sem habilidades ativas", §3.4). A forma escolhida é a **mais barata que entrega mecânica de verdade**, e obedece às regras invioláveis: nasce no core, é data-driven, é determinística.

**Uma habilidade é `{ gatilho, efeitos[] }` declarada no threshold ✓4 do `traits.json`.** Não há mana, nem barra, nem ativação manual — o gatilho é um evento do combate que já existe ou que a v0.19 acrescenta. Isso mantém a promessa do §3 ("o jogador vence na fase de preparação; a batalha revela o resultado") e evita construir um sistema de recursos por unidade.

**Gatilhos (os únicos que as 8 habilidades pedem):**

| gatilho | quando dispara |
|---|---|
| `onBattleStart` | no tick 0, depois dos spawns |
| `onKill` | a unidade portadora matou alguém |
| `onDeath` | a portadora morreu |
| `onAllyDeath` | morreu um aliado **do mesmo trait** |
| `onWake` | a portadora acordou (Dorminhoco) |

**Efeitos novos no motor** (todos parametrizados por dado, todos determinísticos):

| efeito | o que faz |
|---|---|
| `stun(ticks)` | alvo não age por N ticks (reusa a máquina de `sleepTicks`, sem a proteção de dano) |
| `aoeDamage(raio, dano)` | dano em hexes a distância ≤ raio (ordem de aplicação por `idx`, nunca por Set) |
| `healPct(pct)` | cura % do HP máximo |
| `reviveOnce(pct)` | ao morrer, volta uma vez com % do HP; consome a carga |
| `markTarget` | força a seleção de alvo para o inimigo de maior ATK vivo (desempate por `idx`) |
| `hasteBurst(mult, ticks)` | multiplica velocidade de ataque/movimento por N ticks |

**Determinismo (regra nº 5):** toda cadeia de gatilhos é resolvida no fim do tick em que ocorreu, na ordem crescente de `idx` da unidade que disparou (desempate pela ordem de enfileiramento); um gatilho disparado por um efeito entra na **resolução seguinte**, nunca na corrente, o que **impede recursão infinita** por construção (ex.: `onDeath` que mata alguém). Sem isso, a ordem de morte em cadeia dependeria da ordem de iteração — a armadilha que a regra nº 5 nomeia. `npm run determinism` é obrigatório após esta mudança.

**Implementado no passo 2 (v0.19)** em `src/core/abilities.ts` (fila + os seis efeitos) e `src/core/battle.ts` (pontos de disparo), com sete testes. Três detalhes que só apareceram na construção e valem como regra:

- **`onBattleStart` resolve ANTES do tick 0**, não no fim dele — senão marcação e abertura chegariam depois do primeiro ataque. É a única resolução fora do fim de tick, e por isso o tick 0 tem duas: a invariante que garante o fim da recursão é *por resolução*, não por tick.
- **Habilidade que não afeta ninguém não emite evento nem gasta carga** — uma cura em quem está com HP cheio simplesmente não aconteceu. Evita que a UI anime o nada e que um `oncePerBattle` se perca à toa.
- **A batalha acaba quando um lado é varrido, e gatilhos pendentes morrem com ela.** Quem morre de ataque normal ainda ressuscita (a morte é enfileirada no corpo do tick e drena no fim dele); a última unidade de um lado, morta por uma explosão *durante* uma drenagem, não. Assumido de propósito — o alternativo é a batalha continuar depois de acabar —, mas registrado porque são dois casos que o jogador leria como iguais.

**Eventos novos para a UI** (regra nº 1 — a UI só renderiza): `ability { idx, traitId, alvos[] }`, `stun { idx, until }`, `revive { idx, hp }`. O `BattleEvent[]` continua sendo o único contrato.

#### 3.10.4 As oito habilidades — **IMPLEMENTADAS; a mecânica mora no ✓2 (v0.19)**

> **Mudança de tier (28/07/2026), medida antes de aplicada — ver 3.10.8.** As habilidades nasceram no ✓4 e **desceram para o ✓2**; os thresholds voltaram a **2/4**, com o ✓4 sendo o mesmo efeito com stats melhores. Motivo: no ✓4 elas apareciam em **3,9%** dos tabuleiros — oito mecânicas construídas e praticamente invisíveis. No ✓2 aparecem em **92%**.

Uma por trait; **o ✓4 REPETE a habilidade do ✓2** (o threshold maior substitui o menor, §3.4) e melhora só os stats — sem repetir, cruzar para 4 distintas *tiraria* a mecânica que 2 já davam. O princípio do `GDD-tema-gatos.md` manda: *nunca apenas +stat flat*.

A coluna **valor** é o efeito causal medido quando a habilidade estava no ✓4 (`npm run ablation`: ✓4 menos o ✓3 do mesmo trait). Serve como ordem de grandeza relativa entre as oito; os números do arranjo atual estão em 3.10.8.

| Trait | Habilidade | Gatilho | Efeito | valor |
|---|---|---|---|---|
| **Caçador** | *Bote* | `onBattleStart` | `markTarget(1,4)`: todos os Caçadores focam o inimigo de maior ATK vivo, com +40% de dano nele. Morrendo o alvo, marcam o próximo. Muda **seleção de alvo** — a decisão mais tática do motor. | +16,0 pp |
| **Arranhador** | *Emboscada* | `onBattleStart` | `critNextAttack(×3)`: o primeiro golpe de cada Arranhador **depois do salto** é crítico. Transforma o salto de "chegar lá" em "abrir a partida". | +13,6 pp |
| **Gato de Rua** | *Briga de Beco* | `onAllyDeath` | Cada baixa do bando cura os vivos em 12% do HP máximo e dá `hasteBurst(1,3 · 40 ticks)`. Fica mais perigoso conforme apanha — converte o roubo de vida do ✓3 num motor de comeback. | +9,5 pp |
| **Gato Místico** | *Bênção de Bastet* | `onDeath` (1×/batalha, no lado todo) | A **primeira** baixa da batalha é anulada: `reviveOnce(50%)`. O payoff mais legível do conjunto. | +7,8 pp |
| **Bola de Pelo** | *Bola de Pelo!* | `onDeath` | Explode: `aoeDamage(120 · raio 1)` + `stun(8 ticks)` em volta. A mecânica-assinatura já prometida no tema. | +7,1 pp |
| **Dorminhoco** | *Sonho Pesado* | `onWake` | Acordar solta `aoeDamage(80 · raio 1)` + `stun(10 ticks)` e **acorda os outros Dorminhocos na hora** (`wakeTrait`, cadeia). Timing em vez de número. | +6,3 pp |
| **Gato Selvagem** | *Zoomies* | `onKill` | O abate dá `hasteBurst(2,0 · 20 ticks)` a quem matou. Premia o Selvagem que **quebra a linha**: quem mata, mata de novo. | +4,7 pp |
| **Gato Burguês** | *Herança* | virada de rodada | +3 elixir **e 1 reroll grátis** por rodada. Único capstone que não toca a batalha, de propósito — é o trait econômico, e o reroll grátis ataca justamente a montagem (§3.10.1). | 0 (economia) |

**Três desvios da proposta original, e por quê:**

- **Emboscada virou crítico, não stun.** "Primeiro ataque de cada Arranhador" não é um dos cinco gatilhos — é modificador de ataque, e exigiria um gatilho novo. Como **crítico**, `onBattleStart` só *arma* uma carga que o ataque consome: gatilho existente, efeito novo (`critNextAttack`), máquina intacta. *(Ideia do Felipe; a versão com stun teria custado um gatilho a mais.)*
- **Bola de Pelo perdeu a lentidão, ganhou stun curto.** A lentidão pedia um debuff de área que nenhum outro efeito usaria; `stun(8)` entrega o mesmo "quem estava perto perdeu o tempo" com efeito que já existe.
- **Herança não passa pela máquina.** O gatilho dela é a virada de rodada, que vive no `Match`. Virou efeito de trait (`freeRerollsPerRound`, no molde do `incomePerRound` de v0.4), não habilidade. Consequência boa: o Burguês **continua sendo o controle negativo da ablação** — mede +0,0 pp porque a batalha ignora economia por construção, e é assim que se sabe que o método não está furado.

**Calibração — o Bote nasceu com dano ×2 e foi cortado para ×1,4.** A ablação mediu +25,4 pp de valor marginal, 2,7× a segunda maior habilidade; com ×1,4 caiu para +16,0 pp e a faixa das oito ficou em **4,7–16,0 pp** (espalhamento 3,4×, comparável aos 3,0× que o ✓3 já tem). O nerf saiu do instrumento **causal** de propósito: o observacional mandou nerfar o trait errado duas vezes na história deste documento (v0.6 e v0.7).

**Onde o conjunto ficou, contra a fusão:** ✓4 mediano **+16,9 pp** afetando 4 unidades, contra +8,4 pp de uma fusão afetando 1. O capstone vale ~2 fusões — mas **por unidade afetada** (+4,2 pp) ainda perde para fundir (+8,4 pp). É o lugar certo: o capstone recompensa o compromisso sem apagar a fantasia de fundir.

**Calibração:** os valores acima são chutes de partida, não decisões. O alvo é a habilidade ✓4 valer **≥ +9 pp** na ablação (o preço de comprometer) sem que nenhuma unidade estoure 60% isolado nem o streaker caia de ~20%.

#### 3.10.5 Sequência de implementação e critério de parada

0. **Travar a forma do capstone** — ✓4 = 4 distintas, raro por design. **✅ DECIDIDO (3.10.0).**
1. **Matriz ALVO** (`units.json`, 4 unidades + stats) — barata e reversível. **✅ APLICADA E MEDIDA (v0.19, ver 3.10.6).** Entregou equidade de ✓3 (10× → 1,8×); **não** entrega atingibilidade de ✓4, que é gate estrutural (3.10.0).
2. **Sistema de habilidades no core** — gatilhos, efeitos, eventos, `npm run determinism`. Sem nenhuma habilidade ligada ainda: a máquina primeiro, com testes. **✅ FEITO (v0.19).** Máquina inerte enquanto o `traits.json` não declarar habilidade — verificado: o `balance` não mudou um dígito.
3. **As oito habilidades** (`traits.json` ✓4) — thresholds passam a **2/3/4**. **✅ FEITO (v0.19, ver 3.10.4).** Efeito causal de +4,7 a +16,0 pp; preço de comprometer caiu de −6,8 para **−5,3 pp** e a linha comprometida-que-rola subiu de +16,9 para **+19,1 pp**. O meta ainda não se moveu (colecionador 9,2%) — **e não podia**: nenhum bot do roster persegue capstone, que é exatamente o passo 4.
4. **Bot que persegue capstone** — o `capstoneHunterBot` já existe (fora do `PROFILES`); vira perfil de roster para o `balance` medir o arquétipo. *Sem um bot que joga para o eixo, a régua bot-vs-bot não o vê* (lição do streaker, §3.3). **✅ FEITO (v0.19, ver 3.10.7) — e o resultado obriga a rever o diagnóstico da fase.**
5. **UI** — renderizar `ability`/`stun`/`revive`, offline **e** online (a `OnlineScreen` está em paridade e precisa continuar). **✅ FEITO (v0.19, ver 3.10.9).**

**Critério de parada (o teste 2 do §7):** nenhum perfil de bot com mais de 2× a taxa de 1º lugar de outro. Hoje **4,6×** (flex 43,6% / colecionador 9,5%). Alvo intermediário honesto: colecionador acima de ~20% *sem* derrubar o flex abaixo de ~35% — ou seja, subir o piso, não nivelar por baixo.

#### 3.10.6 Passo 1 aplicado — o que a matriz entregou (3 seeds × 1500 partidas)

**Ativação do ✓3 — amplitude de 10× para 1,8×:**

| trait | antes | depois | | trait | antes | depois |
|---|---|---|---|---|---|---|
| Arranhador | 21,2% | 10,9% | | Gato Místico | **2,6%** | **6,6%** |
| Gato de Rua | 15,2% | 6,2% | | Bola de Pelo | **2,1%** | **6,4%** |
| Caçador | 15,0% | 6,6% | | Dorminhoco | **2,2%** | **6,2%** |
| Gato Burguês | 9,4% | 10,0% | | Gato Selvagem | 6,5% | 6,3% |

Os três traits travados destravaram (~3× de ativação), os que ativavam por acidente esfriaram, e **os oito ficaram entre 6,2% e 10,9%** — dentro da faixa que a v0.7 definiu como saudável ("nem 0,7%, nem 39%: a faixa em que perseguir o trait custa algo"). Nenhuma unidade fora de 40–60% na batalha isolada; determinismo mantido; **streaker de 19,9% para 23,3%** (a régua recorrente não foi punida).

**O preço de comprometer caiu, e a equidade do capstone melhorou muito** (`capstone-probe`): preço mediano **−9,0 → −6,8 pp**; e a razão entre o trait mais e o menos alcançável no ✓4 saiu de **65×** (Arranhador 19,5% vs Místico 0,3%) para **~5×** (7,2% vs 1,5%).

**O que a matriz NÃO fez, como previsto:** o meta não se moveu — colecionador 9,5% → 9,3%, flex 43,6% → 39,7%, spread 4,6× → 4,3×. É exatamente o que a §3.10.1 antecipou e o que a v0.12 já havia medido: **equalizar custo serve ao colhedor de graça, não ao comprometido.** A matriz é condição necessária (sem ela metade das habilidades nasceria morta), não suficiente. O segundo eixo depende do passo 3.

#### 3.10.7 Passo 4 — o arquétipo medido, e o que o controle revelou

O `capstoneBot` entrou no `PROFILES` (sorteia um trait pela seed e persegue os 4 membros, rolando atrás do que falta). Ele joga a versão **boa** do eixo: comprometer *e* rolar, porque a sonda já havia mostrado que comprometer sem rolar custa ~−5 pp e rolar sem comprometer vale ~0.

**Resultado (3 seeds × 1500 partidas) — o eixo de trait não só vive, como lidera:**

| perfil | 1º lugar | | perfil | 1º lugar |
|---|---|---|---|---|
| **capstone** | **49,6%** | | guloso | 20,2% |
| flex | 33,1% | | economista | 12,7% |
| rolador | 31,9% | | colecionador | 6,7% |
| streaker | 20,1% | | | |

**Mas o controle desmonta a explicação óbvia.** Rodando o mesmo roster com o ✓4 **esvaziado** — o breakpoint continua existindo (o bot ainda o persegue), só não dá nada além do ✓3 — o capstone marca **45,9%** contra **46,7%** com as habilidades ligadas. **As oito habilidades valem ~+0,8 pp no arquétipo**, não os 16 pp que a ablação mede por batalha. Bate com a sonda, que viu +2,2 pp na linha comprometida.

A força do perfil é a **política** — comprometer com um trait e rolar atrás dele —, não o capstone. E essa política já era forte antes de qualquer habilidade existir.

**Consequência para o diagnóstico da Fase 3 (a 6ª armadilha de método, e a mais cara).** A premissa da fase — *"perseguir trait é punido; quem persegue thresholds é o pior do roster"* — nunca foi testada por um bot que se compromete com **um** trait. O colecionador, o único perfil "de trait" do roster, **espalha cobertura pelos oito** e por isso compra unidades ruins de traits que nunca fecha: é uma estratégia ruim, não o eixo de trait. Medimos a caricatura do eixo e concluímos que o eixo estava morto.

> **A régua de um eixo tem de jogar a MELHOR versão daquele eixo, não a caricatura dele.** É a mesma família das outras cinco: o instrumento parecia saudável enquanto media a coisa errada.

**O que isso deixa em aberto (decisão de design, não de calibração):** o teste 2 do §7 agora lê **7,4×** (capstone 49,6% / colecionador 6,7%), pior que os 4,3× de antes. Mas o piso é um bot que joga mal de propósito. As saídas honestas são três, e nenhuma é obviamente certa: (a) tratar o colecionador como o strawman que ele é e reescrever o teste 2 sobre arquétipos *viáveis*; (b) aceitar que comprometer+rolar é forte demais e olhar o ✓3, cujo buff (v0.11, ×2,0) foi calibrado quando o ✓3 era **inatingível** e que a matriz da v0.19 tornou fácil; (c) aceitar o spread, com o capstone como o arquétipo difícil e recompensador. Reescrever o critério porque ele falhou é exatamente o tipo de movimento que este documento já registrou como perigoso (v0.7), então fica **em aberto para o Felipe**.

#### 3.10.8 A mecânica desceu para o ✓2 — thresholds 2/4 (medido antes de aplicado)

Pergunta do Felipe: *"e se tirássemos o ✓3 e voltássemos para 2/4, com as habilidades no ✓2 e o ✓4 sendo só stats melhores?"* Três arranjos medidos em memória (`npm run threshold-probe`, 3 seeds × 1200 partidas), com a régua de eixos da redação nova do teste 2:

| arranjo | trait | fusão | economia | razão | **habilidade visível** |
|---|---|---|---|---|---|
| **A.** 2/3/4, habilidade no ✓4 (era) | 49,2% | 33,0% | 20,1% | 2,4× | **3,9%** |
| **B.** 2/4, habilidade no ✓2 (**aplicado**) | 45,9% | 36,5% | 17,9% | 2,6× | **91,8%** |
| **C.** 2/3/4, habilidade no ✓3 | 49,2% | 33,4% | 18,5% | 2,7× | 43,3% |

**Duas leituras.** A primeira: **o critério de eixos não distingue os três** — as faixas por seed se sobrepõem (A 2,1–2,9 · B 2,5–2,8 · C 2,3–3,4) e nenhum passa de 2×. Onde a habilidade mora não move o meta, o que é o mesmo achado que a matriz, os thresholds e o buff já haviam produzido. A segunda: o que muda por um fator de **25** é a visibilidade da mecânica, e essa é a decisão de verdade.

**O argumento que a medição derrubou.** A objeção contra descer para o ✓2 era que o ✓2 é o splash grátis e alimentaria o flex (v0.11: *"✓2 intacto de propósito"*). Ele alimenta mesmo — fusão sobe de 33,0 para 36,5 — mas o trait **cai junto** (49,2 → 45,9) e o saldo no critério é nulo; o gap trait/fusão até encolhe de 1,49× para 1,26×. A previsão de balanceamento estava errada.

**O argumento que sobreviveu, invertido.** Nos três arranjos algum tier fica morto (o ✓4 ativa 0,5–0,6%). Em A o tier morto é **onde a mecânica mora**; em B é o de stat. *Se um tier vai ser morto, é melhor que seja o numérico* — e isso é razão a favor de B, não contra.

**Recalibração: medida e desnecessária.** As magnitudes foram calibradas para um tier raro e passaram a disparar em 92% dos tabuleiros, então a expectativa era ter de cortá-las. Não foi o caso (3 seeds × 1500, `balance` + `ablation`):

- **✓2 causal: +3,1 a +9,6 pp** (mediano +6,8, afetando 2 unidades = +3,4/unidade). Uma fusão vale +8,3 pp afetando 1 — ou seja, **por unidade afetada fundir ainda vale 2,4× ativar um ✓2**. A fantasia central segue intacta.
- **Traits acima de 60% na batalha isolada caíram de 4 para 2** (Caçador ✓4 e um segundo que varia por seed) — e os dois são o artefato conhecido do ✓4, que exige 4 distintas incluindo a c4.
- **Critério de unidades: ATENDIDO** nas 3 seeds.
- Efeito colateral bom: o **colecionador subiu de 6,7% para 9,4%** — espalhar cobertura passou a render alguma mecânica, então o strawman ficou um pouco menos strawman.

**Eixos no arranjo aplicado (3 seeds × 1500):** trait 45,8% · fusão 35,4% · economia 19,3% → **2,37×**, contra 2,47× antes. Melhora marginal; o teste 2 **segue reprovado**, e o piso continua sendo o eixo econômico.

**Nota de método — a primeira versão desta matriz estava errada, e a medição a pegou.** A tentativa inicial somava o custo dos **quatro** membros e movia seis unidades; promovia Telhudo e Siamês, ambos Caçadores, e derrubou o Caçador de 15,0% para 2,1% enquanto consertava os outros três. O erro foi de métrica: o ✓3 pede **três** distintas, então o membro mais caro raramente entra na conta e a soma dos quatro engana. Com a soma das três mais baratas, o conjunto certo tem quatro movimentos em vez de seis. Vale como lembrete de que a régua de uma mudança precisa ter a mesma forma da regra que ela mexe.

#### 3.10.9 Passo 5 — as habilidades na tela (offline e online)

Oito mecânicas que disparam em **92%** dos tabuleiros (3.10.8) e não apareciam na tela: o jogador via números mudarem sem saber por quê. O passo 5 fecha isso **sem tocar em regra** — a UI só lê os três eventos que a máquina já emitia (`ability` / `stun` / `revive`) mais o `crit` que vem marcado no `attack`.

O que o playback mostra agora, tudo no `BattleView` (portanto **idêntico offline e online**, que é a paridade que o passo pedia):

| evento | leitura na tela |
|---|---|
| `ability` | anel que expande na conjuradora **na cor do trait** + o **nome da habilidade** ("Bote", "Briga de Beco", …) subindo sobre ela; quem a habilidade pegou (`alvos`) pisca na mesma cor |
| `stun` | unidade em cinza com 💫 girando enquanto durar — visual **distinto do sono** (💤 + esmaecido), porque stun não protege e sono protege |
| `revive` | clarão dourado e pop de entrada; o replay **desfaz a morte** (viva, com o HP e na célula que o core mandou) |
| `crit` | número de dano dourado e maior + clarão em quem levou |

Três decisões que valem registro:

- **O nome sai uma vez por trait/lado/disparo.** Um `onAllyDeath` de Gato de Rua faz os 3 portadores vivos responderem: sem deduplicar, o mesmo nome seria escrito três vezes em cima do outro. Os anéis saem todos (são a *contagem* do efeito); o rótulo, um só.
- **O evento `revive` ganhou `cell`.** A `reviveOnce` pode ressuscitar numa célula **vizinha** (a original pode ter sido ocupada entre a morte e a drenagem, um tick depois) — sem o campo, a UI redesenharia a unidade no lugar errado. É o tipo de lacuna que a regra nº 1 manda fechar no core, não adivinhar na UI.
- **A habilidade também ficou legível ANTES da batalha**: o `TraitDetails` passou a mostrar a descrição da habilidade sob o threshold. O `desc` do threshold só a *nomeia*; quem está decidindo a compra precisa do payoff.

**Bug pego no caminho (latente desde que as habilidades entraram no ar):** a chave de React dos números flutuantes era `(tick, atacante, alvo)`, que deixou de ser única quando uma unidade passou a poder acertar o mesmo alvo por ataque normal **e** por AoE no mesmo tick. Agora a chave é o índice do evento — estável entre ticks, que é do que a animação one-shot (CSS no mount) depende.

**Verificação.** Offline, com um confronto montado para cobrir os 5 gatilhos: as 6 habilidades de combate escreveram o nome na tela (Emboscada, Sonho Pesado, Briga de Beco, Bola de Pelo!, Bênção de Bastet, Zoomies), com anel, brilho nos alvos, 💫, halo de ressurreição e crítico dourado — e o rótulo medido **dentro** do tabuleiro em todas as amostras. Online, contra o servidor local: os eventos do fio (7 `ability` + 1 `stun` na minha batalha) bateram um a um com o que o DOM desenhou.

> **Armadilha de ambiente, não de código (custou a maior parte da verificação):** em DEV o cliente **não** fala com o `npm run server` local — o `.env.local` gerado pelo `vercel` CLI traz `VITE_SERVER_URL` apontando para a Railway, e `.env.local` vence em dev. A Railway roda um deploy **anterior** ao ✓2 (ela reportava `activeThreshold: 3`), então nenhuma habilidade disparava e parecia bug de UI. Ver `docs/deploy-multiplayer.md`.

---

## 4. Estrutura da partida

- **4 jogadores por partida.** No MVP: 1 humano + 3 bots.
- **Pareamento (v0.3, conforme implementação):** round-robin pelo **método do círculo** sobre os vivos ordenados por índice, rotacionado pelo número da rodada — com 4 vivos, ninguém repete oponente antes de enfrentar os outros dois. Com 3 vivos, quem cai no "bye" enfrenta o **fantasma** (cópia do tabuleiro) de um dos outros dois, alternado por rodada; o fantasma nunca recebe dano de jogador. Com 2 vivos, enfrentam-se sempre.
- **Bots (v0.13 — 6 perfis):** determinísticos, atribuídos por seed+jogador (os 3 bots de uma partida recebem perfis distintos); knobs em `config.bots`:
  - **guloso** — compra a mais cara que pode, prioriza pares, melee na frente / ranged atrás (o baseline do MVP);
  - **economista** — garante corpo em campo e depois poupa múltiplos de 5 pelos juros; libera tudo na rodada 5 ou com HP ≤ 5;
  - **rolador** — caça completadores de par com reroll (1/turno, piso de 5 elixir) para fundir cedo;
  - **colecionador** — pontua ofertas e escala o time pela cobertura de thresholds de trait;
  - **flex** — compra/funde como o rolador e usa trait só como desempate ao escalar ("as traits saem das unidades fortes que deu para comprar");
  - **streaker (v0.13)** — lose-streak-econ: guarda elixir e mantém o board fraco de propósito para acumular juros + bônus de derrota, e faz o *spike* (larga tudo como o rolador) quando o HP fica arriscado (≤ 5) ou na rodada 6. É o análogo do economista para o **eixo de streak** — existe para medir o arquétipo (§8.0).
  - **Achados de design** (fusão domina o meta; juros fracos para o arquétipo econômico) foram aprofundados na Fase 3 — ver §3.4, §8. Winrates por perfil atuais (**re-medidos na v0.19** com seeds de fato independentes): flex 43,6% · rolador 37,9% · guloso 22,7% · **streaker 19,9%** · economista 16,1% · colecionador 9,5% (`npm run balance`, 3 seeds-base × 1500). O streaker validou que **streak sustenta um arquétipo econômico viável** (§3.3, §8.0).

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

Layout vertical (mobile-first): barra superior com HP e avatar dos 4 jogadores → tabuleiro ao centro → banco (4 slots) → loja (3 ofertas + botão de reroll + elixir atual). Gestos: arrastar da loja para o banco/campo compra; arrastar cópia sobre cópia funde; arrastar para a loja vende. **Durante a batalha, a loja continua comprável** (comprar, rerolar e vender); posicionar/fundir no tabuleiro ficam só na preparação, porque o campo está em combate na tela.

Decisões de UX da v0.3 (conforme implementação):

- **Comprar soltando sobre uma cópia idêntica funde direto** (compra + fusão num gesto); se a fusão for inválida, a unidade fica no banco e o motivo aparece num toast.
- **Lock da loja (v0.15):** botão de cadeado 🔒/🔓 ao lado do reroll; travar mantém as ofertas na próxima rodada (moldura âmbar sinaliza). Ver §3.3 para a regra (as ofertas seguem reservadas do pool).
- **Timer de preparação** de 30s (`config.prep.seconds`) com o botão "Batalhar" pulando a espera; o timer zera a cada rodada.
- A batalha é resolvida instantaneamente pelo motor e a UI reproduz os eventos. Durante o playback, a loja mostra as **ofertas da rodada que acabou de jogar** e segue comprável; as ofertas só trocam (e a renda só entra) quando a próxima preparação começa. No motor isso é `playRound` dividido em `resolveRound` (prep→battle: bots, batalha, dano) e `beginPrep` (battle→prep: renda + loja nova) — `playRound` = os dois em sequência, para CLIs e testes.
- Erros de validação nunca são pré-checados pela UI: a ação vai ao motor e a recusa vira toast — garante que a regra mora num lugar só.
- Jogador eliminado antes do fim: as rodadas restantes dos bots são resolvidas instantaneamente para fechar o pódio.

---

## 7. Roadmap

| Fase | Entrega | Critério de aceite | Status |
|---|---|---|---|
| 1. Sim headless | `/core` + `/data` rodando batalhas no Node | 1000 batalhas com mesma seed produzem resultado idêntico; testes de trait passando | ✅ concluída |
| 2. Protótipo jogável | UI React completa, partida vs 3 bots | Partida inteira jogável no celular, início ao fim, sem crash | ✅ concluída (13/07/2026) |
| 3. Balanceamento | simulação em massa + **ablação causal** + sonda de capstone | ver critério revisado abaixo | em andamento — unidades ✅, magnitude de trait ✅ (v0.19), **custo de montagem ⚠ (§3.10)** |
| 4. Multiplayer | Colyseus, salas de 4, servidor simula; **costura de identidade + convidado (§10)** | 4 clientes reais completam uma partida sincronizada | ✅ concluída (20/07/2026) — servidor e cliente no ar |
| 5. Meta | contas reais (upgrade do convidado, §10), progressão, "Rulers", cosméticos, amigos | fora do escopo deste documento | — |

**Critério da Fase 3 (revisado na v0.6).** O critério original — "nenhuma unidade/trait com winrate isolado > 60%" — vale para **unidades**, cujo winrate isolado é medido sem viés, e nelas já está **atendido**. Para **traits**, aquela medida estima o custo dos membros e não o bônus (§3.4), então foi substituída por três testes:

| # | Teste | Instrumento | Estado |
|---|---|---|---|
| 1 | Winrate isolado de cada unidade em 40–60% | `npm run balance` | ✅ atendido (16/16) |
| 2 | **Mais de um EIXO viável**: nenhum eixo com >2× a taxa de 1º lugar de outro, medido pelo bot que joga MELHOR cada eixo (redação nova abaixo) | `npm run balance` (perfis) | ⚠ trait 45,8% · fusão 35,4% · economia 19,3% → **2,37×** (v0.19) |
| 3 | Efeito causal de um trait ≈ o das fusões que as mesmas unidades comprariam | `npm run ablation` (traits + fusão) | ✅ **atendido na v0.19**: ✓3 mediano +10,3 a +11,8 pp vs fusão 1★→2★ +8,8 a +9,2 |
| 4 | Breakpoints numa faixa de ativação em que perseguí-los custa algo | `npm run balance` (coluna ativação) | ⚠ 0 mortos, mas amplitude de 10× entre traits (2,1% a 21,2%) — é custo de membro, §3.10 |
| 5 | **Comprometer-se com um trait não pode custar mais do que rende** (novo, v0.19) | `npm run capstone-probe` | ⚠ −8 a −9 pp com gasto normal |

**Correção da v0.7 — o benchmark de um trait é a fusão, não os outros traits.** O critério da v0.6 ("nenhum trait com efeito causal > 2× a mediana do seu threshold") repetia, mais sutilmente, o erro que a v0.6 corrigiu: media traits contra traits, ignorando a alternativa real do jogador. Ele apontava o Dorminhoco — e mandaria nerfar o **único** trait que compete com fundir, deixando o meta ainda mais morto e o relatório verde (§3.4). Um critério que aprova o jogo ficando pior está errado, não o jogo.

O teste 2 é o que de fato bloqueia a fase: é a forma mensurável da pergunta (b) do §9. Ele não se resolve com calibração — thresholds 2/3 foram testados e não o moveram (§3.4), e a matriz de custos endereça equidade, não relevância. É decisão de design (§8).

**Redação do teste 2 (reescrita na v0.19, decisão do Felipe).** A versão anterior media o spread entre **bots**, e o roster mistura duas coisas: perfis que representam uma estratégia jogada bem, e perfis que existem como instrumento e **jogam mal por construção**. Medir o critério contra estes últimos é medir contra um espantalho — o mesmo erro que a §3.10.7 documenta, só que dentro do critério de aceite. *Não pode haver bot que joga mal de propósito dentro daquilo que o teste se propõe a medir.*

O teste passa a ser sobre **eixos**, cada um representado pelo bot que o joga melhor:

| eixo | representante | por que ele |
|---|---|---|
| trait | `capstone` | compromete-se com um trait e rola atrás dos membros — a melhor versão do eixo |
| fusão | `flex` | funde como o rolador e usa trait como desempate: o jeito que se joga de verdade |
| economia | `streaker` | lose-streak-econ; o economista é a versão mais fraca do mesmo eixo |

**Critério: nenhum eixo com mais de 2× a taxa de 1º lugar de outro.**

`guloso` (baseline ingênuo) e `colecionador` (espalha cobertura pelos oito traits, comprando unidades ruins de traits que nunca fecha) **continuam no roster** — dão variedade de oponente e o piso ingênuo — mas são **instrumentos, fora do critério**, e o relatório deve dizer isso em vez de deixar implícito.

**Efeito da reescrita:** o número sai de **7,4×** para **2,37×**. Cerca de cinco daqueles pontos eram artefato de medir contra um espantalho; os 2,37 que sobram são desequilíbrio real — o eixo de trait está mesmo à frente, e o piso é o econômico. **O teste segue reprovado, agora por uma razão verdadeira.**

**Revisão da v0.19 — o teste 3 passou a ser atendido, e isso reorienta a fase.** Com o instrumento corrigido, o efeito causal do ✓3 (+10,3 a +11,8 pp) **supera** o da fusão 1★→2★ (+8,8 a +9,2): o critério que a v0.7 escreveu como o alvo do balanceamento está cumprido, e mesmo assim o teste 2 piorou (3,1× → 4,6×). Isso é informação, não contradição: **a magnitude do bônus deixou de ser a variável explicativa.** O teste 5 é a variável que restou — comprometer-se custa −8 a −9 pp *antes* de qualquer bônus entrar na conta, porque montar a comp obriga a comprar pior. Daí a proposta do §3.10 atacar o preço da entrada (matriz ALVO) junto com o prêmio da saída (habilidade ✓4), e não mais só o prêmio.

**Fora do escopo do MVP:** habilidades ativas por unidade (v0.2), **trait econômico** estilo Goblin do Merge Tactics — ex. "Mercador: 2/4 em campo geram +1/+2 elixir por rodada" — candidato forte para a segunda leva de conteúdo (v0.2), itens/equipamentos, Modifiers por partida, Rulers, PvE/creeps, progressão entre partidas, monetização.

---

## 8. Questões em aberto

> **Reordenação da v0.19 — a raiz mudou de lugar.** Da v0.7 até aqui esta lista dizia que a raiz era *"a irrelevância estratégica dos traits diante da fusão"*: o bônus era pequeno demais para valer o compromisso. Com o instrumento corrigido (topo), **o bônus não é mais o menor** — o ✓3 mediano vale mais que uma fusão 1★→2★. A raiz é o **custo de montagem**: comprometer-se cobra −8 a −9 pp *antes* do bônus entrar, porque perseguir membros obriga a comprar pior, e nos quatro traits caros a comp quase nunca fecha (ativação ~2%). O conserto proposto está no **§3.10** e ataca as duas pontas: matriz ALVO (preço da entrada) + habilidade ✓4 (prêmio da saída). A decisão 1 (matriz), rebaixada na v0.11 e descartada na v0.12, **volta à mesa por uma razão diferente da que a derrubou** — atingibilidade, não equidade.

**Abertas (bloqueiam a Fase 3).** A v0.7 reordenou esta lista: a raiz é **a irrelevância estratégica dos traits diante da fusão** (decisão 0). As decisões 1 e 2, que a v0.6 tratava como o caminho, resolvem equidade e ativação — problemas reais, mas nenhum dos dois move o meta (§3.4, teste do ✓3). Elas continuam válidas; deixaram de ser prioritárias.

**Nota lateral — streaks abriram o eixo ECONÔMICO (v0.13), não o de trait.** O bônus de renda por streak (§3.3) criou um arquétipo econômico viável: o bot `streaker` (lose-streak-econ) fica em **19,9%** de 1º lugar (re-medido na v0.19; ~24% era a medida antiga), acima do economista e o **melhor arquétipo não-fusão do roster**. Mas isso é **ortogonal** à decisão 0: o teste 2 (abaixo) é limitado pelo *pior* perfil, e o pior segue sendo o **colecionador (9,5%, eixo de trait)**, que o streak não toca. Ou seja, streak conserta um dos três eixos prometidos (§9b) — o econômico — e **reduz o problema a um só**: o de trait. A decisão 0 continua sendo a raiz.

0. **Fazer traits competirem com fundir (a raiz).** Uma fusão vale +11,7 pp com 2 unidades; um ✓4 vale +9,6 pp com 4 (§3.4). Enquanto isso valer, trait **como meta** não existe — quem persegue thresholds (colecionador) ganha 12,3%, o pior do roster. Trait **de graça** já vale +4 pp (flex 38,3% vs rolador 34,1%, mesma compra, trait só desempatando), então o alvo não é "fazer o trait valer alguma coisa" — é **fazer valer o preço que ele cobra**.

   **Diagnóstico fechado (v0.9 + v0.10): é uma CONJUNÇÃO — atingibilidade E magnitude.** Testadas as duas alavancas isoladas e juntas (`npm run redesign-probe`, 2 seeds × 1500). Sozinhas, nenhuma move o meta: magnitude (buff ×2,5 → ✓4 vale +17,4 pp, acima de uma fusão) falha porque o ✓4 é **inatingível** (<1% de ativação — paga o custo, não coleta o prêmio); atingibilidade (✓3, que ressuscita a ativação de 7→1 breakpoints mortos) falha porque o bônus no tamanho atual não vale o que se abre mão. **Juntas (✓3 + buff), funcionam:** é a primeira condição em que comprometer *paga* (bot-λ sobe com λ, 28→31%; colecionador 13–14%, o melhor). **Existe um caminho de tuning — não é obrigatório construir habilidades.** Caminhos, agora ordenados pela evidência:
   - **✓3 + aumento calibrado do bônus (o conserto medido).** ✓3 torna o breakpoint alcançável junto com fundir (3 distintas + 3 slots para fundir num campo de 6); o buff faz valer a pena. Barato e reversível (só `traits.json`). **Magnitude varrida (`redesign-probe --magnitude`, 2 seeds × 1500): o cruzamento é ×2,0.** ×1,0 (✓3 puro) não paga; ×1,5 fica na fronteira (paga numa seed, empata na outra); **×2,0 paga nas duas** (comprometer sobe +1,5 pp, colecionador 12–14%) e o ganho de ×2,5 sobre ×2,0 é marginal (colecionador +0–1 pp) enquanto o feel salta (dano +60% → +75%). Alvo: **×2,0**. Ressalva de implementação: ×2,0 *uniforme* infla demais alguns efeitos (renda ✓4 2→4/rodada, despertar 1,8×) — a aplicação real deve tunar **por efeito** em torno dessa magnitude, não multiplicar tudo em bloco. A **matriz de custos (decisão 1) é ortogonal**: conserta equidade/ativação entre traits, não move o meta e não acrescenta por cima do ✓3+buff — opcional, por outra razão;
   - **Dar mecânica às traits via um capstone ✓4 (RESERVADO — forma travada, construção adiada).** É o caminho para o *segundo arquétipo* (comp de trait dedicada co-igual à fusão): ✓3+buff cria o primeiro eixo saudável (colher com empurrão), não ainda o segundo (colecionador ~12% ainda perde para flex 39%/rolador 34%). A **forma decidida**: um terceiro breakpoint **✓4** (thresholds 2/3/4), alcançado colecionando os **4 membros** do trait (a matriz 4×4 dá exatamente 4 por trait), que dispara uma **habilidade** — *não* um stat. Por que habilidade e não número: um stat ✓4 ativa <1% (não dá para calibrar — §3.4) e um bônus grande e raro reintroduz o swing que a v0.11 tirou; o valor de comprometer-se até o fim tem de vir de mecânica ("nunca apenas +stat flat", `GDD-tema-gatos.md`). **Sequência travada:** (1) ✓3+buff — feito (v0.11); (2) **matriz de custos** — desmancha o swing residual e torna os 4 membros colecionáveis (barateando-os); (3) **✓4 = habilidade** — a habilidade nasce *junto* com o tier, já colecionável. Adicionar um ✓4 vazio/placeholder antes não adianta o passo 3 (a habilidade traz o próprio tier) e só cria conteúdo morto. É a mudança mais cara e **não pode ser iniciada sem uma passada de design neste GDD antes** — definir o que cada habilidade *faz* (regra do `CLAUDE.md`);
   - **Nerfar a fusão** (`config.json`: `statMultPerStar`) — o parâmetro mais acoplado do jogo (afeta duração, economia, dano ao jogador) e uma decisão de fundação (§3.2). Último recurso, num jogo cuja fantasia central é fundir; o tuning acima ataca o mesmo alvo sem nivelar por baixo.

1. **Equalizar a matriz de custos.** **⚠ CONSTRUÍDA, MEDIDA E DESCARTADA na v0.12 (ver topo):** aplicada de fato sobre o buff, ela mata o "comprometer paga" — a equidade serve ao flex (colhedor), não ao comprometido. Não é o próximo tempo. O texto abaixo (o plano) segue válido *se* um redesign futuro a justificar por outra razão; o reescalonamento de stats está caracterizado. A amplitude 5–13 (§3.4) é grande demais para ser intencional. Existe solução de custo-mínimo que a reduz a 9–10 preservando **todas as artes prontas**, mantendo Chibiu/Jerred em custo 4, sem saltos ≥3 e sem alterar a distribuição do elenco (4×c1, 4×c2, 5×c3, 3×c4 — as odds da loja seguem válidas): 8 unidades mexidas (Frajolinha 1→2, Telhudo 2→3, Zé Matin 1→3, Savannah 3→1, Pinsher 1→3, Siamês 2→1, Neko 3→2, Fantasma 3→1).

   **Por que primeiro:** a matriz resultante é quase-latina — dá a cada trait a mesma *distribuição* {1,2,3,4}, não apenas a mesma soma. Logo os oito traits passam a ter **✓2 = 3, ✓3 = 6, ✓4 = 9–10 simultaneamente**: ela é **invariante ao threshold** que for escolhido depois, e nenhum trabalho é refeito. O ganho maior é que ela torna a decisão 2 mais simples — com custos iguais não há o que compensar, e o threshold pode ser **uniforme** para os oito. (Descartada — e agora **medido** (`redesign-probe --thresholds`, 2 seeds × 1500, sobre matriz equalizada + buff): o misto *uniforme ✓3 domina fracamente*. Testados "carries no ✓4" (Selvagem/Caçador/Dorminhoco) e o inverso "utilitárias no ✓4", ambos contra ✓3 uniforme. O colecionador fica igual em todos (~11–13%, dentro do ruído) — a estrutura de threshold não move o meta, o buff é que faz —, mas **cada trait deixada em ✓4 vira conteúdo morto**: 3 breakpoints mortos no misto, 8 no ✓4 uniforme, contra **0 no ✓3 uniforme**. Um ✓4 (4 distintas) não ativa nem equalizado nem buffado. E, como o custo está equalizado, a premissa invertida vira efeito: deixar as **carries** no ✓4 é pior — trava as traits fortes atrás de um breakpoint que ninguém alcança, enquanto deixar as fracas no ✓4 só empata com o uniforme somando conteúdo morto. Nenhum misto ganha do ✓3 uniforme; todos perdem em ativação. A decisão de ir uniforme está confirmada por dado.)

   **Custo real:** é a mudança mais cara na mesa. Custo e stats andam juntos (Fantasma a custo 1 com HP 1350 quebra a curva de poder), então os stats das 8 precisam ser reescritos junto; e há tema a fechar com `GDD-tema-gatos.md` (Savannah é raça cara indo a custo 1) e com a regra de arte 5 (complexidade visual sinaliza raridade).

2. **O ✓4 continua existindo (depois).** Hoje 7 dos 8 ✓4 ativam em <1% e nenhum ajuste numérico muda isso (§3.4); equalizar a matriz sozinha também não (✓4 a custo ~10 → ~0,2%). Alavancas, da menos para a mais invasiva:
   - **thresholds 2/3 uniformes** — sobre a matriz equalizada, ✓3 custaria 6 para todos; barato de testar (só `traits.json`) e reversível. Estimativa de ativação: 3–8%, **extrapolada** dos ✓2 reais — a curva ajustada é de ✓4 e três unidades distintas são mais fáceis que quatro por um fator não medido. Risco: ✓2 e ✓3 ficam a uma unidade de distância e o ✓2 pode degenerar em passagem;
   - **limite de campo** acima de 6 nas rodadas finais — mexe no `config.json` e no equilíbrio da economia;
   - **reduzir o poder da fusão** (×1,8/estrela) — ataca a raiz: o ✓4 perde para a fusão porque exige 4 unidades *distintas* enquanto a fusão quer cópias, e num campo de 6 as duas são excludentes (✓3 as tornaria compatíveis: 3 slots de trait + 3 para fundir). É a decisão mais cara e afeta o jogo inteiro;
   - **aceitar o ✓4 como raro**, assumindo-o como conquista de fim de partida e calibrando-o como tal.

   Vale medir o ✓3 uniforme sobre a matriz **atual** antes de investir no redesign do elenco — não para reordenar as decisões, mas para confirmar que a ativação responde como a curva prevê. Se não responder, o alvo da matriz muda, e é melhor descobrir com 5 minutos de teste do que depois de reescrever oito gatos.

3. ~~**Nerf do Dorminhoco**~~ — **cancelado na v0.7.** A v0.6 o apontou como "o único desbalanceado, ~2× a mediana" comparando-o com os outros traits. Contra a fusão — a alternativa real — ele é o único perto de ser uma escolha racional (+20,3 pp, quando o necessário é ~+23), e os outros seis é que estão fracos (§3.4). Nerfá-lo teria matado o único trait que competia com fundir, com o relatório aprovando. Se algo mudar aqui, é para **cima** nos outros seis — o que é a decisão 0.

**Anteriores:**

4. **Nome do jogo** — "Merge Arena" é provisório; "Gatos Táticos" é o codinome em uso.
5. **Tempo da fase de preparação** — 30s é o chute inicial; ajustar em playtest (Merge Tactics é mais rápido que TFT justamente aqui).
6. **Reroll** — manter a 1 elixir ou remover para simplificar ainda mais? Decidir em playtest.
7. ~~**Tema e direção de arte**~~ — resolvido: tema felino autoral (`docs/GDD-tema-gatos.md`, regras de arte no `CLAUDE.md`).

---

## 9. Validação (perguntas do playtest da Fase 2)

O protótipo terá sucesso se, jogando contra bots: (a) a partida terminar em menos de 10 minutos; (b) existir mais de uma composição viável para vencer; (c) reposicionar unidades entre rodadas mudar visivelmente o resultado; (d) o jogador sentir vontade de jogar "só mais uma".

**Playtest inicial (13/07/2026, celular via rede local):** roda liso, sem crash — critério de aceite da Fase 2 atendido. Duração observada com o dano da v0.2 era curta (5–8 rodadas), o que motivou a recalibração da seção 3.6.

**Pergunta (b) — respondida pela simulação (v0.6), e a resposta é "não".** Em 1000 partidas, a única linha vencedora é poder bruto por elixir: Chibiu leva **59,1% das partidas em que aparece** (baseline 25%), custo 4 fica em 44–59% de 1º lugar contra 24–28% de custo 1–2, e o bot **colecionador** — o único perfil que persegue thresholds de trait — é o **pior** colocado (12,3%). Perseguir traits é hoje uma estratégia punida, o que confirma e agrava o achado de §4 ("fusão domina o meta") e é coerente com o conteúdo morto de §3.4. O jogo promete três eixos (economia, traits, posicionamento) e entrega um. Resolver isso é a decisão em aberto §8.1.

---

## 10. Identidade, sessão e multiplayer — a costura entre Fase 4 e Fase 5 (v0.18, PROPOSTA)

> **Status: IMPLEMENTADA (v1 convidado, Fase 4)** — decisões em 10.7; robustez e reconexão na v0.21 (topo). O texto abaixo é a proposta como foi aprovada. Esta seção define a *costura de identidade* que a Fase 4 (multiplayer) precisa desenhar para que a Fase 5 (contas, amigos, cosméticos) seja aditiva, não um retrofit. É reação à pergunta "começamos o multiplayer só por seed de sala, ou já alinhamos com criação de contas?".

### 10.1 O princípio: identidade é uma costura, separada do netcode

Três coisas vinham sendo tratadas como uma só. Separá-las é a decisão inteira:

| Peça | Risco | Depende de | Fase |
|---|---|---|---|
| **Netcode** (servidor autoritativo, sala de 4, timer de prep, sync de estado, reconexão, bot assume ao cair) | **Alto** — é o desconhecido; onde o projeto pode travar ou pivotar | nada | 4 |
| **Identidade** (quem é o jogador: id estável + apelido; login) | Baixo — problema resolvido, muita solução de prateleira | um backend (o próprio servidor de jogo) | 4 (convidado) → 5 (conta) |
| **Social / cosmético** (amigos, inventário, skins, progressão) | Baixo | identidade | 5 |

O **netcode não sabe nem se importa** se o jogador é "convidado #1234" ou "a conta do Felipe". Ele só precisa de um `accountId` **opaco** + um `displayName`. Essa é a costura permanente. Desenhada assim desde o dia 1:

- **v1 (Fase 4):** identidade = **convidado** — id gerado no 1º acesso, guardado no device; jogador escolhe um apelido. Entra em sala por código.
- **v2 (Fase 5):** identidade = **conta real** (email/senha ou OAuth) *anexada ao mesmo `accountId`*. Sala, matchmaking, batalha — **idênticos**. Cosméticos e amigos penduram nesse `accountId`, que já existe.

É o modelo dos jogos da Supercell: joga na hora como convidado, linka a conta depois. **Nada é descartável** — a costura é definitiva; só o *provider* por trás dela troca.

**Por que não contas-completas-primeiro:** (1) front-loada o risco errado — contas são bolt-on de baixo risco, netcode é o desconhecido; se o modelo de timer/reconexão precisar de repensada, é melhor descobrir antes de gastar semanas em fluxo de senha; (2) contas sem netcode não entregam o objetivo declarado ("testes mais reais, não só com bots") — isso é netcode; (3) guardar credencial é passivo real (LGPD, segurança de senha, superfície de vazamento) que não se quer num pré-alpha; convidado tem passivo ~zero; (4) cosmético/amigo sem base de jogadores é container vazio.

**Por que não sala-por-seed pura:** ter *só* seed de sala sem identidade nenhuma é o que seria descartável. Note que **sala por código não é o descartável** — lobby privado com amigos é feature permanente (todo jogo lançado mantém). O erro seria usar a sala/seed *como* identidade.

### 10.2 Modelo de dados

- **`Account`** = `{ accountId (opaco, estável, gerado no 1º acesso), displayName, createdAt, provider: 'guest' | 'email' | 'oauth', cosmetics? (Fase 5), friends? (Fase 5) }`. Os campos de Fase 5 nascem ausentes; adicioná-los não mexe na costura.
- **`Session`** = token que liga uma conexão a um `accountId` e autentica as requisições ao servidor.
- **Em partida:** o **servidor** mantém o mapa `seat (0–3) ↔ accountId`. O `Match` do core **continua usando `playerId = índice de assento`** e não conhece `accountId` — recebe só o `displayName` para exibição (já é o que faz hoje via `opts.nomes` em [useMatch.ts](src/ui/state/useMatch.ts)). Isso preserva a regra nº 1 do projeto: identidade e rede vivem fora do `/core`; o core continua TypeScript puro e determinístico.

### 10.3 Providers e upgrade de convidado → conta

- **v1 `guest`:** id gerado no 1º acesso, persistido no device (localStorage); apelido escolhido pelo jogador. Sem PII, sem senha → passivo ~zero. Suficiente para "testar com pessoas reais".
- **v2 `email` / `oauth`:** anexa a credencial ao **mesmo `accountId`** → o convidado vira conta **sem perder nada**. Amigos e cosméticos, criados na Fase 5, penduram no `accountId` que já existe desde a v1.
- **Persistência do guest (decisão de custo, adiável):** a v1 pode ser **puro client-side** (localStorage) para começar rápido. Opcional e posterior: uma linha leve de guest no DB do servidor, para o id sobreviver à limpeza de localStorage ou troca de device. Não bloqueia os testes.

### 10.4 O que entra em cada fase

- **Fase 4 (agora):** a costura + identidade de **convidado** + **sala por código** como feature real + servidor mapeando `seat ↔ accountId`. **Sem DB de contas obrigatório.** (Netcode em si — timer de prep, `viewFor`, protocolo de ação — é o corpo da Fase 4; ver §7 e a proposta 4a–4d discutida fora do GDD.)
- **Fase 5 (depois):** contas reais, upgrade guest→conta, amigos, cosméticos/inventário, progressão entre partidas — tudo pendurado no `accountId`.

### 10.5 Regras invioláveis da costura (as armadilhas a não cometer)

1. **Nunca usar seed, apelido ou assento COMO identidade.** O `accountId` é a única identidade; é opaco e estável desde o dia 1.
2. **Assento (0–3) é efêmero — por-partida.** Nunca hardcodar "jogador = índice de assento" como se fosse identidade persistente. O servidor traduz entre os dois.
3. **Sala por código é feature permanente**, não mecanismo de identidade.
4. **Cosmético e amigo penduram no `accountId`** — nunca no assento nem na sala.
5. **Visão por jogador (`viewFor`)** — público (boards, HP, streak; o scouting já expõe) vs. privado (loja, banco) — pertence ao netcode da Fase 4; o servidor filtra o estado por `accountId` antes de enviar. Referenciado aqui porque é o outro lugar onde "quem é o jogador" importa.

### 10.6 Infra e passivo

O servidor de jogo (Colyseus na Railway/Fly/Render, conforme §7) **já é** o futuro backend de contas — mesma casa, **sem infra desperdiçada**. Adiar credenciais para a Fase 5 reduz superfície de segurança e passivo LGPD enquanto o jogo é pré-alpha. O PWA segue na Vercel apontando para o servidor via env var (a Vercel não segura WebSocket persistente).

### 10.7 Decisões da v1 (decididas — 20/07/2026)

- **Persistência do guest:** ✅ **só localStorage.** Sem backend/DB na Fase 4; o id do convidado vive no device. Trade-off aceito: limpar o navegador ou trocar de device perde o id — curado na Fase 5 pelo upgrade para conta.
- **Transporte de estado:** ✅ **Colyseus + broadcast de JSON simples** (estado pequeno; menos complexidade que o Colyseus Schema).
- **Entrada na v1:** ✅ **só sala por código** — caminho mais curto para testar com gente real; matchmaking público fica para depois.
- **Ciclo de vida da sala (v0.20 — corrige "sala = partida"):** ✅ **a sala SOBREVIVE ao fim da partida.** Antes, o `startMatch` dava `lock()` e nunca destravava (`started` nunca voltava a false): a sala continuava viva mas fechada, e jogar de novo exigia criar OUTRA e redistribuir o código — atrito social a cada ~8 min. Agora o pódio online tem **"Jogar de novo"** → devolve a sala ao **lobby, mesmo código** (`returnToLobby`: `unlock()` + `started=false`). A próxima partida começa como a primeira: **o anfitrião toca "Iniciar"** (ou a sala enche com 4 humanos), com **seed nova** a cada partida (repetir a seed repetiria loja e modificador). **Não há auto-início por prontidão** — a v0.20 chegou a ter um (`allReadyForNext`: começava quando todos os conectados pediam revanche), mas jogando **sozinho com bots** "todos os conectados prontos" era verdade no clique e a partida reiniciava na hora, **sem passar pelo lobby** — o oposto do pedido. Trocado por início manual: sozinho você vê o lobby (com o código, para chamar alguém), e em grupo o anfitrião controla o ritmo. O `readyForNext` sobrou só como **indicador** (✓/⏳ por assento: quem já voltou do resultado); não dispara nada. Quem caiu/saiu pode **voltar pelo mesmo código** nesse intervalo. **Host = menor assento conectado** (não mais fixo no assento 0): o criador da sala podia sair e deixá-la sem quem inicie. Regras puras (host, prontidão) em `server/lobby.ts` com testes; nenhuma toca no core. Armadilha do lado do cliente, paga na verificação: o `useRemoteMatch` vive na casca e **não** remonta com a tela de partida (que tem `key={matchNonce}`) — sem zerar `view`/`phase`/`round` na virada de `matchNonce`, a 2ª partida nascia lendo o `phase:'over'` da 1ª, gastava o registro-único-de-perfil gravando a partida anterior (dedupe descartava) e **a 2ª não entrava no histórico**. Verificado: duas partidas seguidas na mesma sala, ambas gravadas, código idêntico entre elas.
- **Apelido:** ✅ **livre, com colisões permitidas** (ok em sala privada); unicidade só se/quando houver contas (Fase 5). **Editável em dois lugares (v0.20):** o painel de online e a tela de histórico (§11) — até a v0.20 só o painel de online o pedia, então quem jogava apenas contra bots ficava `Convidado` para sempre, sem onde trocar. O fallback do cliente (`Convidado`) e o do servidor (`Jogador N`, por assento) são **diferentes de propósito**: num lobby de 4, quatro "Convidado" não distinguem ninguém e o número do assento sim.

**Atualização v0.8:** a resposta continua "não", mas com um detalhe que o viés de confronto escondia. O melhor perfil hoje é o **flex** (38,3%), que funde como o rolador (34,1%) e usa trait **só como desempate** entre unidades de valor igual — os ~4 pp de diferença são o valor de um trait que não custa nada. A composição vencedora segue sendo uma só (poder bruto + fusão), então (b) não mudou; o que mudou é saber que o problema do trait é **preço**, não efeito. As perguntas (c) e (d) seguem abertas e dependem de playtest humano.

---

## 11. Persistência e pontuação (v0.20)

Até a v0.19 o jogo não lembrava de nada: a sala era a partida (§10) e a partida era o mundo. Não havia motivo para abrir o app duas vezes. Esta seção decide **o que persiste, onde, e o que deliberadamente NÃO persiste ainda**.

A decisão é **em duas camadas, nesta ordem** — e a ordem só é barata por causa da §10.7: a conta real da Fase 5 anexa email/OAuth ao **mesmo `accountId`** do convidado, então nada do que se grava hoje precisa ser reconciliado depois.

### 11.1 Camada 1 — perfil local (IMPLEMENTADA)

Uma **linha por partida terminada**, do ponto de vista de um jogador, guardada no device:

```
MatchResult = { matchId, accountId, mode, placement, rounds, modifier, comp, at }
```

- **`mode`** separa `bots` de `online`. As estatísticas dos dois **nunca se somam**: colocação média contra bot e contra humano não são a mesma grandeza, e a média das duas não significa nada. (Mesmo cuidado das armadilhas de método da Fase 3 — um número que mistura duas populações parece saudável e não mede coisa alguma.)
- **`rounds` é quando a partida acabou PARA ELE**, não a duração total: quem é eliminado na rodada 5 não jogou as 10 rodadas que os bots levaram para decidir o 1º lugar.
- **`comp`** é fotografada **antes** da batalha. A eliminação devolve as unidades ao pool e zera o board (`match.ts`), então depois não há o que gravar. Guarda `{unitId, stars}`, não só o id: sem a estrela o histórico teria de desenhar tudo como 1★, e num autobattler a carry 3★ costuma ser a história inteira da partida.
- **`matchId`** (= `modo:seed`) é chave de deduplicação. A gravação é **idempotente**: o app roda em `StrictMode` (efeitos disparam duas vezes em dev) e a tela online pode reentregar a mesma visão numa reconexão.

**Agregação:** `matches`, contagem por colocação, sequência atual e melhor sequência de **top-2** (num campo de 4, o corte positivo é a metade — análogo ao top-4 de 8 do TFT). O agregado é **incremental**, somado a cada partida, e por isso NÃO depende da janela do histórico: o device retém as últimas 50 linhas para exibição, mas "partidas jogadas" e "melhor sequência" continuam corretos depois da 51ª.

**Momento da gravação:** exatamente quando a fase vira `'over'`, nas duas telas. Partida **abandonada** (fechar a aba antes do fim) **não grava** — um 4º lugar que o jogador não jogou é pior que dado nenhum.

Onde mora: `src/core/record.ts` (tipo + agregação pura, sem DOM — mesma prateleira de `view.ts` e `actions.ts`, importável pela UI **e** pelo servidor) e `src/ui/profile.ts` (o adaptador de localStorage, que é o **único pedaço descartável** quando o servidor virar a fonte de verdade).

**Onde aparece:** uma **tela própria** (`StatsScreen`), aberta por um chip discreto no canto da Home — modos em abas, os quatro números, a **distribuição de colocação**, os gatos mais jogados e a lista de partidas com a comp. Mais a linha de marco no pódio, o mesmo componente nas duas telas de partida.

A distribuição existe porque **a média sozinha esconde o jogador**: 2,5 tanto pode ser "sempre 2º e 3º" quanto "metade 1º, metade 4º" — em autobattler, dois jogadores opostos com a mesma média. É a mesma razão pela qual o TFT mostra a distribuição, e não só o *average placement*.

**A tela não pode confiar no histórico.** Ele sobrevive aos dados: este projeto já trocou uma leva inteira de gatos, e `unitById` **lança** em id desconhecido. Uma partida antiga apontando para um gato removido derruba a tela inteira — o filtro tem de ser aplicado **na origem**, uma vez, e não em cada lugar que lê a comp (filtrar só a lista deixa os ids mortos entrarem pelo ranking de unidades, que lê as mesmas comps; foi o que aconteceu na primeira versão).

### 11.2 O que a Camada 1 deliberadamente NÃO faz: rating

**Não existe rating/MMR local.** Pontuação competitiva é autoritativa: nasce no servidor ou não nasce. Um número calculado no cliente é forjável e — pior — divergiria do número do servidor no dia do login, produzindo o "seu rank mudou sozinho" que queima confiança de uma vez. Local guarda **estatística descritiva**; ranking é a Camada 2.

### 11.3 Camada 2 — rating no servidor (PROPOSTA, depende do deploy)

A unidade de pontuação é a **colocação**, não a vitória: num campo de 4, top-2 é positivo e 3º/4º é negativo. Duas formas, em ordem de complexidade:

- tabela soma-zero: 1º +9 / 2º +3 / 3º −3 / 4º −9;
- **Elo pareado**: cada partida vira 6 duelos (C(4,2)) com K/6 — se auto-calibra e escala melhor.

**A armadilha específica deste jogo: as salas completam com bot** (§10). Rating contra bot é lixo — *a menos* que o bot tenha rating fixo, e aqui existe esse número **medido** (§7: capstone 49,6% · flex 33,1% · rolador 31,9% · streaker 20,1% · … · colecionador 6,7%), o que quase nenhum jogo tem. Ainda assim, **v1 não rateia partida com bot**; a âncora medida é a saída *se* as salas raramente encherem, não o ponto de partida.

Infra: Postgres na Railway (onde o servidor já vai morar, §10.6), duas tabelas — `account` (accountId, apelido, rating, jogos) e `match_result` (a mesma linha da §11.1). **Não usar SQLite em arquivo**: container de PaaS é efêmero e o rank sumiria no primeiro redeploy.

### 11.4 `match_result` como dado de balanceamento — e o aviso

A tabela `match_result` é o primeiro dataset **humano** do projeto: toda a Fase 3 foi medida bot-vs-bot. Mas ele é **OBSERVACIONAL**, e portanto sujeito à **armadilha nº 1** (§3.10): winrate por trait em partida real mede o custo dos membros **e** a escolha do jogador, não o bônus. Serve para *o que as pessoas jogam* — taxa de escolha, ativação real dos breakpoints, distribuição de duração. **Não serve para causalidade**; a ablação continua sendo a régua. Registrado aqui antes de existir para não virar a 7ª armadilha.

### 11.5 Migração para conta real (Fase 5)

No primeiro login, as linhas locais **já têm** o `accountId` que a conta vai herdar (§10.7): o merge é upload, não reconciliação. Por isso cada linha carrega o `accountId` além do envelope — se o id do device mudar (localStorage limpo), as linhas órfãs não sobem como se fossem de outra pessoa.

### 11.6 Decidido vs em aberto

- ✅ **Decidido:** perfil local agora; sem rating local; bots e online separados; abandono não conta; agregado incremental (imune à janela); histórico em **tela própria**, com a Home guardando só o chip de entrada.
- ⏳ **Em aberto (Felipe):** a forma do rating (tabela vs Elo pareado); se partida com bot entra no rating usando a âncora medida; e se a janela de 50 partidas cresce (os agregados são imunes a ela, mas "gatos mais jogados" e a lista não — os dois dizem "nas últimas N registradas").
