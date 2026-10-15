// ── Logo: plaquinha de coleira em forma de peixe ─────────────────────────────
// A identidade é própria (docs/direcao-visual.md): a coleira vermelha com
// costura atravessa a tela, a argola segura a plaquinha de ouro em forma de
// peixe e o nome vem gravado nela. SVG + CSS, sem arquivo de imagem.

import { useId } from 'react';

const FISH = 'M14 65 C55 4 185 4 232 54 L286 18 C278 46 278 84 286 112 L232 76 C185 126 55 126 14 65 Z';

export function Logo() {
  // id do gradiente único por instância: com dois logos na página, o primeiro
  // id venceria, e se estivesse num ramo oculto o outro ficaria sem ouro
  const gid = `logo-ouro-${useId().replace(/[^\w-]/g, '')}`;
  return (
    <div className="logo" role="img" aria-label="Gatos Táticos">
      <div className="logo-strap" />
      <div className="logo-swing">
        <div className="logo-ring" />
        <div className="logo-tag">
          <svg viewBox="0 0 300 130" aria-hidden="true">
            <defs>
              <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#fff2a6" />
                <stop offset=".5" stopColor="#ffd34d" />
                <stop offset="1" stopColor="#e3961f" />
              </linearGradient>
            </defs>
            <path d={FISH} fill={`url(#${gid})`} stroke="#0a0e1a" strokeWidth="6" strokeLinejoin="round" />
            <path d="M42 46 C82 22 150 20 196 38" stroke="#fff8d0" strokeWidth="5" fill="none" strokeLinecap="round" opacity=".7" />
            <circle cx="40" cy="60" r="5.5" fill="#6e4210" />
          </svg>
          <div className="logo-tx" aria-hidden="true">
            <b>GATOS</b>
            <i>TÁTICOS</i>
          </div>
        </div>
      </div>
    </div>
  );
}
