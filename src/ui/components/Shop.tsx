import { loadConfig, traitById, unitById } from '../../core/data.js';
import type { PlayerState } from '../../core/types.js';
import { UnitChip } from './UnitChip.js';

interface Props {
  player: PlayerState;
  onReroll(): void;
  onBattle(): void;
  /** segundos restantes da preparação (null = sem timer ativo) */
  secondsLeft: number | null;
}

/** Loja: 3 ofertas + reroll + elixir + botão/timer de batalha (GDD §6). */
export function Shop({ player, onReroll, onBattle, secondsLeft }: Props) {
  const cfg = loadConfig();
  return (
    <div className="shop">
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
              data-shop-slot={slot}
            >
              <span className="shop-cost">{def.custo}</span>
              <UnitChip unitId={unitId} stars={1} sizePx={44} />
              <span className="shop-name">{def.nome}</span>
              <span className="shop-traits">
                {def.traits.map((t) => traitById(t).nome).join(' · ')}
              </span>
            </div>
          );
        })}
      </div>
      <div className="shop-footer">
        <span className="elixir-badge" title="Elixir">
          {player.elixir}⚗
        </span>
        <button className="btn btn-reroll" onClick={onReroll} disabled={player.elixir < cfg.economy.rerollCost}>
          ↻ {cfg.economy.rerollCost}
        </button>
        <button className="btn btn-battle" onClick={onBattle}>
          Batalhar{secondsLeft !== null ? ` · ${secondsLeft}s` : ''}
        </button>
      </div>
    </div>
  );
}
