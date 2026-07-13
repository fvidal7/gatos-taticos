// ── Drag-and-drop por pointer events (touch + mouse, sem lib). ─────────────
// O chip arrastado vira um "ghost" que segue o ponteiro; os alvos de drop são
// resolvidos por hit-testing (elementsFromPoint) sobre data-attributes:
//   data-cell="col,row"  célula do tabuleiro
//   data-uid             unidade (fusão ao soltar em cima)
//   data-bench           área do banco
//   data-sell            área da loja (vender)
// A UI só traduz gesto → ação do core; validação é toda do Match.

import { useCallback, useRef, useState } from 'react';
import type { Cell } from '../core/types.js';

export type DragPayload =
  | { kind: 'shop'; slot: number; unitId: string }
  | { kind: 'unit'; uid: number; unitId: string; stars: number; from: 'bench' | 'board' };

export type DropTarget =
  | { kind: 'cell'; cell: Cell }
  | { kind: 'unit'; uid: number }
  | { kind: 'bench' }
  | { kind: 'sell' };

export interface DragState {
  payload: DragPayload;
  x: number;
  y: number;
  target: DropTarget | null;
}

function targetAt(x: number, y: number, payload: DragPayload): DropTarget | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const unitEl = el.closest<HTMLElement>('[data-uid]');
    if (unitEl) {
      const uid = Number(unitEl.dataset.uid);
      // ignora a própria unidade arrastada — segue para o que está por baixo
      if (payload.kind === 'unit' && uid === payload.uid) continue;
      return { kind: 'unit', uid };
    }
    const cellEl = el.closest<HTMLElement>('[data-cell]');
    if (cellEl) {
      const [col, row] = cellEl.dataset.cell!.split(',').map(Number);
      return { kind: 'cell', cell: { col, row } };
    }
    if (el.closest('[data-bench]')) return { kind: 'bench' };
    if (el.closest('[data-sell]')) return { kind: 'sell' };
  }
  return null;
}

export function useDnd(onDrop: (payload: DragPayload, target: DropTarget) => void) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const onDropRef = useRef(onDrop);
  onDropRef.current = onDrop;

  const start = useCallback((e: React.PointerEvent, payload: DragPayload) => {
    e.preventDefault();
    const move = (ev: PointerEvent) => {
      setDrag({ payload, x: ev.clientX, y: ev.clientY, target: targetAt(ev.clientX, ev.clientY, payload) });
    };
    const end = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      setDrag(null);
      if (ev.type === 'pointerup') {
        const target = targetAt(ev.clientX, ev.clientY, payload);
        if (target) onDropRef.current(payload, target);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    setDrag({ payload, x: e.clientX, y: e.clientY, target: null });
  }, []);

  return { drag, start };
}
