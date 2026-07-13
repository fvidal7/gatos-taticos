// Tabuleiro da fase de preparação: a METADE local do jogador (rows 0–3),
// frente (row local 0) para cima. Coordenadas locais em tudo — a conversão
// para globais é assunto do motor (regra 6); aqui só espelhamos PIXELS.

import { useLayoutEffect, useRef, useState } from 'react';
import { loadConfig } from '../../core/data.js';
import { hexLayout, radiusForWidth, HEX_CLIP } from '../hex.js';
import type { Cell, PlayerState } from '../../core/types.js';
import { UnitChip } from './UnitChip.js';

export function useElementWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

/** Centro em px da célula LOCAL, com a frente (row 0) no topo. */
export function localCellCenter(
  cell: Cell,
  layout: ReturnType<typeof hexLayout>,
  rowsPerSide: number,
): { x: number; y: number } {
  // parity/stagger seguem a linha GLOBAL correspondente do lado A
  const p = layout.center({ col: cell.col, row: rowsPerSide - 1 - cell.row });
  return { x: p.x, y: layout.height - p.y };
}

interface Props {
  player: PlayerState;
  boardLimit: number;
}

export function PrepBoard({ player, boardLimit }: Props) {
  const cfg = loadConfig();
  const { cols, rowsPerSide } = cfg.grid;
  const [ref, width] = useElementWidth<HTMLDivElement>();

  const r = width > 0 ? radiusForWidth(width, cols) : 0;
  const layout = hexLayout(cols, rowsPerSide, r);

  const cells: Cell[] = [];
  for (let row = 0; row < rowsPerSide; row++) {
    for (let col = 0; col < cols; col++) cells.push({ col, row });
  }

  return (
    <div className="board-wrap">
      <div className="board-count">
        campo {player.board.length}/{boardLimit}
      </div>
      <div ref={ref} className="board" style={{ height: layout.height || undefined }}>
        {width > 0 &&
          cells.map((cell) => {
            const { x, y } = localCellCenter(cell, layout, rowsPerSide);
            return (
              <div
                key={`${cell.col},${cell.row}`}
                className={`hex-cell${cell.row === 0 ? ' hex-front' : ''}`}
                data-cell={`${cell.col},${cell.row}`}
                style={{
                  width: layout.hexW - 3,
                  height: layout.hexH - 3,
                  left: x - layout.hexW / 2 + 1.5,
                  top: y - layout.hexH / 2 + 1.5,
                  clipPath: HEX_CLIP,
                }}
              />
            );
          })}
        {width > 0 &&
          player.board.map((placed) => {
            const { x, y } = localCellCenter(placed.cell, layout, rowsPerSide);
            const size = layout.hexW * 0.78;
            return (
              <div
                key={placed.unit.uid}
                className="board-unit"
                data-uid={placed.unit.uid}
                style={{ left: x - size / 2, top: y - size / 2 }}
              >
                <UnitChip unitId={placed.unit.unitId} stars={placed.unit.stars} sizePx={size} />
              </div>
            );
          })}
      </div>
    </div>
  );
}
