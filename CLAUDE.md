# Gatos Táticos — CLAUDE.md

Handoff do planejamento feito no Claude.ai (chat) para desenvolvimento no Claude Code.
Última atualização: 2026-07-13.

## O projeto

**Gatos Táticos** é um autochess para browser e mobile, inspirado em TFT e Merge
Tactics, com tema 100% felino: unidades são gatos, traits são arquétipos de gato.

Estado atual:
- **Phase 1 (concluída):** GDD v0.2 + motor de batalha headless em TypeScript
  (simulação sem UI). ⚠️ O código do motor e o GDD v0.2 originais NÃO estão
  neste pacote — copiar do repositório/arquivos existentes do Felipe para cá
  antes de começar.
- **Tema (concluído nesta sessão):** design de traits/unidades do tema Gatos
  (ver `docs/GDD-tema-gatos.md`) + 7 sprites prontos (ver `assets/sprites/`).
- **Phase 2 (PRÓXIMO PASSO — trabalho a fazer aqui no Code):**
  1. UI React do tabuleiro consumindo o motor headless
  2. Integrar os sprites de `assets/sprites/`
  3. Playtest em mobile (viewport ~380px; unidades renderizam a ~60-80px)

## Stack e preferências

- Next.js + React + Vercel (stack padrão do Felipe); motor em TypeScript puro,
  desacoplado da UI (manter headless — a UI só consome estado da simulação).
- Comunicação: concisa, direto ao ponto, em português. Felipe itera rápido e
  prefere ver resultado funcionando a longas explicações.
- Mobile-first: testar sempre em viewport estreito primeiro.

## Regras de produção de arte (decisões fechadas — não reabrir sem motivo)

1. **Geração:** Gemini (Imagen) com master prompt fixo — ver `docs/art-prompts.md`.
   Sempre em sessão/chat limpo por unidade, com imagem de referência aprovada
   (Persa ou Mau) anexada: "same art style and same quadruped posture as this
   reference".
2. **Trait Internet = bípedes.** Todas as unidades da origem Internet são
   bípedes/antropomórficas de propósito (linguagem visual da trait). Todas as
   demais são quadrúpedes.
3. **Star-up por intensidade de acessórios.** Não gerar arte nova por estrela:
   mesma unidade, com o slot [INTENSITY] do prompt aumentando acessórios
   (ex.: Bengal 1★ = poucas folhas → 3★ = coberto de folhagem/musgo).
   Precedente pronto: `bengal_cacador_1star.png` / `bengal_cacador_3star.png`.
4. **Fundo branco sempre** na geração; recorte com `tools/cut_sprites.py`
   (flood-fill de componentes conectados à borda — protege brancos internos).
   Se brilhos brancos internos vazarem, subir WHITE_THRESHOLD de 235 → 245.
5. **Complexidade visual sinaliza custo/raridade:** custo 1 = 1-2 acessórios;
   custos altos podem ser mais elaborados.
6. Silhuetas devem ser distintas entre si em 80px (teste de legibilidade em
   escala reduzida antes de aprovar qualquer arte nova).

## Assets prontos (assets/sprites/, PNG transparente, recortados)

| Arquivo | Unidade | Origem/Classe | Status |
|---|---|---|---|
| persa_burgues.png | Persa | Burguês / Bola de Pelo | ✅ referência de estilo |
| mau_egipcio.png | Mau Egípcio | Místico / Caçador | ✅ referência de estilo |
| vira_lata_caramelo.png | Vira-lata Caramelo | Rua / Arranhador | ✅ |
| ragdoll_dorminhoco.png | Ragdoll | Apartamento / Dorminhoco | ✅ |
| bengal_cacador_1star.png | Bengal 1★ | Selvagem / Caçador | ✅ |
| bengal_cacador_3star.png | Bengal 3★ | Selvagem / Caçador | ✅ |
| gatinho_laranja.png | Gatinho Laranja | Internet / Curioso | ✅ (bípede por design) |

## Design do tema

Detalhes completos de traits, breakpoints e catálogo de unidades em
`docs/GDD-tema-gatos.md`. Resumo da estrutura:

- Dois eixos por unidade: **Origem** (Rua, Burguês, Apartamento, Selvagem,
  Místico, Internet, Preto, + candidatas Fazenda/Pirata/Fantasma) e
  **Classe** (Arranhador, Bola de Pelo, Caçador, Ronronador, Miador,
  Dorminhoco, Curioso, + candidatas Ninja/Ladrão de Comida/Vocalista).
- Breakpoints padrão 2/4/6; cada trait tem mecânica assinatura, não só stats.
- Valores numéricos dos breakpoints ainda NÃO foram definidos — balancear
  usando o motor de simulação headless (rodar batalhas em massa).

## Tarefas imediatas da Phase 2 (ordem sugerida)

1. Copiar motor headless + GDD v0.2 para este repositório.
2. Tabuleiro React: grid, arrastar unidades do banco pro tabuleiro, render dos
   sprites em célula (~70-80px), barra de vida, indicador de estrelas.
3. Loop mínimo jogável: loja (rolar/comprar), combinar 3 iguais = star-up,
   rodada de combate usando o motor, dano ao jogador.
4. Implementar 2-3 traits do tema no motor (sugestão inicial: Rua, Burguês,
   Selvagem — cobrem sustain, economia e DPS) e validar breakpoints via
   simulação em massa.
5. Playtest mobile.

## Ferramentas

- `tools/cut_sprites.py` — remove fundo branco e recorta sprites.
  Uso: `python tools/cut_sprites.py pasta_com_pngs -o assets/sprites`
  Dependências: Pillow, NumPy, SciPy.
