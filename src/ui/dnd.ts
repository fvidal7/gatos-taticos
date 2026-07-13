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
  /** true só depois que o ponteiro passou do limiar — antes disso é um toque em potencial */
  dragging: boolean;
}

// Deslocamento (px) a partir do qual o gesto vira arrasto; abaixo disso é toque.
const DRAG_THRESHOLD = 8;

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

export function useDnd(
  onDrop: (payload: DragPayload, target: DropTarget) => void,
  onTap?: (payload: DragPayload) => void,
) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const onDropRef = useRef(onDrop);
  onDropRef.current = onDrop;
  const onTapRef = useRef(onTap);
  onTapRef.current = onTap;

  const start = useCallback((e: React.PointerEvent, payload: DragPayload) => {
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    let dragging = false; // vira true ao passar do limiar

    const move = (ev: PointerEvent) => {
      if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) < DRAG_THRESHOLD) {
        return; // ainda dentro do limiar — pode ser um toque; não mostra ghost
      }
      dragging = true;
      setDrag({
        payload,
        x: ev.clientX,
        y: ev.clientY,
        target: targetAt(ev.clientX, ev.clientY, payload),
        dragging: true,
      });
    };
    const end = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      setDrag(null);
      if (ev.type !== 'pointerup') return;
      if (!dragging) {
        onTapRef.current?.(payload); // gesto sem deslocamento = toque
        return;
      }
      const target = targetAt(ev.clientX, ev.clientY, payload);
      if (target) onDropRef.current(payload, target);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    // ainda não é arrasto: sem ghost até o ponteiro se mover além do limiar
  }, []);

  return { drag, start };
}
