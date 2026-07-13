// ── Matemática de PIXELS do grid hexagonal (pointy-top, odd-r). ─────────────
// Só geometria de tela: converte célula → centro em px e gera o polígono do
// hexágono. Topologia (vizinhos/distância) continua exclusiva do core
// (src/core/grid.ts, regra 4 do projeto).

import type { Cell } from '../core/types.js';

export interface HexLayout {
  /** raio do hexágono (centro → vértice) */
  r: number;
  /** largura de um hex (lado a lado) */
  hexW: number;
  /** altura de um hex (ponta a ponta) */
  hexH: number;
  /** dimensões totais do tabuleiro em px */
  width: number;
  height: number;
  /** centro da célula em px (odd-r: linhas ímpares deslocadas à direita) */
  center(c: Cell): { x: number; y: number };
}

export function hexLayout(cols: number, rows: number, r: number): HexLayout {
  const hexW = Math.sqrt(3) * r;
  const hexH = 2 * r;
  return {
    r,
    hexW,
    hexH,
    width: hexW * (cols + 0.5),
    height: hexH * (0.75 * (rows - 1) + 1),
    center(c: Cell) {
      return {
        x: hexW * (c.col + 0.5 * (c.row & 1)) + hexW / 2,
        y: hexH * (0.75 * c.row) + hexH / 2,
      };
    },
  };
}

/** Raio que faz um grid cols×rows caber numa largura em px. */
export function radiusForWidth(widthPx: number, cols: number): number {
  return widthPx / (cols + 0.5) / Math.sqrt(3);
}

/** clip-path do hexágono pointy-top (percentuais, para CSS). */
export const HEX_CLIP =
  'polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)';
