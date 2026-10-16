// ── Os dois pontos em que o perfil aparece FORA da tela de histórico. ────────
// A linha do pódio é o MESMO componente nas duas telas de partida (offline e
// online) — é assim que a paridade de UX se mantém sem ninguém lembrar dela.
// O chip da Home é só o convite: o número que importa mora na StatsScreen.

import type { ReactNode } from 'react';
import { avgPlacement, wins, type ProfileStats } from '../../core/record.js';
import { statsFor } from '../profile.js';
import { PixelIcon } from './PixelIcon.js';

/** Decimal com vírgula — o resto da tela é português. */
export const dec1 = (n: number) => n.toFixed(1).replace('.', ',');

export const plural = (n: number, sing: string, plur: string) => `${n} ${n === 1 ? sing : plur}`;

/** Uma linha sobre a partida recém-terminada, no contexto do histórico.
 *  Prioriza o que é raro: vitória > sequência viva > o acumulado. */
export function ProfileMilestone({
  stats,
  placement,
}: {
  stats: ProfileStats;
  placement: number | null;
}) {
  const partidas = plural(stats.matches, 'partida', 'partidas');
  let texto: ReactNode;
  if (placement === 1) {
    texto = `Sua ${wins(stats)}ª vitória em ${partidas}`;
  } else if (stats.currentStreak >= 2) {
    texto = (
      <>
        <PixelIcon name="flame" size={18} />
        {stats.currentStreak} partidas seguidas no top 2
      </>
    );
  } else {
    const avg = avgPlacement(stats);
    if (avg === null) return null;
    texto = `${partidas} · colocação média ${dec1(avg)}`;
  }
  return <p className="over-milestone">{texto}</p>;
}

/**
 * Botão do histórico na Home: troféu + "Histórico" + total de partidas.
 *
 * Mostra só o TOTAL, de propósito. Qualquer média aqui teria de somar bots com
 * online, e essas duas não são a mesma grandeza (ver core/record.ts) — o número
 * comparável está na tela, onde há espaço para dizer de qual modo ele é.
 *
 * Fica SEMPRE à mostra e diz "Histórico" com todas as letras. Antes ele sumia
 * até a 1ª partida terminada e dizia só "apelido · N partidas": o Felipe
 * procurou o histórico e não achou (15/10/2026). É também lá que se troca o
 * apelido, o que já serve antes da primeira partida.
 */
export function ProfileChip({ onOpen }: { onOpen(): void }) {
  const total = statsFor('bots').matches + statsFor('online').matches;
  return (
    <button
      className="profile-chip"
      onClick={onOpen}
      aria-label={total > 0 ? `Histórico: ${plural(total, 'partida', 'partidas')}` : 'Histórico'}
    >
      <PixelIcon name="trophy" size={18} />
      <span className="pchip-label">Histórico</span>
      {total > 0 && <span className="pchip-n">{total}</span>}
      <span className="pchip-seta" aria-hidden="true">›</span>
    </button>
  );
}
