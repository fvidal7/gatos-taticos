import { loadConfig, traitById, unitById } from '../../core/data.js';
import { sellRefund, streakBonus } from '../../core/match.js';
import { resolveTraits } from '../../core/traits.js';
import type { PlayerState } from '../../core/types.js';
import type { DragPayload } from '../dnd.js';
import { UnitChip } from './UnitChip.js';

interface Props {
  player: PlayerState;
  /** rodada atual — seleciona a faixa de odds da loja */
  round: number;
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
  /** loja travada: mantém as ofertas na próxima rodada (v0.15) */
  locked: boolean;
  onToggleLock(): void;
  /** Ready-up ONLINE: quantos dos humanos esperados já apertaram Batalhar e se
   *  EU já apertei. Só faz sentido com 2+ humanos — a offline (e o online com um
   *  humano só, que resolve na hora) não passa nada e o botão fica como sempre. */
  readyUp?: { count: number; total: number; mine: boolean } | null;
}

/** Bônus de renda de traits de economia em campo (Burguês). Espelha
 *  Match.traitIncome (privado): efeito idêntico nos portadores — max, não soma. */
function traitIncome(player: PlayerState): number {
  if (player.board.length === 0) return 0;
  const ctx = resolveTraits(
    player.board.map((b) => ({ unitId: b.unit.unitId, stars: b.unit.stars, cell: b.cell })),
  );
  let bonus = 0;
  for (const b of player.board) bonus = Math.max(bonus, ctx.effectsFor(b.unit.unitId).incomePerRound);
  return bonus;
}

/** Loja: 3 ofertas + reroll + elixir + botão/timer de batalha (GDD §6). Fica
 *  comprável também durante a batalha (mode='battle'), mas as ofertas só trocam
 *  quando a próxima preparação começa. */
export function Shop({ player, round, onReroll, onBattle, secondsLeft, onDragStart, sellDrag, sellHover, mode, locked, onToggleLock, readyUp }: Props) {
  const cfg = loadConfig();
  const eco = cfg.economy;
  // Cópias 1★ que o jogador já possui de cada unidade: comprar outra funde e
  // sobe a estrela (Match.buy). É o sinal de "par" das lojas de TFT/Merge
  // Tactics — o card sinaliza que a compra completa uma fusão.
  const owned1 = new Map<string, number>();
  for (const u of [...player.bench, ...player.board.map((b) => b.unit)]) {
    if (u.stars === 1) owned1.set(u.unitId, (owned1.get(u.unitId) ?? 0) + 1);
  }
  // Economia visível: juros (+1 por múltiplo de 5 guardado, teto interestCap),
  // bônus de trait e preview da renda da próxima rodada (base + juros + trait).
  const interest = Math.min(Math.floor(player.elixir / eco.interestPer), eco.interestCap);
  const traitInc = traitIncome(player);
  const streakB = streakBonus(Math.abs(player.streak));
  const nextIncome = eco.baseIncome + interest + traitInc + streakB;
  // quanto falta guardar para o próximo degrau de juros (0 se já no teto)
  const toNextInterest = interest >= eco.interestCap ? 0 : eco.interestPer - (player.elixir % eco.interestPer);
  // Odds da loja na faixa da rodada atual (chance de cada custo por oferta).
  const odds = (cfg.shopOdds.find((o) => round <= o.untilRound) ?? cfg.shopOdds[cfg.shopOdds.length - 1]).odds;
  return (
    <div className={`shop${locked ? ' shop-locked' : ''}`} data-sell>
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
      {!sellDrag && (
        <div className="shop-meta">
          <div className="shop-odds" title="Chance de cada custo aparecer numa oferta (rodada atual)">
            {odds.map((pct, i) =>
              pct > 0 ? (
                <span key={i} className="odds-pill" style={{ ['--cc']: `var(--cost-${i + 1})` } as React.CSSProperties}>
                  <span className="odds-cost">{i + 1}</span>
                  {pct}%
                </span>
              ) : null,
            )}
          </div>
          <span
            className="shop-income"
            title={`Renda da próxima rodada: base ${eco.baseIncome} + juros ${interest}${traitInc > 0 ? ` + trait ${traitInc}` : ''}${streakB > 0 ? ` + streak ${streakB}` : ''}`}
          >
            próx. +{nextIncome}⚗
          </span>
        </div>
      )}
      <div className="shop-footer">
        <span
          className="elixir-badge"
          title={
            interest >= eco.interestCap
              ? `Elixir · juros no teto (+${interest})`
              : `Elixir · juros +${interest} (guarde +${toNextInterest} para +${interest + 1})`
          }
        >
          {player.elixir}⚗
          <span className="interest-pips" aria-hidden="true">
            {Array.from({ length: eco.interestCap }, (_, i) => (
              <span key={i} className={`ipip${i < interest ? ' ipip-on' : ''}`} />
            ))}
          </span>
        </span>
        <button
          className={`btn btn-lock${locked ? ' btn-lock-on' : ''}`}
          onClick={onToggleLock}
          title={locked ? 'Destravar loja' : 'Travar loja — mantém as ofertas na próxima rodada'}
          aria-label={locked ? 'Destravar loja' : 'Travar loja'}
        >
          {locked ? '🔒' : '🔓'}
        </button>
        <button
          className={`btn btn-reroll${player.freeRerollsLeft > 0 ? ' btn-reroll-free' : ''}`}
          onClick={onReroll}
          disabled={player.freeRerollsLeft === 0 && player.elixir < cfg.economy.rerollCost}
        >
          ↻ {player.freeRerollsLeft > 0 ? 'grátis' : cfg.economy.rerollCost}
        </button>
        {mode === 'prep' ? (
          // Já pronto: o botão vira estado, não ação. Desabilitado de propósito —
          // não há "despronto" no servidor, e um clique sem efeito é pior que um
          // botão que diz que já foi. O cronômetro fica: mesmo pronto, é ele quem
          // manda se o outro humano não apertar.
          <button
            className={`btn btn-battle${readyUp?.mine ? ' btn-battle-ready' : ''}`}
            onClick={onBattle}
            disabled={!!readyUp?.mine}
            title={
              readyUp
                ? `${readyUp.count} de ${readyUp.total} jogadores prontos — a batalha começa quando todos estiverem, ou quando o tempo acabar`
                : undefined
            }
          >
            {readyUp?.mine ? 'Pronto ✓' : 'Batalhar'} · {secondsLeft}s
            {readyUp && (
              <span className="btn-ready-count">
                {readyUp.count}/{readyUp.total}
              </span>
            )}
          </button>
        ) : (
          <span className="shop-battle-hint">em batalha…</span>
        )}
      </div>
    </div>
  );
}
