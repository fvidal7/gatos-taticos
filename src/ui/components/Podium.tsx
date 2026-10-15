import type { ReactNode } from 'react';
import type { ProfileStats } from '../../core/record.js';
import { PixelIcon } from './PixelIcon.js';
import { ProfileMilestone } from './Profile.js';

export interface PodiumRow {
  id: number;
  nome: string;
  placement: number | null;
  me: boolean;
}

interface Props {
  rows: PodiumRow[];
  myPlacement: number | null;
  /** agregado do histórico já com esta partida (null enquanto não gravou) */
  stats: ProfileStats | null;
  /** ações da tela: offline só "Jogar de novo"; online, revanche e sair */
  children?: ReactNode;
}

/** Fim de partida: as colocações, o marco no histórico e as ações. Um
 *  componente para as duas telas de partida. */
export function Podium({ rows, myPlacement, stats, children }: Props) {
  const won = myPlacement === 1;
  const sorted = [...rows].sort((a, b) => (a.placement ?? 9) - (b.placement ?? 9));
  return (
    <div className="overlay">
      <div className={`overlay-card podium${won ? ' podium-won' : ''}`}>
        <h2 className="overlay-title">
          <span className="overlay-ribbon">
            {won && <PixelIcon name="trophy" size={27} />}
            {won ? 'Vitória!' : 'Fim de partida'}
          </span>
        </h2>
        {!won && myPlacement !== null && <p className="podium-sub">Você ficou em {myPlacement}º</p>}
        <ol className="podium-list">
          {sorted.map((p) => (
            <li key={p.id} className={`podium-row podium-pos-${p.placement ?? 0}${p.me ? ' podium-me' : ''}`}>
              <span className={`medal medal-${p.placement ?? 0}`}>{p.placement}º</span>
              <span className="podium-name">{p.me ? 'Você' : p.nome}</span>
              {p.placement === 1 && <PixelIcon name="crown" size={27} />}
            </li>
          ))}
        </ol>
        {stats && <ProfileMilestone stats={stats} placement={myPlacement} />}
        {children}
      </div>
    </div>
  );
}
