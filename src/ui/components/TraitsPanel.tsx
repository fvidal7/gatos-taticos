import { useMemo } from 'react';
import { resolveTraits } from '../../core/traits.js';
import type { PlayerState } from '../../core/types.js';

interface Props {
  player: PlayerState;
  version: number;
}

/** Traits ativos do tabuleiro do jogador (contagem vem do core). */
export function TraitsPanel({ player, version }: Props) {
  const active = useMemo(
    () =>
      resolveTraits(
        player.board.map((b) => ({ unitId: b.unit.unitId, stars: b.unit.stars, cell: b.cell })),
      ).active,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [player, version],
  );

  if (active.length === 0) return <div className="traits-panel traits-empty">Posicione unidades para ativar traits</div>;

  return (
    <div className="traits-panel">
      {active.map((t) => (
        <span key={t.traitId} className={`trait-chip${t.activeThreshold ? ' trait-on' : ''}`}>
          {t.nome} {t.count}
          {t.activeThreshold ? `✓` : ''}
        </span>
      ))}
    </div>
  );
}
