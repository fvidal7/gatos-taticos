import { unitById } from '../../core/data.js';
import type { LootDrop } from '../../core/types.js';
import { PixelIcon } from './PixelIcon.js';
import { UnitFigure } from './UnitFigure.js';

interface Props {
  drop: LootDrop;
  /** venceu a leva de creeps (só muda a frase: o prêmio é o mesmo, v0.17) */
  won: boolean;
  onDeliver(): void;
}

/**
 * Prêmio da rodada PvE: a caixa de papelão cai, sacode, as abas abrem e o gato
 * sai de dentro dela. Um componente para as duas telas de partida (offline e
 * online), como o pódio e o resumo — a paridade sai de graça.
 * A coreografia é toda CSS; quem decide quando entrega é a tela (toque ou tempo).
 */
export function LootReveal({ drop, won, onDeliver }: Props) {
  const lost = drop.kind === 'perdido';
  return (
    <div className="loot-reveal-backdrop" onClick={onDeliver}>
      <div className="loot-reveal">
        <span className="loot-msg">
          {won ? 'Amassou eles! Largaram essa caixa' : 'Te amassaram, mas deixaram cair a caixa'}
        </span>
        <div className="loot-stage" aria-hidden="true">
          <div className="carton">
            <i className="carton-flap carton-flap-l" />
            <i className="carton-flap carton-flap-r" />
            {!lost && (
              <div className="loot-cat">
                <div className="loot-cat-rise">
                  <UnitFigure unitId={drop.unitId} stars={drop.stars} sizePx={70} hideStars />
                </div>
              </div>
            )}
            <div className="carton-front">
              <span className="carton-tape" />
            </div>
            {lost && <span className="loot-poof" />}
          </div>
        </div>
        {lost ? (
          <span className="loot-lost">
            <PixelIcon name="paw" size={18} />
            Banco cheio — o prêmio escapou
          </span>
        ) : (
          <span className="loot-name">
            {unitById(drop.unitId).nome}
            {drop.kind === 'fusao' && <span className="loot-star"> ★{drop.stars}</span>}
          </span>
        )}
        <span className="loot-tap-hint">tocar para continuar</span>
      </div>
    </div>
  );
}
