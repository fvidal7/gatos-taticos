import { loadConfig, traitById, unitById } from '../../core/data.js';
import { sellRefund } from '../../core/match.js';
import type { PlayerState } from '../../core/types.js';
import type { DragPayload } from '../dnd.js';
import { UnitChip } from './UnitChip.js';

interface Props {
  player: PlayerState;
  onReroll(): void;
  onBattle(): void;
  /** segundos restantes da preparação (a loja só existe nessa fase) */
  secondsLeft: number;
  onDragStart(e: React.PointerEvent, payload: DragPayload): void;
  /** unidade sendo arrastada (habilita o modo "vender") */
  sellDrag: { unitId: string; stars: number } | null;
  sellHover?: boolean;
}

/** Loja: 3 ofertas + reroll + elixir + botão/timer de batalha (GDD §6).
 *  Renderizada só na fase de preparação (o MatchScreen a oculta em batalha). */
export function Shop({ player, onReroll, onBattle, secondsLeft, onDragStart, sellDrag, sellHover }: Props) {
  const cfg = loadConfig();
  return (
    <div className="shop" data-sell>
      {sellDrag ? (
        <div className={`sell-zone${sellHover ? ' sell-zone-hover' : ''}`}>
          Solte para vender · +{sellRefund(sellDrag.unitId, sellDrag.stars)}⚗
        </div>
      ) : (
        <div className="shop-cards">
          {player.shop.map((unitId, slot) => {
            if (unitId === null) {
              return <div key={slot} className="shop-card shop-card-empty" />;
            }
            const def = unitById(unitId);
            const affordable = player.elixir >= def.custo;
            return (
              <div
                key={slot}
                className={`shop-card${affordable ? '' : ' shop-card-poor'}`}
                style={{ ['--cc']: `var(--cost-${def.custo})` } as React.CSSProperties}
                onPointerDown={(e) => onDragStart(e, { kind: 'shop', slot, unitId })}
              >
                <div className="shop-banner">
                  <span className="shop-cost">
                    {def.custo}
                    <span className="shop-cost-elx">⚗</span>
                  </span>
                  <span className="shop-name">{def.nome}</span>
                </div>
                <UnitChip unitId={unitId} stars={1} sizePx={44} />
                <span className="shop-traits">
                  {def.traits.map((t) => (
                    <span key={t} className="shop-trait">
                      {traitById(t).nome}
                    </span>
                  ))}
                </span>
              </div>
            );
          })}
        </div>
      )}
      <div className="shop-footer">
        <span className="elixir-badge" title="Elixir">
          {player.elixir}⚗
        </span>
        <button className="btn btn-reroll" onClick={onReroll} disabled={player.elixir < cfg.economy.rerollCost}>
          ↻ {cfg.economy.rerollCost}
        </button>
        <button className="btn btn-battle" onClick={onBattle}>
          Batalhar · {secondsLeft}s
        </button>
      </div>
    </div>
  );
}
