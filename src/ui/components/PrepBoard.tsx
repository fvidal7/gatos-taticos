// Tabuleiro da fase de preparação: a METADE local do jogador (rows 0–3),
// frente (row local 0) para cima. Coordenadas locais em tudo — a conversão
// para globais é assunto do motor (regra 6); aqui só espelhamos PIXELS.
//
// Vista 2.5D: o plano é achatado na projeção (hexLayout com squash) e cada hex
// é uma peça extrudada — a face é o ::before, a lateral é o próprio elemento.
// As fileiras de baixo vêm depois no DOM e cobrem a lateral das de cima, então
// só a borda do telhado fica à mostra. O hit-test do arrasto continua sendo o
// data-cell (o clip-path recorta também a área de toque).

import { useLayoutEffect, useRef, useState } from 'react';
import { loadConfig } from '../../core/data.js';
import { hexLayout, radiusForWidth } from '../hex.js';
import type { Cell, PlayerState } from '../../core/types.js';
import type { DragPayload } from '../dnd.js';
import { UnitFigure } from './UnitFigure.js';

/** Achatamento vertical do plano (1 = visto de cima; menor = câmera mais baixa). */
export const BOARD_SQUASH = 0.76;
/** Espessura da peça (lateral à mostra), em fração do raio do hex. */
const DEPTH_PER_R = 0.32;
/** Folga entre peças, em px: vira o rejunte escuro entre as telhas. */
const GAP = 3;
/** Pegada do gato no chão, em fração da largura do hex. */
const FIG_PER_HEXW = 0.86;
/** A base do gato fica a 15% do pé da caixa dele (ver .fig-base). */
const FIG_FOOT = 0.15;
/** Espaço acima da fileira da frente para a arte e as estrelas, em pegadas. */
const PAD_TOP_PER_FIG = 0.95;
/** Folga de baixo do .board-wrap25 (padding-bottom no CSS). */
const WRAP_PAD_BOTTOM = 6;

export function useElementSize<T extends HTMLElement>(): [React.RefObject<T | null>, { w: number; h: number }] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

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
  onDragStart(e: React.PointerEvent, payload: DragPayload): void;
  dropCell: Cell | null;
  mergeUid: number | null;
  draggingUid: number | null;
  pulseUid: number | null;
}

export function PrepBoard({ player, boardLimit, onDragStart, dropCell, mergeUid, draggingUid, pulseUid }: Props) {
  const cfg = loadConfig();
  const { cols, rowsPerSide } = cfg.grid;
  // Mede o espaço que o board-wrap (flex: 1) recebeu e escolhe o raio pelo menor
  // dos dois limites, largura e altura. Só pela largura, em tela baixa (360×640)
  // o tabuleiro não cabia: a caixa encolhia como item flex e as peças, que são
  // absolutas, vazavam por cima do banco.
  const [wrapRef, size] = useElementSize<HTMLDivElement>();
  const heightPerR =
    2 * BOARD_SQUASH * (0.75 * (rowsPerSide - 1) + 1) + DEPTH_PER_R + PAD_TOP_PER_FIG * FIG_PER_HEXW * Math.sqrt(3);
  const rW = size.w > 0 ? radiusForWidth(size.w, cols) : 0;
  const rH = size.h > 0 ? (size.h - WRAP_PAD_BOTTOM - 2) / heightPerR : rW;
  const r = Math.max(0, Math.min(rW, rH));
  const width = r > 0 ? size.w : 0;
  const layout = hexLayout(cols, rowsPerSide, r, BOARD_SQUASH);
  const depth = Math.round(r * DEPTH_PER_R);
  const fig = layout.hexW * FIG_PER_HEXW;
  // a arte da fileira da frente (e as estrelas sobre ela) sobe acima do
  // tabuleiro: reserva o espaço em cima para não invadir o painel de traits
  const padTop = Math.round(fig * PAD_TOP_PER_FIG);
  const faceH = layout.hexH - GAP;

  const cells: Cell[] = [];
  for (let row = 0; row < rowsPerSide; row++) {
    for (let col = 0; col < cols; col++) cells.push({ col, row });
  }

  return (
    <div ref={wrapRef} className="board-wrap board-wrap25">
      {/* board-wrap cresce (flex:1) e assenta o telhado embaixo, perto do banco;
          o contador vive DENTRO do .board para acompanhá-lo (senão flutuaria). */}
      <div
        className="board board25"
        style={width > 0 ? { width: layout.width, height: padTop + layout.height + depth } : undefined}
      >
        <div className="board-count">
          Campo <b>{player.board.length}/{boardLimit}</b>
        </div>
        {width > 0 &&
          cells.map((cell) => {
            const { x, y } = localCellCenter(cell, layout, rowsPerSide);
            const isDrop = dropCell !== null && dropCell.col === cell.col && dropCell.row === cell.row;
            return (
              <div
                key={`${cell.col},${cell.row}`}
                className={`tile25${(cell.col + cell.row) % 2 ? ' tile-alt' : ''}${cell.row === 0 ? ' tile-front' : ''}${
                  isDrop ? ' tile-drop' : ''
                }`}
                data-cell={`${cell.col},${cell.row}`}
                style={
                  {
                    width: layout.hexW - GAP,
                    height: faceH + depth,
                    left: x - layout.hexW / 2 + GAP / 2,
                    top: padTop + y - layout.hexH / 2 + GAP / 2,
                    '--fh': `${faceH}px`,
                    '--d': `${depth}px`,
                  } as React.CSSProperties
                }
              />
            );
          })}
        {width > 0 &&
          player.board.map((placed) => {
            const { x, y } = localCellCenter(placed.cell, layout, rowsPerSide);
            const u = placed.unit;
            return (
              <div
                key={u.uid}
                className={`board-unit${u.uid === mergeUid ? ' merge-target' : ''}${
                  u.uid === draggingUid ? ' drag-source' : ''
                }`}
                data-uid={u.uid}
                style={{
                  left: x - fig / 2,
                  top: padTop + y - fig * (1 - FIG_FOOT),
                  // fileira de baixo na frente da de cima (a cena é vista de cima)
                  zIndex: 10 + placed.cell.row,
                }}
                onPointerDown={(e) =>
                  onDragStart(e, { kind: 'unit', uid: u.uid, unitId: u.unitId, stars: u.stars, from: 'board' })
                }
              >
                <UnitFigure unitId={u.unitId} stars={u.stars} sizePx={fig} pulse={u.uid === pulseUid} idleSeed={u.uid} />
              </div>
            );
          })}
      </div>
    </div>
  );
}
