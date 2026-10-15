// ── Cenário da arena: quintal de dia, desenhado em código ────────────────────
// Céu claro com sol e nuvens que passeiam devagar, morros e uma fileira de
// árvores ao fundo, a cerca de madeira do quintal e o gramado — o tabuleiro de
// grama "brota" dele. Tudo SVG gerado por um gerador de semente fixa: o mesmo
// quintal em toda partida, porque é cenário e não sorteio — nada aqui toca
// regra de jogo.
// viewBox 480×900 com `slice`: a cerca cai atrás do topo do tabuleiro em telas
// de 667 a 900px de altura; o resto da tela é coberto pelo HUD.

import { memo } from 'react';

const W = 480;

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Nuvem fofa: círculos brancos com a barriga sombreada. */
function cloud(x: number, y: number, s: number, cls: string): string {
  const puffs: [number, number, number][] = [
    [0, 0, 16],
    [18, -8, 20],
    [40, -2, 17],
    [56, 6, 12],
    [-14, 6, 11],
  ];
  const shade = puffs.map(([dx, dy, r]) => `<circle cx="${dx}" cy="${dy + 4}" r="${r}"/>`).join('');
  const body = puffs.map(([dx, dy, r]) => `<circle cx="${dx}" cy="${dy}" r="${r}"/>`).join('');
  return `<g class="${cls}" transform="translate(${x} ${y}) scale(${s})"><g fill="#cfe8fb">${shade}</g><g fill="#ffffff">${body}</g><rect x="-26" y="6" width="96" height="14" rx="7" fill="#ffffff"/></g>`;
}

/** Morro: curva suave cobrindo a largura toda a partir de `y`. */
function hills(rnd: () => number, y: number, amp: number, fill: string): string {
  let d = `M-20 ${y}`;
  let x = -20;
  while (x < W + 20) {
    const w = 90 + rnd() * 90;
    const peak = y - amp * (0.4 + rnd() * 0.6);
    d += ` Q${x + w / 2} ${peak} ${x + w} ${y}`;
    x += w;
  }
  return `<path d="${d} L${W + 40} 900 L-20 900 Z" fill="${fill}"/>`;
}

function scene(): string {
  const rnd = lcg(20261015);
  const out: string[] = [
    `<defs>
      <linearGradient id="ab-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#4fb0ff"/>
        <stop offset=".2" stop-color="#86ceff"/>
        <stop offset=".34" stop-color="#c4ecff"/>
        <stop offset=".4" stop-color="#e8f8ff"/>
      </linearGradient>
      <linearGradient id="ab-grass" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#a6dc78"/>
        <stop offset=".35" stop-color="#86c75c"/>
        <stop offset="1" stop-color="#5a9a3c"/>
      </linearGradient>
      <radialGradient id="ab-sun"><stop offset="0" stop-color="#fff6c4" stop-opacity=".75"/><stop offset="1" stop-color="#fff6c4" stop-opacity="0"/></radialGradient>
    </defs>`,
    `<rect width="${W}" height="900" fill="url(#ab-sky)"/>`,
    // sol com halo
    `<circle cx="392" cy="168" r="78" fill="url(#ab-sun)"/>`,
    `<circle cx="392" cy="168" r="26" fill="#fff3a6"/><circle cx="392" cy="168" r="20" fill="#ffe46b"/>`,
    // nuvens (as de cima andam devagar; ver .ab-drift no CSS)
    cloud(70, 128, 0.9, 'ab-drift'),
    cloud(268, 212, 0.7, 'ab-drift ab-drift-slow'),
    cloud(410, 92, 0.6, 'ab-drift ab-drift-slow'),
  ];
  // morro do fundo (azulado pela distância) + árvores + morro mais perto
  out.push(hills(rnd, 300, 46, '#b9e3b0'));
  const trees: string[] = [];
  for (let x = -10; x < W + 10; x += 18 + rnd() * 16) {
    const r = 11 + rnd() * 9;
    const y = 318 - rnd() * 10;
    trees.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${rnd() < 0.5 ? '#5ea84a' : '#4f9840'}"/>`);
  }
  out.push(`<g>${trees.join('')}</g>`);
  out.push(hills(rnd, 336, 22, '#94d06c'));
  // cerca de madeira do quintal: tábuas de ponta + duas travessas
  const fence: string[] = [];
  for (let x = -14; x < W + 14; x += 22) {
    fence.push(`<path d="M${x} 384V350l7-8 7 8V384Z" fill="#d79a5a" stroke="#7a4a22" stroke-width="2" stroke-linejoin="round"/>`);
  }
  out.push(
    `<rect x="-10" y="355" width="${W + 20}" height="6" fill="#b97b40" stroke="#7a4a22" stroke-width="2"/>`,
    fence.join(''),
    `<rect x="-10" y="370" width="${W + 20}" height="6" fill="#b97b40" stroke="#7a4a22" stroke-width="2"/>`,
  );
  // gramado + tufos e florzinhas espalhados
  out.push(`<rect x="0" y="380" width="${W}" height="520" fill="url(#ab-grass)"/>`);
  const tufts: string[] = [];
  for (let i = 0; i < 70; i++) {
    const x = rnd() * W;
    const y = 392 + rnd() * 500;
    if (rnd() < 0.75) {
      tufts.push(`<path d="M${x.toFixed(1)} ${y.toFixed(1)}l-3-7M${x.toFixed(1)} ${y.toFixed(1)}l1-9M${x.toFixed(1)} ${y.toFixed(1)}l4-6" stroke="#4f8f34" stroke-width="2" stroke-linecap="round"/>`);
    } else {
      tufts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" fill="${rnd() < 0.5 ? '#ffffff' : '#ffe46b'}"/>`);
    }
  }
  out.push(`<g>${tufts.join('')}</g>`);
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
