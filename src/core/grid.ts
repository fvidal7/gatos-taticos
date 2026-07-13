// ── Grid hexagonal (odd-r offset, pointy-top). ─────────────────────────────
// Armazenamos células como (col, row) offset e convertemos para axial/cubo
// apenas para calcular distância. Referência: Red Blob Games / Hexagonal Grids.
// Todo o resto do motor acessa o tabuleiro por esta interface — se um dia
// quisermos trocar a topologia, só este arquivo muda.

import type { Cell } from './types.js';

export interface Grid {
  cols: number;
  rows: number;
  inBounds(c: Cell): boolean;
  /** Os até 6 vizinhos válidos, em ordem fixa e determinística. */
  neighbors(c: Cell): Cell[];
  /** Distância hexagonal (em células). Adjacentes = 1. */
  distance(a: Cell, b: Cell): number;
  key(c: Cell): string;
}

// Direções odd-r: [par, ímpar] — a ordem é fixa de propósito (determinismo).
const DIRS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  // linhas pares (row % 2 === 0): [dCol, dRow]
  [[+1, 0], [0, -1], [-1, -1], [-1, 0], [-1, +1], [0, +1]],
  // linhas ímpares
  [[+1, 0], [+1, -1], [0, -1], [-1, 0], [0, +1], [+1, +1]],
];

function toAxial(c: Cell): { q: number; r: number } {
  return { q: c.col - ((c.row - (c.row & 1)) >> 1), r: c.row };
}

export function createGrid(cols: number, rows: number): Grid {
  const inBounds = (c: Cell): boolean =>
    c.col >= 0 && c.col < cols && c.row >= 0 && c.row < rows;

  return {
    cols,
    rows,
    inBounds,
    neighbors(c: Cell): Cell[] {
      const dirs = DIRS[c.row & 1];
      const out: Cell[] = [];
      for (const [dc, dr] of dirs) {
        const n = { col: c.col + dc, row: c.row + dr };
        if (inBounds(n)) out.push(n);
      }
      return out;
    },
    distance(a: Cell, b: Cell): number {
      const pa = toAxial(a);
      const pb = toAxial(b);
      const dq = pa.q - pb.q;
      const dr = pa.r - pb.r;
      return (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) / 2;
    },
    key: (c: Cell) => `${c.col},${c.row}`,
  };
}
