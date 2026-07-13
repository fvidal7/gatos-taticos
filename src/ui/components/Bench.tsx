import { loadConfig } from '../../core/data.js';
import type { PlayerState } from '../../core/types.js';
import { UnitChip } from './UnitChip.js';

interface Props {
  player: PlayerState;
}

/** Banco de reservas (slots do config). */
export function Bench({ player }: Props) {
  const slots = loadConfig().player.benchSlots;
  return (
    <div className="bench">
      {Array.from({ length: slots }, (_, i) => {
        const unit = player.bench[i];
        return (
          <div key={i} className="bench-slot" data-bench-slot={i}>
            {unit && (
              <div className="bench-unit" data-uid={unit.uid}>
                <UnitChip unitId={unit.unitId} stars={unit.stars} sizePx={52} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
