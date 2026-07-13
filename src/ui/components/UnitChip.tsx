import { unitById } from '../../core/data.js';

export function initials(nome: string): string {
  const parts = nome.split(' ').filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return nome.slice(0, 2);
}

interface Props {
  unitId: string;
  stars: number;
  sizePx: number;
  /** barra de vida 0..1 (batalha); omitido = sem barra */
  hpPct?: number;
  shieldPct?: number;
  dead?: boolean;
}

/**
 * Visual da unidade: sprite (assets do tema) quando existe; senão o
 * placeholder de círculo colorido por custo + iniciais. A partir de 3★ usa
 * a arte alternativa se houver (regra de arte nº 3 — intensidade por estrela).
 */
export function UnitChip({ unitId, stars, sizePx, hpPct, shieldPct, dead }: Props) {
  const def = unitById(unitId);
  const spriteFile = stars >= 3 && def.spriteStars3 ? def.spriteStars3 : def.sprite;
  return (
    <div
      className={`chip chip-cost-${def.custo}${dead ? ' chip-dead' : ''}${spriteFile ? ' chip-sprite' : ''}`}
      style={{ width: sizePx, height: sizePx, fontSize: sizePx * 0.34 }}
    >
      {spriteFile ? (
        <img className="chip-img" src={`/sprites/${spriteFile}`} alt={initials(def.nome)} draggable={false} />
      ) : (
        <span className="chip-initials">{initials(def.nome)}</span>
      )}
      <span className="chip-stars" style={{ fontSize: sizePx * 0.22 }}>
        {'★'.repeat(stars)}
      </span>
      {hpPct !== undefined && (
        <div className="chip-hpbar">
          <div className="chip-hpbar-fill" style={{ width: `${Math.max(0, hpPct) * 100}%` }} />
          {shieldPct !== undefined && shieldPct > 0 && (
            <div className="chip-hpbar-shield" style={{ width: `${Math.min(1, shieldPct) * 100}%` }} />
          )}
        </div>
      )}
    </div>
  );
}
