# Gatos Táticos — GDD do Tema (v0.1)

Complemento temático ao GDD do jogo base (`docs/GDD.md`). Define origens,
classes, unidades e mecânicas globais do tema felino. Números de
balanceamento são placeholders a validar no motor de simulação.

> **Estado de implementação (GDD v0.4, leva 1)**: origens Rua/Selvagem/Burguês
> e classes Arranhadores/Bolas de Pelo/Caçadores estão NO JOGO (versões MVP dos
> efeitos — a mecânica assinatura completa de cada trait vem com o sistema de
> habilidades). Místico/Internet + Dorminhoco/Curioso são a leva 2. Thresholds
> do MVP: 2/4 (2/4/6 fica para quando o limite de campo comportar). Fusão: 2
> cópias (decisão travada do GDD base).

## Estrutura

Cada unidade tem **1 Origem + 1 Classe** (lendárias podem quebrar a regra).
Breakpoints padrão: **2/4/6** (Merge Tactics pode usar 2/4 apenas, conforme
número de slots do tabuleiro mobile).

Princípio: toda trait tem uma **mecânica assinatura**, nunca apenas +stat flat.

---

## Origens

### Gatos de Rua — Sobrevivência
- A cada X s vivos, ganham armadura e roubo de vida acumulativos.
- Breakpoint alto: a primeira morte de um Gato de Rua por rodada é negada
  ("sete vidas").
- Identidade: escala se o combate durar.

### Gatos Burgueses — Economia
- Geram ouro extra por rodada; breakpoint alto: juros adicionais ou "presentes"
  (componentes de item aleatórios).
- Identidade: sacrifica poder imediato por scaling econômico.

### Gatos de Apartamento — Território
- Bônus defensivos enquanto no hexágono inicial; se deslocados, fúria
  temporária ("me tiraram do meu lugar").
- Identidade: tanque com interação de posicionamento.

### Gatos Selvagens — Frenesi
- Attack speed acumulativo a cada ataque (stacking).
- Breakpoint alto: abates ativam "zoomies" (reset parcial de cooldown).

### Gatos Místicos (Egípcios) — Poder de habilidade
- Mana extra / amplificação de habilidade.
- Breakpoint alto: "bênção de Bastet" (efeito de time a definir).

### Gatos da Internet — Caos
- Efeito aleatório poderoso no início de cada combate.
- Alto risco/variância. **Visual: todos bípedes (regra de arte).**

### Gatos Pretos — Sorte/Azar
- Inimigos que os atacam têm chance de errar; aliados adjacentes ganham
  chance de crítico.

### Origens candidatas (backlog)
- **Fazenda — Trabalhadores:** stacks permanentes de stats a cada rodada
  sobrevivida (escala a partida inteira).
- **Piratas — Saque:** chance de roubar ouro/componente temporário em abates.
- **Fantasmas — Pós-morte:** deixam espírito que ataca por X s com fração do
  dano; breakpoint alto: último Fantasma vivo ressuscita 1x.

---

## Classes

### Arranhadores (assassinos)
Pulam para a linha de trás; crítico; aplicam sangramento.

### Bolas de Pelo (tanques)
HP e resistências; breakpoint alto: ao morrer, cospem bola de pelo com slow
em área.

### Caçadores (atiradores)
Dano à distância; bônus contra o inimigo com menos HP.

### Ronronadores (suportes)
Ronronar cura aliados adjacentes em área.

### Miadores (magos/controle)
Habilidades em área; "miado das 3h" = stun/debuff em área.

### Dorminhocos (mecânica única)
Começam o combate dormindo (intocáveis ou com alta resistência); acordam após
X s com stats muito amplificados. Decisões de timing/posicionamento.

### Curiosos
No início do combate, "derrubam algo da mesa": objeto cai em hexágono inimigo
(dano/atordoamento). Escala com estrelas.

### Classes candidatas (backlog)
- **Ninjas:** invisíveis nos primeiros segundos.
- **Ladrões de Comida:** curam-se por parte do dano ("mordiscada");
  breakpoint: roubam buffs.
- **Vocalistas:** empilham debuffs sonoros (redução de dano, lentidão de mana).

---

## Catálogo de unidades

### Com arte pronta (assets/sprites/)
| Unidade | Custo | Origem/Classe | Nota |
|---|---|---|---|
| Caramelo (raça: vira-lata) | 1 | Rua/Arranhador | apelo BR imediato |
| Gatinho Laranja | 1 | Internet/Curioso | bípede; derruba copo |
| Bengal | 2 | Selvagem/Caçador | 1★/3★ prontos (progressão por folhagem) |
| Persa | 3 | Burguês/Bola de Pelo | referência de estilo |
| Ragdoll | 3 | Apartamento/Dorminhoco | silhueta "desligada" comunica a mecânica |
| Najia (raça: Mau Egípcio) | 4 | Místico/Caçador | referência de estilo |

### Planejadas (sem arte)
| Unidade | Custo | Origem/Classe | Gancho |
|---|---|---|---|
| Frajola de Beco | 1 | Rua/Bola de Pelo | |
| Munchkin | 1 | Apartamento/Ronronador | |
| Siamês | 2 | Burguês/Miador | |
| Tuxedo | 2 | Preto/Arranhador | |
| Gato Gordo | 2 | Apartamento/Bola de Pelo | HP altíssimo, AS baixíssimo |
| Sphynx | 3 | Místico/Miador | |
| Gata Prenha | 3 | Rua/Ronronadora | ao morrer invoca 2-3 filhotes |
| Gata Tricolor | 3 | Preta/Vocalista | maneki-neko lore |
| Maneki-Neko | 3 | Burguês/? | "acena" e gera ouro |
| Maine Coon | 4 | Selvagem/Bola de Pelo | o gigante |
| Norueguês da Floresta | 4 | Rua/Bola de Pelo | |
| Gato de Botas | 4 | Pirata/Arranhador | ⚠️ usar conto original (domínio público), NÃO o visual DreamWorks |

### Lendárias (custo 5, mecânica própria)
| Unidade | Mecânica |
|---|---|
| Gato de Schrödinger (Místico) | 50%: esquiva total / 50%: dano dobrado |
| O Laranja (Internet) | comportamento caótico diferente a cada combate |
| Bastet (Místico/Ronronador) | 1ª morte revive Místicos aliados com fração de HP |
| Dom Bigodes (Burguês) | joga moedas; dano escala com ouro atual |

---

## Mecânicas globais candidatas

- **Caixas de Papelão:** loot cai em caixas no tabuleiro; gatos adjacentes a
  caixas ganham bônus ("se cabe, é meu").
- **Catnip (item):** frenesi temporário + "atordoado de amor" nos segundos
  finais. Risco/recompensa.
- **Camuflagem do Bengal (candidata):** o visual 3★ coberto de folhagem
  suporta uma mecânica "não pode ser alvo nos primeiros X s" — avaliar.

## Pendências de design
- Definir valores numéricos de todos os breakpoints (via simulação em massa).
- Completar a matriz Origem × Classe: cada origem precisa de unidades
  espalhadas por vários custos; garantir 2-3 composições "gancho" óbvias para
  jogador novo.
- Decidir conjunto de traits do MVP (sugestão: Rua, Burguês, Selvagem).
