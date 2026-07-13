import { loadConfig } from '../../core/data.js';
import type { PlayerState } from '../../core/types.js';
import { HUMAN } from '../state/useMatch.js';

interface Props {
  players: PlayerState[];
  round: number;
}

/** Barra superior: HP/avatar dos 4 jogadores + rodada (GDD §6). */
export function PlayersBar({ players, round }: Props) {
  const maxHp = loadConfig().player.startingHp;
  return (
    <header className="players-bar">
      {players.map((p) => (
        <div
          key={p.id}
          className={`player-card${p.id === HUMAN ? ' player-me' : ''}${p.alive ? '' : ' player-dead'}`}
        >
          <div className="player-avatar">{p.nome[0]}</div>
          <div className="player-info">
            <span className="player-name">{p.nome}</span>
            {p.alive ? (
              <div className="player-hpbar">
                <div className="player-hpbar-fill" style={{ width: `${(p.hp / maxHp) * 100}%` }} />
                <span className="player-hp-num">{p.hp}</span>
              </div>
            ) : (
              <span className="player-placement">{p.placement}º</span>
            )}
          </div>
        </div>
      ))}
      <div className="round-badge">R{round}</div>
    </header>
  );
}
