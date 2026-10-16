import { useState } from 'react';
import { unitById } from '../../core/data.js';

/** Iniciais do nome: o desenho de reserva quando a unidade ainda não tem arte. */
export function initials(nome: string): string {
  const parts = nome.split(' ').filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return nome.slice(0, 2);
}

interface Props {
  unitId: string;
  stars: number;
  /** lado da "pegada" no chão, em px. A arte é maior e sobe acima disso */
  sizePx: number;
  /** dispara o "juice" de fusão (pop + anel no chão) ao subir de estrela */
  pulse?: boolean;
  /** desencontra a respiração entre gatos (qualquer inteiro estável, ex.: uid) */
  idleSeed?: number;
  /** sem respiração (fantasma do arrasto, por exemplo) */
  still?: boolean;
  /** sem estrelas (carta da loja: lá todo gato é 1★) */
  hideStars?: boolean;
}

/**
 * O gato EM PÉ: sprite inteiro sobre uma base no chão (a moeda antiga, o
 * UnitChip, saiu do jogo na reforma visual).
 * A base leva a cor do custo (a informação que a moeda carregava), a arte
 * cresce com a estrela e respira parada. Respiração é CSS puro, desencontrada
 * por `idleSeed` para o tabuleiro não pulsar em uníssono.
 */
export function UnitFigure({ unitId, stars, sizePx, pulse, idleSeed = 0, still, hideStars }: Props) {
  const def = unitById(unitId);
  const sprite = stars >= 3 && def.spriteStars3 ? def.spriteStars3 : def.sprite;
  // Arte que não carregou (offline sem cache, arquivo faltando) cai para as
  // iniciais, em vez do ícone de imagem quebrada do navegador.
  const [quebrado, setQuebrado] = useState<string | null>(null);
  // razão áurea: seeds vizinhos (uids seguidos) caem em fases bem separadas
  const delay = -(((idleSeed * 0.618034) % 1) * 1.8);
  return (
    <div
      className={`fig fig-cost-${def.custo} fig-s${Math.min(stars, 3)}${pulse ? ' fig-pulse' : ''}${still ? ' fig-still' : ''}`}
      style={{ width: sizePx, height: sizePx, ['--fs' as string]: `${sizePx}px`, ['--idle-delay' as string]: `${delay.toFixed(2)}s` }}
    >
      <span className="fig-base" aria-hidden="true" />
      {sprite && quebrado !== sprite ? (
        <img
          className="fig-img"
          src={`/sprites/${sprite}`}
          alt={def.nome}
          draggable={false}
          onError={() => setQuebrado(sprite)}
        />
      ) : (
        <span className="fig-initials">{initials(def.nome)}</span>
      )}
      {!hideStars && (
        <span className="fig-stars" aria-label={`${stars} estrela${stars > 1 ? 's' : ''}`}>
          {'★'.repeat(stars)}
        </span>
      )}
      {pulse && <span className="fig-burst" aria-hidden="true" />}
    </div>
  );
}
