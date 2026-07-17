import { loadConfig, traitById, unitById } from '../../core/data.js';
import { sellRefund } from '../../core/match.js';
import type { PlayerState } from '../../core/types.js';
import type { DragPayload } from '../dnd.js';
import { UnitChip } from './UnitChip.js';

interface Props {
  player: PlayerState;
  onReroll(): void;
  onBattle(): void;
  /** segundos restantes da preparação (só relevante em mode='prep') */
  secondsLeft: number;
  onDragStart(e: React.PointerEvent, payload: DragPayload): void;
  /** unidade sendo arrastada (habilita o modo "vender") */
  sellDrag: { unitId: string; stars: number } | null;
  sellHover?: boolean;
  /** 'prep' mostra o botão Batalhar; 'battle' mantém a loja comprável no playback. */
  mode: 'prep' | 'battle';
}

/** Loja: 3 ofertas + reroll + elixir + botão/timer de batalha (GDD §6). Fica
 *  comprável também durante a batalha (mode='battle'), mas as ofertas só trocam
 *  quando a próxima preparação começa. */
export function Shop({ player, onReroll, onBattle, secondsLeft, onDragStart, sellDrag, sellHover, mode }: Props) {
  const cfg = loadConfig();
  // Cópias 1★ que o jogador já possui de cada unidade: comprar outra funde e
  // sobe a estrela (Match.buy). É o sinal de "par" das lojas de TFT/Merge
  // Tactics — o card sinaliza que a compra completa uma fusão.
  const owned1 = new Map<string, number>();
  for (const u of [...player.bench, ...player.board.map((b) => b.unit)]) {
    if (u.stars === 1) owned1.set(u.unitId, (owned1.get(u.unitId) ?? 0) + 1);
  }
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
            const pair = (owned1.get(unitId) ?? 0) >= 1;
            return (
              <div
                key={slot}
                className={`shop-card${affordable ? '' : ' shop-card-poor'}${pair ? ' shop-card-pair' : ''}`}
                style={{ ['--cc']: `var(--cost-${def.custo})` } as React.CSSProperties}
                onPointerDown={(e) => onDragStart(e, { kind: 'shop', slot, unitId })}
              >
                {pair && (
                  <span className="shop-pair-flag" title="Você já tem esta unidade — comprar sobe de estrela">
                    ★↑
                  </span>
                )}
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
        {mode === 'prep' ? (
          <button className="btn btn-battle" onClick={onBattle}>
            Batalhar · {secondsLeft}s
          </button>
        ) : (
          <span className="shop-battle-hint">em batalha…</span>
        )}
      </div>
    </div>
  );
}
