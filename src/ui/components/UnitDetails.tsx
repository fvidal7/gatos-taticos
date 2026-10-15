// Painel de detalhes da unidade (bottom sheet). Abre ao TOCAR numa unidade
// (loja/banco/campo). Só apresenta — deriva tudo do core: stats escalados por
// estrela (stats.ts) e descrições de trait (traits.json via loadTraits).

import { loadConfig, loadTraits, unitById } from '../../core/data.js';
import { scaledStats } from '../../core/stats.js';
import { traitIcon, type IconName } from '../icons/pixel.js';
import { traitColor } from '../traitColor.js';
import { PixelIcon } from './PixelIcon.js';
import { UnitFigure } from './UnitFigure.js';

interface Props {
  unitId: string;
  stars: number;
  /** cópias restantes desta unidade no pool compartilhado (contar cópias é
   *  metade da skill do gênero); omitido = não mostra */
  poolLeft?: number;
  onClose(): void;
}

export function UnitDetails({ unitId, stars, poolLeft, onClose }: Props) {
  const def = unitById(unitId);
  const stats = scaledStats(def, stars);
  const traits = loadTraits().filter((t) => def.traits.includes(t.id));
  const poolMax = loadConfig().poolCopies[String(def.custo)];

  return (
    <div className="sheet-overlay" onPointerDown={onClose}>
      <div className="sheet unit-details" onPointerDown={(e) => e.stopPropagation()}>
        <button className="btn btn-close sheet-close" onClick={onClose} aria-label="Fechar">
          <PixelIcon name="close" size={18} />
        </button>

        <div className="details-head">
          {/* a janelinha da carta da loja: o gato em pé no gramado, moldura na cor do custo */}
          <div className="details-portrait" style={{ ['--cc' as string]: `var(--cost-${def.custo})` }}>
            <UnitFigure unitId={unitId} stars={stars} sizePx={stars >= 3 ? 46 : stars === 2 ? 50 : 54} hideStars />
          </div>
          <div className="details-title">
            <span className="details-name">{def.nome}</span>
            <span className="details-sub">
              <span className="details-cost" style={{ ['--cc' as string]: `var(--cost-${def.custo})` }}>
                <PixelIcon name="elixir" size={18} />
                {def.custo}
              </span>
              {stars > 1 && <span className="details-stars">{'★'.repeat(stars)}</span>}
            </span>
            {poolLeft !== undefined && (
              <span className="details-pool" title="Cópias ainda disponíveis no pool compartilhado">
                {poolLeft}/{poolMax} no pool
              </span>
            )}
          </div>
        </div>

        <div className="details-stats">
          <Stat icon="heart" label="HP" value={stats.hp} />
          <Stat icon="swords" label="ATK" value={stats.atk} />
          <Stat icon="bolt" label="Vel." value={`${stats.attackSpeed.toFixed(2)}/s`} />
          <Stat icon="target" label="Alcance" value={stats.alcance === 1 ? 'Corpo a corpo' : stats.alcance} />
        </div>

        <div className="details-traits">
          {traits.map((t) => (
            <div key={t.id} className="details-trait" style={{ ['--tc' as string]: traitColor(t.id) }}>
              <span className="details-trait-name">
                <PixelIcon name={traitIcon(t.id)} size={18} />
                {t.nome}
              </span>
              <ul>
                {t.thresholds.map((th) => (
                  <li key={th.count}>
                    <span className="th-count">{th.count}</span>
                    <span>{th.desc ?? ''}</span>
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

function Stat({ icon, label, value }: { icon: IconName; label: string; value: string | number }) {
  return (
    <div className="stat">
      <span className="stat-label">
        <PixelIcon name={icon} size={18} />
        {label}
      </span>
      <b>{value}</b>
    </div>
  );
}
