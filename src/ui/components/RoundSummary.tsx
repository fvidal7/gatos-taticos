import type { Match } from '../../core/match.js';
import type { RoundResult } from '../../core/types.js';
import { HUMAN } from '../state/useMatch.js';

interface Props {
  round: RoundResult;
  match: Match;
  onContinue(): void;
}

/** Resumo da rodada: resultado das batalhas dos 4 jogadores + eliminações. */
export function RoundSummary({ round, match, onContinue }: Props) {
  const nome = (id: number) => (id === HUMAN ? 'Você' : match.player(id).nome);
  return (
    <div className="overlay">
      <div className="overlay-card">
        <h2>Rodada {round.round}</h2>
        <ul className="summary-list">
          {round.battles.map((b, i) => {
            // Rodada PvE (creeps): o oponente é a leva, não um jogador.
            if (b.pairing.wave) {
              return (
                <li key={i} className="summary-line">
                  <span>
                    {nome(b.pairing.a)} vs {b.pairing.wave} 🐭
                  </span>
                  <span className="summary-result">
                    {b.result.winner === 'A' ? 'venceu' : 'perdeu'}
                  </span>
                </li>
              );
            }
            const winner =
              b.result.winner === 'draw' ? null : b.result.winner === 'A' ? b.pairing.a : b.pairing.b;
            return (
              <li key={i} className="summary-line">
                <span>
                  {nome(b.pairing.a)} vs {nome(b.pairing.b)}
                  {b.pairing.ghost ? ' 👻' : ''}
                </span>
                <span className="summary-result">
                  {winner === null ? 'empate' : `${nome(winner)} venceu`}
                  {b.damage.a > 0 && ` · ${nome(b.pairing.a)} −${b.damage.a}`}
                  {b.damage.b > 0 && ` · ${nome(b.pairing.b)} −${b.damage.b}`}
                </span>
              </li>
            );
          })}
        </ul>
        {round.eliminated.length > 0 && (
          <p className="summary-elim">
            ☠ {round.eliminated.map((id) => `${nome(id)} (${match.player(id).placement}º)`).join(', ')}
          </p>
        )}
        <button className="btn btn-battle" onClick={onContinue}>
          Continuar
        </button>
      </div>
    </div>
  );
}
