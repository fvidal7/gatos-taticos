// ── Geometria de TELA do tabuleiro 2.5D (preparação e batalha) ──────────────
// Só pixels: o plano achatado na projeção (hexLayout com squash), a peça
// extrudada de cada hex e onde o gato pisa. Topologia segue no core (regra 4).
// Ver docs/direcao-visual.md.

import type { HexLayout } from './hex.js';

/** Achatamento vertical do plano (1 = visto de cima; menor = câmera mais baixa). */
export const BOARD_SQUASH = 0.76;
/** Espessura da peça (lateral à mostra), em fração do raio do hex. */
export const DEPTH_PER_R = 0.32;
/** Folga entre peças, em px: vira o rejunte escuro entre as telhas. */
export const TILE_GAP = 3;
/** Pegada do gato no chão, em fração da largura do hex. */
export const FIG_PER_HEXW = 0.86;
/** A base do gato fica a 15% do pé da caixa dele (ver .fig-base). */
export const FIG_FOOT = 0.15;

/**
 * Altura total do tabuleiro por unidade de raio: o plano achatado de `rows`
 * fileiras + a espessura da peça + o espaço em cima para a arte da fileira do
 * fundo (`padTopPerFig`, em pegadas). Divida a altura disponível por isto para
 * achar o maior raio que cabe.
 */
export function heightPerR(rows: number, padTopPerFig: number): number {
  return 2 * BOARD_SQUASH * (0.75 * (rows - 1) + 1) + DEPTH_PER_R + padTopPerFig * FIG_PER_HEXW * Math.sqrt(3);
}

/** Estilo inline da peça extrudada cujo centro de FACE está em (x, y). */
export function tileStyle(x: number, y: number, layout: HexLayout, depth: number, padTop: number): React.CSSProperties {
  const faceH = layout.hexH - TILE_GAP;
  return {
    width: layout.hexW - TILE_GAP,
    height: faceH + depth,
    left: x - layout.hexW / 2 + TILE_GAP / 2,
    top: padTop + y - layout.hexH / 2 + TILE_GAP / 2,
    '--fh': `${faceH}px`,
    '--d': `${depth}px`,
  } as React.CSSProperties;
}

/** Canto da caixa do gato de pegada `fig` que pisa no centro (x, y) da face. */
export function figBox(x: number, y: number, fig: number, padTop: number): { left: number; top: number } {
  return { left: x - fig / 2, top: padTop + y - fig * (1 - FIG_FOOT) };
}
