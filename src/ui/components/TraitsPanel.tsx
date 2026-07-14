import { useMemo } from 'react';
import { resolveTraits } from '../../core/traits.js';
import type { PlayerState } from '../../core/types.js';
import { traitColor } from '../traitColor.js';

interface Props {
  player: PlayerState;
  version: number;
  onSelectTrait(traitId: string): void;
}

/** Traits ativos do tabuleiro do jogador (contagem vem do core). Cada chip
 *  usa a cor da trait e abre o detalhe ao toque. */
export function TraitsPanel({ player, version, onSelectTrait }: Props) {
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
        <button
          key={t.traitId}
          className={`trait-chip${t.activeThreshold ? ' trait-on' : ''}`}
          style={{ ['--tc' as string]: traitColor(t.traitId) }}
          onClick={() => onSelectTrait(t.traitId)}
        >
          {t.nome} {t.count}
          {t.activeThreshold ? '✓' : ''}
        </button>
      ))}
    </div>
  );
}
