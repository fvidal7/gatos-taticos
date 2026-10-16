// ── Efeitos imperativos da batalha (Web Animations API) ──────────────────────
// O que é INSTANTE na luta: investida, tranco, flash, pulo, morte, projétil,
// partículas, tremida. O BattleView dispara estes efeitos quando o playback
// CRUZA o evento correspondente; nada aqui lê ou decide regra (regra nº 1) —
// recebe elementos e pixels já calculados.
//
// Todo efeito nasce com playbackRate = velocidade do replay, e o BattleView
// pausa e retoma todos juntos no hit-stop, então os efeitos vivem no MESMO
// relógio da batalha. Durações são em "ms de batalha" (a 1×).
//
// Transform dos efeitos de corpo usa `composite: 'add'`: investida, tranco e
// pulo se SOMAM quando se sobrepõem (um gato que anda e apanha no mesmo tick
// faz as duas coisas, em vez de uma apagar a outra).

export interface FxCtx {
  /** camada de partículas/projéteis (filha do tabuleiro, sem filhos do React) */
  layer: HTMLElement;
  /** velocidade do replay (1 ou 2) */
  rate: number;
  /** prefers-reduced-motion: só o essencial (flash e números) */
  reduced: boolean;
}

export interface Pt {
  x: number;
  y: number;
}

function play(el: Element, kf: Keyframe[], opts: KeyframeAnimationOptions, rate: number): Animation {
  const a = el.animate(kf, opts);
  a.playbackRate = rate;
  return a;
}

/** Vetor unitário de `a` para `b` (0,0 se coincidem). */
export function dir(a: Pt, b: Pt): Pt {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  return d > 0 ? { x: (b.x - a.x) / d, y: (b.y - a.y) / d } : { x: 0, y: 0 };
}

// ── corpo (o .fig do gato) ───────────────────────────────────────────────────

/** Melee: recua (antecipação), avança no alvo e volta. O golpe cai a ~60%. */
export function lunge(fig: HTMLElement, d: Pt, rate: number, ms = 170): void {
  play(
    fig,
    [
      { transform: 'translate(0, 0) scale(1, 1)' },
      { transform: `translate(${-d.x * 5}px, ${-d.y * 5}px) scale(0.94, 1.06)`, offset: 0.35 },
      { transform: `translate(${d.x * 16}px, ${d.y * 16}px) scale(1.1, 0.92)`, offset: 0.6 },
      { transform: `translate(${d.x * 2}px, ${d.y * 2}px) scale(1, 1)`, offset: 0.82 },
      { transform: 'translate(0, 0) scale(1, 1)' },
    ],
    { duration: ms, easing: 'ease-out', composite: 'add' },
    rate,
  );
}

/** Quem atira: dá um tranco para trás no disparo. */
export function recoil(fig: HTMLElement, d: Pt, rate: number): void {
  play(
    fig,
    [
      { transform: 'translate(0, 0) scale(1, 1)' },
      { transform: `translate(${-d.x * 6}px, ${-d.y * 6}px) scale(1.06, 0.95)`, offset: 0.3 },
      { transform: 'translate(0, 0) scale(1, 1)' },
    ],
    { duration: 200, easing: 'ease-out', composite: 'add' },
    rate,
  );
}

/** Quem apanha: tranco na direção do golpe. */
export function knock(fig: HTMLElement, d: Pt, rate: number, strong = false): void {
  const k = strong ? 9 : 5;
  play(
    fig,
    [
      { transform: 'translate(0, 0) rotate(0deg)' },
      { transform: `translate(${d.x * k}px, ${d.y * k}px) rotate(${d.x * (strong ? 8 : 4)}deg)`, offset: 0.25 },
      { transform: 'translate(0, 0) rotate(0deg)' },
    ],
    { duration: strong ? 300 : 240, easing: 'ease-out', composite: 'add' },
    rate,
  );
}

/** Flash branco de impacto (no corpo inteiro: arte + base). */
export function flash(fig: HTMLElement, rate: number, color?: string): void {
  const hit = color ? `brightness(1.6) drop-shadow(0 0 6px ${color})` : 'brightness(2.6) saturate(0.3)';
  play(fig, [{ filter: 'none' }, { filter: hit, offset: 0.2 }, { filter: 'none' }], { duration: 180 }, rate);
}

/** Pulo de casa em casa: agacha, estica no ar, amassa no pouso. */
export function hop(fig: HTMLElement, rate: number, ms = 300): void {
  play(
    fig,
    [
      { transform: 'translateY(0) scale(1, 1)' },
      { transform: 'translateY(0) scale(1.12, 0.86)', offset: 0.14 },
      { transform: 'translateY(-14px) scale(0.92, 1.1)', offset: 0.5 },
      { transform: 'translateY(0) scale(1.14, 0.84)', offset: 0.84 },
      { transform: 'translateY(0) scale(1, 1)' },
    ],
    { duration: ms, easing: 'ease-out', composite: 'add' },
    rate,
  );
}

/** Acordou: pulo de susto. */
export function startle(fig: HTMLElement, rate: number): void {
  play(
    fig,
    [
      { transform: 'translateY(0) scale(1, 1)' },
      { transform: 'translateY(-14px) scale(0.9, 1.14)', offset: 0.4 },
      { transform: 'translateY(0) scale(1.12, 0.88)', offset: 0.75 },
      { transform: 'translateY(0) scale(1, 1)' },
    ],
    { duration: 380, easing: 'ease-out', composite: 'add' },
    rate,
  );
}

/** Morte: gira, sobe um pouco, cai e some. Fica no estado final (o React
 *  desmonta a unidade alguns ticks depois). */
export function die(fig: HTMLElement, side: number, rate: number): void {
  play(
    fig,
    [
      { transform: 'translate(0, 0) rotate(0deg) scale(1)', opacity: 1 },
      { transform: `translate(${side * 8}px, -16px) rotate(${side * 90}deg) scale(1)`, opacity: 1, offset: 0.4 },
      { transform: `translate(${side * 14}px, 4px) rotate(${side * 180}deg) scale(0.5)`, opacity: 0 },
    ],
    { duration: 520, easing: 'ease-in', fill: 'forwards' },
    rate,
  );
}

/** Morte com movimento reduzido (prefers-reduced-motion): só some. */
export function vanish(fig: HTMLElement, rate: number): void {
  play(fig, [{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: 'ease-in', fill: 'forwards' }, rate);
}

/** Ressurreição: desfaz a morte e volta com um pop (sem o pop, com movimento
 *  reduzido — basta desfazer). */
export function revive(fig: HTMLElement, rate: number, reduced = false): void {
  for (const a of fig.getAnimations()) a.cancel();
  if (reduced) return;
  play(
    fig,
    [
      { transform: 'scale(0.4)', opacity: 0.3, filter: 'brightness(3)' },
      { transform: 'scale(1.18)', opacity: 1, filter: 'brightness(1.6)', offset: 0.55 },
      { transform: 'scale(1)', opacity: 1, filter: 'none' },
    ],
    { duration: 620, easing: 'ease-out' },
    rate,
  );
}

/** Tremida do tabuleiro (crítico, explosão). */
export function shake(el: HTMLElement, px: number, rate: number): void {
  const kf: Keyframe[] = [];
  for (let i = 0; i <= 6; i++) {
    const k = 1 - i / 6;
    kf.push({ transform: i === 6 ? 'translate(0, 0)' : `translate(${(i % 2 ? -1 : 1) * px * k}px, ${((i % 3) - 1) * px * 0.5 * k}px)` });
  }
  play(el, kf, { duration: 260, composite: 'add' }, rate);
}

// ── camada de efeitos (partículas, projéteis, textos) ────────────────────────

function spawn(ctx: FxCtx, cls: string, p: Pt, css = ''): HTMLElement {
  const el = document.createElement('i');
  el.className = cls;
  el.style.cssText = `left:${p.x}px;top:${p.y}px;${css}`;
  ctx.layer.appendChild(el);
  return el;
}

/** Explosão de pixels quadrados (combina com a arte). `up` achata e sobe o
 *  leque — poeira de pouso, faísca de chão. */
export function burst(
  ctx: FxCtx,
  p: Pt,
  o: { n: number; colors: string[]; size: number; d0: number; d1: number; ms: number; up?: number },
): void {
  if (ctx.reduced) return;
  for (let i = 0; i < o.n; i++) {
    const s = spawn(ctx, 'bfx-px', p, `width:${o.size}px;height:${o.size}px;background:${o.colors[i % o.colors.length]}`);
    // ângulo espalhado de forma regular + jitter do próprio índice (sem
    // Math.random: o mesmo replay solta as mesmas partículas)
    const ang = (i / o.n) * Math.PI * 2 + ((i * 7919) % 13) / 20;
    const dist = o.d0 + (((i * 104729) % 17) / 17) * (o.d1 - o.d0);
    const dx = Math.cos(ang) * dist;
    const dy = Math.sin(ang) * dist * (o.up ? 0.45 : 1) - (o.up ?? 0);
    const a = play(
      s,
      [
        { transform: 'translate(-50%, -50%)', opacity: 1 },
        { transform: `translate(-50%, -50%) translate(${dx}px, ${dy}px)`, opacity: 0 },
      ],
      { duration: o.ms, easing: 'cubic-bezier(.2,.8,.3,1)' },
      ctx.rate,
    );
    a.onfinish = () => s.remove();
  }
}

/** Projétil do atacante à distância: bolinha na cor do time, em arco. */
export function projectile(ctx: FxCtx, from: Pt, to: Pt, color: string, ms: number): void {
  const s = spawn(ctx, 'bfx-proj', from, `background:${color};box-shadow:0 0 8px ${color}`);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const arc = Math.min(28, Math.hypot(dx, dy) * 0.22);
  const a = play(
    s,
    [
      { transform: 'translate(-50%, -50%)' },
      { transform: `translate(-50%, -50%) translate(${dx / 2}px, ${dy / 2 - arc}px)` },
      { transform: `translate(-50%, -50%) translate(${dx}px, ${dy}px)` },
    ],
    { duration: ms, easing: 'linear', fill: 'forwards' },
    ctx.rate,
  );
  a.onfinish = () => s.remove();
}

/** Arranhão do crítico: três riscos que se abrem e somem sobre o alvo. */
export function slash(ctx: FxCtx, p: Pt): void {
  if (ctx.reduced) return;
  for (let i = 0; i < 3; i++) {
    const s = spawn(ctx, 'bfx-slash', { x: p.x - 13 + i * 10, y: p.y - 22 });
    const a = play(
      s,
      [
        { transform: 'rotate(28deg) scaleY(0)', opacity: 1 },
        { transform: 'rotate(28deg) scaleY(1)', opacity: 1, offset: 0.35 },
        { transform: 'rotate(28deg) scaleY(1)', opacity: 0 },
      ],
      { duration: 300, delay: i * 40, easing: 'ease-out', fill: 'backwards' },
      ctx.rate,
    );
    a.onfinish = () => s.remove();
  }
}

/** Texto que estoura e sobe ("!" do despertar). */
export function popText(ctx: FxCtx, text: string, p: Pt, cls: string, ms = 700): void {
  const s = spawn(ctx, cls, p);
  s.textContent = text;
  const a = play(
    s,
    [
      { transform: 'translate(-50%, 0) scale(0.3)', opacity: 0 },
      { transform: 'translate(-50%, -8px) scale(1.35)', opacity: 1, offset: 0.18 },
      { transform: 'translate(-50%, -12px) scale(1)', opacity: 1, offset: 0.4 },
      { transform: 'translate(-50%, -26px) scale(1)', opacity: 0 },
    ],
    { duration: ms, easing: 'ease-out' },
    ctx.rate,
  );
  a.onfinish = () => s.remove();
}
