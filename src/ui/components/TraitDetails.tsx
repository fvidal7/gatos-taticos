// Painel de detalhes do trait (bottom sheet). Abre ao tocar num chip do
// TraitsPanel. Mostra os thresholds (destacando o ativo pela contagem atual em
// campo) e a lista de gatos que têm o trait — ajuda a montar composição.
// Só apresenta; deriva tudo do core (traitById/loadUnits).

import { loadUnits, traitById } from '../../core/data.js';
import { traitColor } from '../traitColor.js';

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
      <div className="trait-details" onPointerDown={(e) => e.stopPropagation()} style={{ ['--tc' as string]: cor }}>
        <button className="sheet-close" onClick={onClose} aria-label="Fechar">
          ✕
        </button>

        <div className="tdetails-head">
          <span className="tdetails-name">{trait.nome}</span>
          <span className="tdetails-count">{count} em campo</span>
        </div>

        <ul className="tdetails-thresholds">
          {trait.thresholds.map((th) => (
            <li key={th.count} className={count >= th.count ? 'th-active' : ''}>
              <span className="th-count">({th.count})</span> {th.desc ?? ''}
              {/* a habilidade (GDD §3.10.4) é a parte que o jogador precisa
                  entender antes de comprar — o desc do threshold só a nomeia */}
              {th.ability?.desc && <span className="th-ability">✦ {th.ability.desc}</span>}
            </li>
          ))}
        </ul>

        <div className="tdetails-members">
          <span className="tdetails-members-title">Gatos com este trait</span>
          <div className="tdetails-member-list">
            {membros.map((u) => (
              <span key={u.id} className="tdetails-member">
                {u.nome} <span className="tdetails-member-cost">{u.custo}⚗</span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
