// Gerador de times aleatórios (seedado) — usado nos scripts de determinismo
// e, na Fase 3, na simulação em massa de balanceamento.

import { createRng } from '../core/rng.js';
import { loadConfig, loadUnits } from '../core/data.js';
import type { UnitPlacement } from '../core/types.js';

export function randomBoard(seed: number, size = 5): UnitPlacement[] {
  const rng = createRng(seed);
  const cfg = loadConfig();
  const units = loadUnits().filter((u) => !u.creep); // creeps não entram em boards aleatórios (v0.17)

  // células locais disponíveis (4 linhas × 5 colunas), embaralhadas
  const cells = rng.shuffle(
    Array.from({ length: cfg.grid.rowsPerSide * cfg.grid.cols }, (_, i) => ({
      col: i % cfg.grid.cols,
      row: Math.floor(i / cfg.grid.cols),
    })),
  );

  const picks = rng.shuffle(units).slice(0, size);
  return picks.map((u, i) => ({
    unitId: u.id,
    // 60% 1★, 30% 2★, 10% 3★
    stars: rng.next() < 0.6 ? 1 : rng.next() < 0.75 ? 2 : 3,
    cell: cells[i],
  }));
}
