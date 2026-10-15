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
  /** altura de um hex na TELA (ponta a ponta, já achatada pelo squash) */
  hexH: number;
  /** dimensões totais do tabuleiro em px */
  width: number;
  height: number;
  /** centro da célula em px (odd-r: linhas ímpares deslocadas à direita) */
  center(c: Cell): { x: number; y: number };
}

/**
 * `squash` < 1 achata o plano na vertical: a vista 2.5D do tabuleiro, como se a
 * câmera olhasse de cima em ângulo. É projeção de TELA — os centros já saem
 * achatados, então unidades, números e efeitos posicionados por eles ficam em
 * pé (nada de achatar o tabuleiro inteiro por transform).
 */
export function hexLayout(cols: number, rows: number, r: number, squash = 1): HexLayout {
  const hexW = Math.sqrt(3) * r;
  const hexH = 2 * r * squash;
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

/** Centro em px da célula LOCAL de um tabuleiro de `rowsPerSide` fileiras, com a
 *  frente (row 0) no topo. A paridade das linhas segue a linha GLOBAL
 *  correspondente do lado A, para o escalonamento casar com o da batalha. */
export function localCellCenter(cell: Cell, layout: HexLayout, rowsPerSide: number): { x: number; y: number } {
  const p = layout.center({ col: cell.col, row: rowsPerSide - 1 - cell.row });
  return { x: p.x, y: layout.height - p.y };
}

/** Raio que faz um grid cols×rows caber numa largura em px. */
export function radiusForWidth(widthPx: number, cols: number): number {
  return widthPx / (cols + 0.5) / Math.sqrt(3);
}

/** clip-path do hexágono pointy-top (percentuais, para CSS). */
export const HEX_CLIP =
  'polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)';
