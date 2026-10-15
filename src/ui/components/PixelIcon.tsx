import { iconUrl, type IconName } from '../icons/pixel.js';

interface Props {
  name: IconName;
  /** lado em px. Múltiplos de 9 (18, 27, 36) caem em pixels inteiros em telas 2× */
  size?: number;
  className?: string;
  /** rótulo acessível; sem ele o ícone é decorativo (o texto ao lado já diz) */
  title?: string;
}

/** Ícone pixel art gerado em código (ver icons/pixel.ts). */
export function PixelIcon({ name, size = 18, className, title }: Props) {
  return (
    <img
      className={className ? `pxi ${className}` : 'pxi'}
      src={iconUrl(name)}
      width={size}
      height={size}
      alt={title ?? ''}
      title={title}
      draggable={false}
    />
  );
}
