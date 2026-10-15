// ── Cenário da arena: telhados da cidade à noite, desenhados em código ───────
// Silhueta é forma pura — o caso em que código vale tanto quanto arte pintada.
// Duas camadas de prédios (a de trás mais clara, a da frente com telhado,
// chaminé, antena e janelas acesas), lua, nuvens e estrelas. A cena é montada
// uma vez por um gerador de semente fixa: o mesmo céu em toda partida, porque é
// cenário e não sorteio — nada aqui toca regra de jogo.
// viewBox 480×900 com `slice`: o horizonte cai atrás do tabuleiro em telas de
// 667 a 900px de altura; o resto da tela é coberto pelo HUD.

import { memo } from 'react';

const W = 480;

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

interface Layer {
  top: [number, number]; // faixa da altura dos telhados
  width: [number, number];
  color: string;
  win: string; // cor da janela acesa
  lit: number; // fração de janelas acesas
  winW: number;
  winH: number;
  detail: boolean; // telhado de duas águas, chaminé, antena (camada da frente)
}

/** Gato sentado (silhueta com olhos acesos), com a base em (x, y). */
const cat = (x: number, y: number, color: string) =>
  `<g transform="translate(${x} ${y - 32})"><g fill="${color}"><circle cx="5" cy="9" r="7"/><path d="M-1 5l1-9 5 6zM11 5l-1-9-5 6z"/><ellipse cx="5" cy="22" rx="8" ry="10"/></g>` +
  `<path d="M12 29c8 0 9-8 5-12" stroke="${color}" stroke-width="3" fill="none" stroke-linecap="round"/>` +
  `<circle cx="2.5" cy="8.5" r="1.2" fill="#ffe14d"/><circle cx="7.5" cy="8.5" r="1.2" fill="#ffe14d"/></g>`;

function skyline(rnd: () => number, L: Layer): string {
  const out: string[] = [];
  const glow: string[] = [];
  let catDone = !L.detail;
  let x = -12;
  while (x < W + 12) {
    const w = Math.round(L.width[0] + rnd() * (L.width[1] - L.width[0]));
    const top = Math.round(L.top[0] + rnd() * (L.top[1] - L.top[0]));
    out.push(`<rect x="${x}" y="${top}" width="${w}" height="${900 - top}" fill="${L.color}"/>`);
    if (L.detail) {
      const kind = rnd();
      // um gato no primeiro telhado plano da esquerda (o de duas águas não tem onde sentar)
      if (!catDone && x > 30 && kind >= 0.38) {
        out.push(cat(x + 6, top, L.color));
        catDone = true;
      }
      if (kind < 0.38) {
        // duas águas
        const peak = top - Math.round(10 + rnd() * 12);
        out.push(`<path d="M${x - 2} ${top}L${x + w / 2} ${peak}L${x + w + 2} ${top}Z" fill="${L.color}"/>`);
      } else if (kind < 0.6) {
        // caixa d'água
        const cx = x + Math.round(w * (0.25 + rnd() * 0.4));
        out.push(`<rect x="${cx}" y="${top - 16}" width="14" height="11" rx="2" fill="${L.color}"/>`);
        out.push(`<path d="M${cx + 2} ${top - 5}v5M${cx + 12} ${top - 5}v5" stroke="${L.color}" stroke-width="2"/>`);
      }
      if (rnd() < 0.55) {
        const cx = x + Math.round(w * (0.15 + rnd() * 0.6));
        out.push(`<rect x="${cx}" y="${top - 13}" width="7" height="14" fill="${L.color}"/>`);
      }
      if (rnd() < 0.3) {
        const ax = x + Math.round(w * (0.2 + rnd() * 0.6));
        out.push(`<path d="M${ax} ${top}v-22M${ax - 6} ${top - 16}h12M${ax - 4} ${top - 10}h8" stroke="${L.color}" stroke-width="1.6"/>`);
      }
    }
    // janelas: grade dentro do prédio, só algumas acesas
    for (let wy = top + 10; wy < top + 200; wy += L.winH + 7) {
      for (let wx = x + 6; wx < x + w - L.winW - 4; wx += L.winW + 6) {
        if (rnd() > L.lit) continue;
        out.push(`<rect x="${wx}" y="${wy}" width="${L.winW}" height="${L.winH}" fill="${L.win}"/>`);
        if (L.detail && rnd() < 0.35) glow.push(`<circle cx="${wx + L.winW / 2}" cy="${wy + L.winH / 2}" r="11" fill="url(#ab-glow)"/>`);
      }
    }
    x += w + Math.round(rnd() * 4);
  }
  return glow.join('') + out.join('');
}

function scene(): string {
  const rnd = lcg(20261014);
  const out: string[] = [
    `<defs>
      <linearGradient id="ab-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#050a24"/>
        <stop offset=".16" stop-color="#0c1748"/>
        <stop offset=".25" stop-color="#1a2b6e"/>
        <stop offset=".31" stop-color="#3d4583"/>
        <stop offset=".35" stop-color="#8a6070"/>
        <stop offset=".38" stop-color="#c9805c"/>
        <stop offset=".42" stop-color="#121640"/>
        <stop offset="1" stop-color="#05081c"/>
      </linearGradient>
      <radialGradient id="ab-moon"><stop offset="0" stop-color="#fff4cf" stop-opacity=".32"/><stop offset="1" stop-color="#fff4cf" stop-opacity="0"/></radialGradient>
      <radialGradient id="ab-glow"><stop offset="0" stop-color="#ffbe55" stop-opacity=".5"/><stop offset="1" stop-color="#ffbe55" stop-opacity="0"/></radialGradient>
    </defs>`,
    `<rect width="${W}" height="900" fill="url(#ab-sky)"/>`,
  ];
  for (let i = 0; i < 48; i++) {
    const cx = (rnd() * W).toFixed(1);
    const cy = (rnd() * 250).toFixed(1);
    const r = (0.5 + rnd() * 1.1).toFixed(2);
    const o = (0.35 + rnd() * 0.6).toFixed(2);
    out.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff" opacity="${o}"${i % 7 === 0 ? ' class="ab-twinkle"' : ''}/>`);
  }
  // lua com crateras e halo
  out.push(
    `<circle cx="378" cy="168" r="96" fill="url(#ab-moon)"/>`,
    `<circle cx="378" cy="168" r="30" fill="#f6f1d6"/>`,
    `<circle cx="368" cy="160" r="5" fill="#e1dabb"/><circle cx="388" cy="177" r="7" fill="#e6dfc1"/><circle cx="371" cy="183" r="3" fill="#e1dabb"/>`,
  );
  // nuvens finas cortando a lua e o céu
  out.push(
    `<g fill="#2c3b7c" opacity=".6"><ellipse cx="318" cy="201" rx="64" ry="8"/><ellipse cx="350" cy="194" rx="34" ry="8"/><ellipse cx="96" cy="128" rx="58" ry="7"/><ellipse cx="124" cy="122" rx="28" ry="7"/></g>`,
  );
  out.push(skyline(rnd, { top: [238, 300], width: [24, 56], color: '#18225a', win: '#ffd88a', lit: 0.22, winW: 3, winH: 4, detail: false }));
  out.push(skyline(rnd, { top: [292, 352], width: [34, 78], color: '#0a1032', win: '#ffc35a', lit: 0.16, winW: 4, winH: 6, detail: true }));
  return out.join('');
}

const SCENE = scene();

/** Cenário de fundo da partida (offline e online): decorativo, atrás de tudo. */
export const ArenaBackdrop = memo(function ArenaBackdrop() {
  return (
    <div className="arena-backdrop" aria-hidden="true">
      <svg className="ab-svg" viewBox="0 0 480 900" preserveAspectRatio="xMidYMid slice" dangerouslySetInnerHTML={{ __html: SCENE }} />
      <div className="ab-vignette" />
    </div>
  );
});
