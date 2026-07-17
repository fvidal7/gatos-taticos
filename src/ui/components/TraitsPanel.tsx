import { useMemo } from 'react';
import { traitById } from '../../core/data.js';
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

  // Ativados primeiro; entre iguais, quem tem mais membros aparece antes.
  const sorted = [...active].sort((a, b) => {
    const on = (a.activeThreshold !== null ? 0 : 1) - (b.activeThreshold !== null ? 0 : 1);
    return on !== 0 ? on : b.count - a.count;
  });

  return (
    <div className="traits-panel">
      {sorted.map((t) => {
        // alvo = próximo breakpoint ainda não atingido; se já no maior, está "máx".
        const counts = traitById(t.traitId).thresholds.map((th) => th.count);
        const maxCount = counts[counts.length - 1];
        const maxed = t.count >= maxCount;
        const target = maxed ? maxCount : counts.find((c) => c > t.count)!;
        const on = t.activeThreshold !== null;
        return (
          <button
            key={t.traitId}
            className={`trait-chip${on ? ' trait-on' : ''}${maxed ? ' trait-max' : ''}`}
            style={{ ['--tc' as string]: traitColor(t.traitId) }}
            onClick={() => onSelectTrait(t.traitId)}
          >
            <span className="trait-chip-name">{t.nome}</span>
            <span className="trait-chip-prog">
              {maxed ? t.count : `${t.count}/${target}`}
              {on ? ' ✓' : ''}
            </span>
          </button>
        );
      })}
    </div>
  );
}
