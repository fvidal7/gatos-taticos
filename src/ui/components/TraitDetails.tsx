// Painel de detalhes do trait (bottom sheet). Abre ao tocar num chip do
// TraitsPanel. Mostra os thresholds (destacando o ativo pela contagem atual em
// campo) e os gatos que têm o trait, em pé como na loja — é por eles que o
// jogador procura nas cartas. Só apresenta; deriva tudo do core
// (traitById/loadUnits).

import { loadUnits, traitById } from '../../core/data.js';
import { traitIcon } from '../icons/pixel.js';
import { traitColor } from '../traitColor.js';
import { PixelIcon } from './PixelIcon.js';
import { UnitFigure } from './UnitFigure.js';

interface Props {
  traitId: string;
  /** unidades distintas do trait em campo (para destacar o threshold ativo) */
  count: number;
  onClose(): void;
}

export function TraitDetails({ traitId, count, onClose }: Props) {
  const trait = traitById(traitId);
  const cor = traitColor(traitId);
  const membros = loadUnits()
    .filter((u) => u.traits.includes(traitId))
    .sort((a, b) => a.custo - b.custo);

  return (
    <div className="sheet-overlay" onPointerDown={onClose}>
      <div className="sheet trait-details" onPointerDown={(e) => e.stopPropagation()} style={{ ['--tc' as string]: cor }}>
        <button className="btn btn-close sheet-close" onClick={onClose} aria-label="Fechar">
          <PixelIcon name="close" size={18} />
        </button>

        <div className="tdetails-head">
          <span className="tdetails-icon">
            <PixelIcon name={traitIcon(traitId)} size={36} />
          </span>
          <div className="tdetails-title">
            <span className="tdetails-name">{trait.nome}</span>
            <span className="tdetails-count">{count} em campo</span>
          </div>
        </div>

        <ul className="tdetails-thresholds">
          {trait.thresholds.map((th) => (
            <li key={th.count} className={count >= th.count ? 'th-active' : ''}>
              <span className="th-count">{th.count}</span>
              <span className="th-body">
                {th.desc ?? ''}
                {/* a habilidade (GDD §3.10.4) é a parte que o jogador precisa
                    entender antes de comprar — o desc do threshold só a nomeia */}
                {th.ability?.desc && <span className="th-ability">✦ {th.ability.desc}</span>}
              </span>
            </li>
          ))}
        </ul>

        <div className="tdetails-members">
          <span className="tdetails-members-title">Gatos com este trait</span>
          <div className="tdetails-member-list">
            {membros.map((u) => (
              <span key={u.id} className="tdetails-member" style={{ ['--cc' as string]: `var(--cost-${u.custo})` }}>
                <span className="tdetails-member-fig">
                  <UnitFigure unitId={u.id} stars={1} sizePx={40} hideStars />
                </span>
                <span className="tdetails-member-name">{u.nome}</span>
                <span className="tdetails-member-cost">
                  <PixelIcon name="elixir" size={18} />
                  {u.custo}
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
