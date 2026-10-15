import { unitById } from '../../core/data.js';
import type { PlayerState } from '../../core/types.js';
import { PixelIcon } from './PixelIcon.js';
import { TipsToggle } from './TipCoach.js';

/**
 * O que a barra precisa de cada jogador. Um subconjunto, e não PlayerState
 * inteiro, porque durante o playback a barra mostra um instantâneo de antes da
 * rodada — copiar alguns campos é barato, copiar banco/campo/loja não seria.
 * `carryUnitId` é o unitId da unidade mais forte (derivado, não o board todo).
 */
export type PlayerHud = Pick<PlayerState, 'id' | 'nome' | 'hp' | 'alive' | 'placement' | 'streak'> & {
  carryUnitId: string | null;
};

interface Props {
  players: PlayerHud[];
  round: number;
  /** id do jogador local (offline: HUMAN; online: o assento) → destaca o card */
  meId: number;
  /** toca num card → abre o scout do jogador (board + traits) */
  onSelectPlayer?(id: number): void;
  muted?: boolean;
  onToggleMute?(): void;
  /** dano sofrido por jogador nesta rodada → "−N" voando sobre o card */
  damage?: Record<number, number> | null;
  /** HP máximo efetivo (com modificador de partida, v0.16) */
  maxHp: number;
  /** id do próximo oponente → marca o card com ⚔️ na prep (null fora dela) */
  nextOppId?: number | null;
  /** o próximo oponente é um fantasma (só reflete no tooltip do ⚔️) */
  nextOppGhost?: boolean;
}

/** Barra superior: HP/avatar dos 4 jogadores + rodada (GDD §6). */
export function PlayersBar({ players, round, meId, onSelectPlayer, muted, onToggleMute, damage, maxHp, nextOppId, nextOppGhost }: Props) {
  return (
    <header className="players-bar">
      {players.map((p) => {
        const dmg = damage?.[p.id];
        return (
        <button
          key={p.id}
          type="button"
          className={`player-card${p.id === meId ? ' player-me' : ''}${p.alive ? '' : ' player-dead'}${dmg ? ' player-hurt' : ''}`}
          onClick={() => onSelectPlayer?.(p.id)}
        >
          {dmg ? <span className={`player-dmg${p.id === meId ? ' player-dmg-me' : ''}`}>−{dmg}</span> : null}
          {p.alive && Math.abs(p.streak) >= 2 && (
            <span
              className={`player-streak${p.streak > 0 ? ' streak-win' : ' streak-loss'}`}
              title={p.streak > 0 ? `${p.streak} vitórias seguidas` : `${-p.streak} derrotas seguidas`}
            >
              <PixelIcon name={p.streak > 0 ? 'flame' : 'drop'} size={18} />
              {Math.abs(p.streak)}
            </span>
          )}
          {p.alive && p.id === nextOppId && (
            <span
              className="player-next-opp"
              title={nextOppGhost ? 'Seu próximo oponente (fantasma)' : 'Seu próximo oponente'}
            >
              <PixelIcon name="swords" size={18} />
            </span>
          )}
          <div className="player-avatar">
            {p.carryUnitId && unitById(p.carryUnitId).sprite ? (
              <img className="player-avatar-img" src={`/sprites/${unitById(p.carryUnitId).sprite}`} alt="" draggable={false} />
            ) : (
              p.nome[0]
            )}
          </div>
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
        </button>
        );
      })}
      {onToggleMute && (
        <button
          type="button"
          className="mute-toggle"
          onClick={onToggleMute}
          aria-label={muted ? 'Ativar som' : 'Silenciar'}
          title={muted ? 'Ativar som' : 'Silenciar'}
        >
          <PixelIcon name={muted ? 'soundOff' : 'soundOn'} size={18} />
        </button>
      )}
      {/* Só aparece enquanto houver dica pendente (ou se estiverem desligadas) —
          ver TipsToggle: espaço na barra é justamente o que falta. */}
      <TipsToggle />
      <div className="round-badge">R{round}</div>
    </header>
  );
}
