// Painel de detalhes da unidade (bottom sheet). Abre ao TOCAR numa unidade
// (loja/banco/campo). Só apresenta — deriva tudo do core: stats escalados por
// estrela (stats.ts) e descrições de trait (traits.json via loadTraits).

import { loadTraits, unitById } from '../../core/data.js';
import { scaledStats } from '../../core/stats.js';
import { traitColor } from '../traitColor.js';
import { UnitChip } from './UnitChip.js';

interface Props {
  unitId: string;
  stars: number;
  onClose(): void;
}

export function UnitDetails({ unitId, stars, onClose }: Props) {
  const def = unitById(unitId);
  const stats = scaledStats(def, stars);
  const traits = loadTraits().filter((t) => def.traits.includes(t.id));

  return (
    <div className="sheet-overlay" onPointerDown={onClose}>
      <div className="unit-details" onPointerDown={(e) => e.stopPropagation()}>
        <button className="sheet-close" onClick={onClose} aria-label="Fechar">
          ✕
        </button>

        <div className="details-head">
          <UnitChip unitId={unitId} stars={stars} sizePx={64} />
          <div className="details-title">
            <span className="details-name">{def.nome}</span>
            <span className="details-sub">
              Custo {def.custo} ⚗{stars > 1 ? ` · ${'★'.repeat(stars)}` : ''}
            </span>
          </div>
        </div>

        <div className="details-stats">
          <div className="stat"><span>HP</span><b>{stats.hp}</b></div>
          <div className="stat"><span>ATK</span><b>{stats.atk}</b></div>
          <div className="stat"><span>Vel.</span><b>{stats.attackSpeed.toFixed(2)}/s</b></div>
          <div className="stat"><span>Alcance</span><b>{stats.alcance === 1 ? 'Corpo a corpo' : stats.alcance}</b></div>
        </div>

        <div className="details-traits">
          {traits.map((t) => (
            <div key={t.id} className="details-trait">
              <span className="details-trait-name" style={{ color: traitColor(t.id) }}>{t.nome}</span>
              <ul>
                {t.thresholds.map((th) => (
                  <li key={th.count}>
                    <span className="th-count">({th.count})</span> {th.desc ?? ''}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
