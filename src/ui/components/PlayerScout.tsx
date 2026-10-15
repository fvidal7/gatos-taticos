// Scout de oponente (bottom sheet). Abre ao TOCAR num card de jogador na
// PlayersBar. Mostra o tabuleiro do jogador (read-only), seus traits ativos e
// HP — o eixo de posicionamento que o gênero (TFT/Merge Tactics) expõe para
// permitir counterplay. Só apresenta; recebe a visão JÁ derivada (offline: do
// Match; online: da MatchView, onde o board é público), então serve os dois
// modos sem conhecer rede nem estado.
//
// O tabuleiro é o canteiro 2.5D da preparação em miniatura (board25.ts), com
// os gatos em pé — o mesmo desenho que o jogador vê no próprio campo.

import { loadConfig } from '../../core/data.js';
import type { Cell, PlacedUnit } from '../../core/types.js';
import { resolveTraits } from '../../core/traits.js';
import { traitIcon } from '../icons/pixel.js';
import { traitColor } from '../traitColor.js';
import { hexLayout, localCellCenter, radiusForWidth } from '../hex.js';
import { BOARD_SQUASH, DEPTH_PER_R, FIG_PER_HEXW, figBox, tileStyle } from '../board25.js';
import { useElementWidth } from '../useElementSize.js';
import { PixelIcon } from './PixelIcon.js';
import { UnitFigure } from './UnitFigure.js';

/** Espaço acima da fileira da frente para a arte e as estrelas, em pegadas. */
const PAD_TOP_PER_FIG = 0.95;
/** Largura máxima do canteiro na ficha: maior que isso, o scout vira tela cheia. */
const MAX_BOARD_W = 320;

interface Props {
  nome: string;
  board: PlacedUnit[];
  hp: number;
  alive: boolean;
  placement: number | null;
  maxHp: number; // efetivo (com modificador, v0.16)
  isMe: boolean;
  onClose(): void;
}

export function PlayerScout({ nome, board, hp, alive, placement, maxHp, isMe, onClose }: Props) {
  const cfg = loadConfig();
  const { cols, rowsPerSide } = cfg.grid;
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const r = width > 0 ? radiusForWidth(Math.min(width - 16, MAX_BOARD_W), cols) : 0;
  const ready = r > 0;
  const layout = hexLayout(cols, rowsPerSide, r, BOARD_SQUASH);
  const depth = Math.round(r * DEPTH_PER_R);
  const fig = layout.hexW * FIG_PER_HEXW;
  const padTop = Math.round(fig * PAD_TOP_PER_FIG);

  const cells: Cell[] = [];
  for (let row = 0; row < rowsPerSide; row++) {
    for (let col = 0; col < cols; col++) cells.push({ col, row });
  }

  const active = resolveTraits(
    board.map((b) => ({ unitId: b.unit.unitId, stars: b.unit.stars, cell: b.cell })),
  ).active.filter((t) => t.activeThreshold !== null);

  const label = isMe ? 'Você' : nome;

  return (
    <div className="sheet-overlay" onPointerDown={onClose}>
      <div className="sheet scout" onPointerDown={(e) => e.stopPropagation()}>
        <button className="btn btn-close sheet-close" onClick={onClose} aria-label="Fechar">
          <PixelIcon name="close" size={18} />
        </button>

        <div className="scout-head">
          <div className={`player-avatar scout-avatar${isMe ? ' scout-avatar-me' : ''}`}>{nome[0]}</div>
          <div className="scout-title">
            <span className="scout-name">{label}</span>
            <span className="scout-sub">
              {alive ? (
                <>
                  <PixelIcon name="heart" size={18} />
                  {hp}/{maxHp}
                </>
              ) : (
                <>
                  <PixelIcon name="skull" size={18} />
                  Eliminado · {placement}º lugar
                </>
              )}
            </span>
          </div>
        </div>

        {active.length > 0 && (
          <div className="scout-traits">
            {active.map((t) => (
              <span
                key={t.traitId}
                className="trait-chip trait-on"
                style={{ ['--tc' as string]: traitColor(t.traitId) }}
              >
                <span className="trait-chip-icon">
                  <PixelIcon name={traitIcon(t.traitId)} size={18} />
                </span>
                <span className="trait-chip-name">{t.nome}</span>
                <span className="trait-chip-prog">{t.count} ✓</span>
              </span>
            ))}
          </div>
        )}

        {board.length === 0 ? (
          <p className="scout-empty">Sem unidades em campo</p>
        ) : (
          <div ref={ref} className="scout-board-wrap">
            <div
              className="board board25 scout-board"
              style={ready ? { width: layout.width, height: padTop + layout.height + depth } : undefined}
            >
              {ready &&
                cells.map((cell) => {
                  const { x, y } = localCellCenter(cell, layout, rowsPerSide);
                  return (
                    <div
                      key={`${cell.col},${cell.row}`}
                      className={`tile25${(cell.col + cell.row) % 2 ? ' tile-alt' : ''}${cell.row === 0 ? ' tile-front' : ''}`}
                      style={tileStyle(x, y, layout, depth, padTop)}
                    />
                  );
                })}
              {ready &&
                board.map((placed) => {
                  const { x, y } = localCellCenter(placed.cell, layout, rowsPerSide);
                  return (
                    <div
                      key={placed.unit.uid}
                      className="board-unit"
                      style={{ ...figBox(x, y, fig, padTop), zIndex: 10 + placed.cell.row }}
                    >
                      <UnitFigure
                        unitId={placed.unit.unitId}
                        stars={placed.unit.stars}
                        sizePx={fig}
                        idleSeed={placed.unit.uid}
                      />
                    </div>
                  );
                })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
