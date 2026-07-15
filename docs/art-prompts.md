# Gatos Táticos — Prompts de Arte (Gemini)

Pipeline validado em 2026-07-13. Seguir à risca para manter consistência.

## Processo

1. **Sessão/chat limpo por unidade** (contexto acumulado causa vazamento —
   ex.: almofadas do Persa apareceram em outras unidades).
2. **Anexar imagem de referência aprovada** (Persa ou Mau) com:
   `same art style and same quadruped posture as this reference image`.
3. Gerar 3-4 variações, escolher a melhor.
4. **Teste de legibilidade em 80px** antes de aprovar (montagem lado a lado
   com as já aprovadas; silhuetas e paletas devem se distinguir).
5. Recortar: `python tools/cut_sprites.py <png> -o assets/sprites`.
6. Registrar o prompt exato que funcionou neste arquivo.

## Master Prompt (template)

```
Cute cartoon cat with chibi proportions for a mobile autochess game,
[UNIT DESCRIPTION], [PALETTE], full body on all four paws, natural quadruped
cat posture, [POSE], [INTENSITY], 3/4 front view, big expressive eyes, thick
clean dark outlines, flat colors with soft cel shading, simple readable
silhouette, centered, isolated on plain solid white background, no floor
shadow, no props, no text, NOT anthropomorphic, NOT standing upright on two
legs, mobile game asset style, high quality 2D illustration
```

Slots:
- `[UNIT DESCRIPTION]` — descrição física + 1-2 acessórios marcantes.
  Descrever SILHUETA, não detalhes finos (somem em 80px).
- `[PALETTE]` — paleta da origem (tabela abaixo).
- `[POSE]` — verbos de ação quadrúpede: crouching low on four paws / mid-stride
  prowling on four paws / lying flat on the ground / sitting upright.
  (Evitar "standing" — induz pose bípede.)
- `[INTENSITY]` — nível de estrela: 1★ = poucos acessórios; 3★ = acessórios
  multiplicados (ex.: Bengal coberto de folhagem e musgo). NÃO gerar
  personagem diferente, só intensificar.

**Exceção — origem Internet:** unidades bípedes por design. Remover as
negações "NOT anthropomorphic / NOT standing upright" e "quadruped", usar
"standing upright on two legs, expressive cartoon mascot pose".

## Paletas por origem

```
Rua:         warm alley tones, orange, brown, faded red bandana accents
Burguês:     cream, gold, burgundy, navy blue, luxury accents
Apartamento: soft pastels, light pink, baby blue, cozy beige
Selvagem:    deep green, earthy brown, amber, jungle accents
Místico:     egyptian gold, lapis lazuli blue, turquoise, ivory
Internet:    bright saturated orange, meme-style vivid colors
Preto:       black, purple, silver moon accents
```

Regra de legibilidade: além da paleta, garantir contraste de VALOR
(claro/escuro) entre unidades parecidas — em 80px o olho lê valor antes de
padrão (caso Bengal escuro vs Mau claro).

## Prompts aprovados

### Caramelo — raça: vira-lata caramelo (Rua/Arranhador)
```
[UNIT] = scrappy caramel-colored mixed breed street cat, torn ear, confident
smirk, small scar over eyebrow, faded red bandana around neck, claws out
[POSE] = mid-stride prowling on four paws
[PALETTE] = warm alley tones, caramel orange, brown, faded red accents
```

### Persa Burguês (Burguês/Bola de Pelo) — REFERÊNCIA DE ESTILO
```
[UNIT] = round fluffy white persian cat, smug expression, tiny gold monocle
and burgundy bowtie, sitting on a small velvet cushion, very round plump
silhouette
[POSE] = sitting upright
[PALETTE] = cream, gold, burgundy, navy blue, luxury accents
```
Nota: a almofada é EXCLUSIVA do Burguês (marcador de identidade da origem).
Nas demais unidades, incluir "standing on plain ground, no cushion, no props
under the cat".

### Ragdoll Dorminhoco (Apartamento/Dorminhoco)
```
[UNIT] = large relaxed ragdoll cat with blue eyes, half-asleep droopy
expression, tiny sleeping cap, cartoon ZZZ letters above head (not bubbles)
[POSE] = lying completely flat and limp on the ground, melted like liquid,
all four legs sprawled
[PALETTE] = soft pastels, cream, light brown points, baby blue, cozy beige
```

### Bengal Caçador (Selvagem/Caçador)
```
[UNIT] = athletic bengal cat with dark leopard rosette spots, intense angry
focused hunting eyes, lean muscular silhouette, leaves accessory
[POSE] = crouching low on four paws, pounce-ready
[PALETTE] = deep amber-brown (darker than Mau), earthy brown, deep green
jungle accents
[INTENSITY 1★] = small leaf accessory behind ear
[INTENSITY 3★] = covered in leaves, vines and moss all over body and tail
(camouflage look)
```

### Najia — raça: Mau Egípcio (Místico/Caçador) — REFERÊNCIA DE ESTILO
```
[UNIT] = elegant spotted egyptian mau cat, pale cream-gold coat, golden
egyptian collar necklace and small ankh pendant, mystical glowing turquoise
eyes, regal pose like a bastet statue
[POSE] = sitting upright
[PALETTE] = egyptian gold, lapis lazuli blue, turquoise, ivory
```

### Gatinho Laranja (Internet/Curioso) — BÍPEDE (regra da origem Internet)
```
[UNIT] = chaotic orange tabby kitten, wide crazy eyes with tiny pupils,
mid-action knocking a glass cup off with one paw, mischievous open-mouth grin
[POSE] = standing upright on two legs, expressive cartoon mascot pose
[PALETTE] = bright saturated orange, white belly, vivid meme-style colors
```

## Solução de problemas

| Sintoma | Correção |
|---|---|
| Saiu bípede | Trocar "standing" por verbo quadrúpede; reforçar negações; anexar referência |
| Almofada/prop indevido | Sessão limpa + "no props under the cat" |
| Fundo sujo/sombra | "pure flat white background, no floor shadow" |
| Estilo desviou | Anexar Persa ou Mau como referência de estilo |
| Duas unidades confundem em 80px | Diferenciar por VALOR (claro/escuro) e silhueta, não por padrão |
| Recorte comeu brilho branco interno | Subir WHITE_THRESHOLD 235 → 245 em tools/cut_sprites.py |
