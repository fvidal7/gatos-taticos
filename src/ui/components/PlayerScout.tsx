// Scout de oponente (bottom sheet). Abre ao TOCAR num card de jogador na
// PlayersBar. Mostra o tabuleiro do jogador (read-only), seus traits ativos e
// HP — o eixo de posicionamento que o gênero (TFT/Merge Tactics) expõe para
// permitir counterplay. Só apresenta; recebe a visão JÁ derivada (offline: do
// Match; online: da MatchView, onde o board é público), então serve os dois
// modos sem conhecer rede nem estado.

import { loadConfig } from '../../core/data.js';
import type { PlacedUnit } from '../../core/types.js';
import { resolveTraits } from '../../core/traits.js';
import { traitColor } from '../traitColor.js';
import { hexLayout, localCellCenter, radiusForWidth, HEX_CLIP } from '../hex.js';
import { useElementWidth } from '../useElementSize.js';
import { UnitChip } from './UnitChip.js';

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
  const r = width > 0 ? radiusForWidth(width, cols) : 0;
  const layout = hexLayout(cols, rowsPerSide, r);

  const cells = [];
  for (let row = 0; row < rowsPerSide; row++) {
    for (let col = 0; col < cols; col++) cells.push({ col, row });
  }

  const active = resolveTraits(
    board.map((b) => ({ unitId: b.unit.unitId, stars: b.unit.stars, cell: b.cell })),
  ).active.filter((t) => t.activeThreshold !== null);

  const label = isMe ? 'Você' : nome;

  return (
    <div className="sheet-overlay" onPointerDown={onClose}>
      <div className="scout" onPointerDown={(e) => e.stopPropagation()}>
        <button className="sheet-close" onClick={onClose} aria-label="Fechar">
          ✕
        </button>

        <div className="scout-head">
          <div className={`player-avatar${isMe ? ' scout-avatar-me' : ''}`}>{nome[0]}</div>
          <div className="scout-title">
            <span className="scout-name">{label}</span>
            <span className="scout-sub">
              {alive ? `${hp}/${maxHp} HP` : `Eliminado · ${placement}º lugar`}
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
                <span className="trait-chip-name">{t.nome}</span>
                <span className="trait-chip-prog">{t.count} ✓</span>
              </span>
            ))}
          </div>
        )}

        {board.length === 0 ? (
          <p className="scout-empty">Sem unidades em campo</p>
        ) : (
          <div className="scout-board-wrap">
            <div ref={ref} className="board scout-board" style={{ height: layout.height || undefined }}>
              {width > 0 &&
                cells.map((cell) => {
                  const { x, y } = localCellCenter(cell, layout, rowsPerSide);
                  return (
                    <div
                      key={`${cell.col},${cell.row}`}
                      className={`hex-cell${cell.row === 0 ? ' hex-front' : ''}`}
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
                board.map((placed) => {
                  const { x, y } = localCellCenter(placed.cell, layout, rowsPerSide);
                  const size = layout.hexW * 0.78;
                  return (
                    <div
                      key={placed.unit.uid}
                      className="board-unit"
                      style={{ left: x - size / 2, top: y - size / 2 }}
                    >
                      <UnitChip unitId={placed.unit.unitId} stars={placed.unit.stars} sizePx={size} />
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
