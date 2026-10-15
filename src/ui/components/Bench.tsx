import { loadConfig } from '../../core/data.js';
import type { PlayerState } from '../../core/types.js';
import type { DragPayload } from '../dnd.js';
import { UnitFigure } from './UnitFigure.js';

interface Props {
  player: PlayerState;
  onDragStart(e: React.PointerEvent, payload: DragPayload): void;
  /** true enquanto um drag pode terminar aqui (compra ou campo→banco) */
  highlight: boolean;
  mergeUid: number | null;
  draggingUid: number | null;
  pulseUid: number | null;
  /** uid escondido durante o reveal do prêmio PvE (chega ao banco só na entrega) */
  hideUid?: number | null;
}

/** Banco de reservas (slots do config): encaixes onde o gato espera em pé. */
export function Bench({ player, onDragStart, highlight, mergeUid, draggingUid, pulseUid, hideUid }: Props) {
  const slots = loadConfig().player.benchSlots;
  return (
    <div className={`bench${highlight ? ' bench-highlight' : ''}`} data-bench>
      {Array.from({ length: slots }, (_, i) => {
        const unit = player.bench[i];
        return (
          <div key={i} className="bench-slot">
            {unit && unit.uid !== hideUid && (
              <div
                className={`bench-unit${unit.uid === mergeUid ? ' merge-target' : ''}${
                  unit.uid === draggingUid ? ' drag-source' : ''
                }`}
                data-uid={unit.uid}
                onPointerDown={(e) =>
                  onDragStart(e, {
                    kind: 'unit',
                    uid: unit.uid,
                    unitId: unit.unitId,
                    stars: unit.stars,
                    from: 'bench',
                  })
                }
              >
                <UnitFigure
                  unitId={unit.unitId}
                  stars={unit.stars}
                  sizePx={50}
                  pulse={unit.uid === pulseUid}
                  idleSeed={unit.uid}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
