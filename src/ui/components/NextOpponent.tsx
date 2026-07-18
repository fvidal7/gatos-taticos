// Preview do próximo oponente na fase de preparação — ocupa o espaço morto
// entre banco e loja e dá o scouting pré-batalha que o gênero (Merge Tactics)
// expõe. O pareamento da rodada é determinístico (Match.pairings), então dá
// para saber contra quem se vai jogar. Tocar abre o scout completo.

import { unitById } from '../../core/data.js';
import type { Match } from '../../core/match.js';
import { resolveTraits } from '../../core/traits.js';
import type { PlayerState } from '../../core/types.js';
import { traitColor } from '../traitColor.js';

/** Carry do jogador (maior estrela, custo desempata) — o sprite do avatar. */
function carryOf(p: PlayerState): string | null {
  let best: string | null = null;
  let bestScore = -1;
  for (const b of p.board) {
    const score = b.unit.stars * 1000 + unitById(b.unit.unitId).custo;
    if (score > bestScore) {
      bestScore = score;
      best = b.unit.unitId;
    }
  }
  return best;
}

interface Props {
  match: Match;
  oppId: number;
  ghost: boolean;
  onScout(): void;
}

export function NextOpponent({ match, oppId, ghost, onScout }: Props) {
  const p = match.player(oppId);
  const maxHp = match.maxHp; // efetivo (com modificador, v0.16)
  const carry = carryOf(p);
  const active = resolveTraits(
    p.board.map((b) => ({ unitId: b.unit.unitId, stars: b.unit.stars, cell: b.cell })),
  ).active.filter((t) => t.activeThreshold !== null);

  return (
    <button className="next-opp" onClick={onScout} title="Espiar o tabuleiro do próximo oponente">
      <span className="next-opp-label">Próximo</span>
      <div className="player-avatar">
        {carry && unitById(carry).sprite ? (
          <img className="player-avatar-img" src={`/sprites/${unitById(carry).sprite}`} alt="" draggable={false} />
        ) : (
          p.nome[0]
        )}
      </div>
      <div className="next-opp-info">
        <span className="next-opp-name">
          vs {p.nome}
          {ghost ? ' 👻' : ''}
        </span>
        <span className="next-opp-sub">
          {p.hp}/{maxHp} HP
          {active.length > 0 && (
            <>
              {' · '}
              {active.map((t) => (
                <span key={t.traitId} className="next-opp-trait" style={{ color: traitColor(t.traitId) }}>
                  {t.nome}
                  {t.count}
                </span>
              ))}
            </>
          )}
        </span>
      </div>
      <span className="next-opp-cta">espiar ›</span>
    </button>
  );
}
