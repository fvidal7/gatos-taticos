// ── Efeitos sonoros sintetizados (Web Audio API). ──────────────────────────
// Zero assets: cada som é gerado por osciladores + envelope, então não pesa no
// bundle do PWA (a preocupação de KB que vale para os sprites). É camada de
// APRESENTAÇÃO — o core nunca sabe que existe (regra nº 1 do projeto).
//
// O AudioContext só nasce na primeira chamada (que sempre vem de um gesto do
// usuário — compra, reroll, clique), como os navegadores exigem. Mudo é
// persistido em localStorage e silencia som E haptics.

let ctx: AudioContext | null = null;
let muted = false;
try {
  muted = localStorage.getItem('gatos:muted') === '1';
} catch {
  // localStorage indisponível (modo privado etc.) — segue sem persistência
}

function audio(): AudioContext | null {
  if (muted) return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

interface ToneOpts {
  freq: number;
  dur: number;
  type?: OscillatorType;
  gain?: number;
  slideTo?: number;
  delay?: number;
}

/** Uma nota com envelope percussivo (attack curto, decay exponencial). */
function tone({ freq, dur, type = 'sine', gain = 0.14, slideTo, delay = 0 }: ToneOpts): void {
  const c = audio();
  if (!c) return;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.03);
}

/** Arpejo: as notas entram em sequência (delay crescente). */
function arp(freqs: number[], step: number, opts: Omit<ToneOpts, 'freq' | 'delay'>): void {
  freqs.forEach((f, i) => tone({ ...opts, freq: f, delay: i * step }));
}

function vibrate(pattern: number | number[]): void {
  if (muted) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // vibrate não suportado — ignora
  }
}

export const sfx = {
  get muted(): boolean {
    return muted;
  },
  setMuted(m: boolean): void {
    muted = m;
    try {
      localStorage.setItem('gatos:muted', m ? '1' : '0');
    } catch {
      // sem persistência; a sessão ainda respeita o flag em memória
    }
  },
  /** compra da loja — "pluck" curto subindo */
  buy(): void {
    tone({ freq: 520, slideTo: 760, dur: 0.11, type: 'triangle', gain: 0.11 });
  },
  /** reroll — chiado curto de embaralhar */
  reroll(): void {
    tone({ freq: 280, slideTo: 190, dur: 0.09, type: 'sawtooth', gain: 0.06 });
    tone({ freq: 440, dur: 0.07, delay: 0.05, type: 'triangle', gain: 0.05 });
  },
  /** venda — tom descendente suave */
  sell(): void {
    tone({ freq: 420, slideTo: 240, dur: 0.13, type: 'triangle', gain: 0.09 });
  },
  /** posicionar unidade no campo — tique discreto */
  place(): void {
    tone({ freq: 330, dur: 0.05, type: 'sine', gain: 0.06 });
  },
  /** fusão 1★→2★ — acorde ascendente + haptic curto */
  merge(): void {
    arp([523, 659, 784], 0.055, { dur: 0.16, type: 'triangle', gain: 0.11 });
    vibrate(15);
  },
  /** fusão até 3★ — acorde maior, brilho dourado, haptic mais forte */
  merge3(): void {
    arp([523, 659, 784, 1046], 0.06, { dur: 0.26, type: 'triangle', gain: 0.13 });
    vibrate([20, 40, 35]);
  },
  /** salto do Arranhador para a retaguarda inimiga — "fwip" subindo + tap de pouso */
  leap(): void {
    tone({ freq: 240, slideTo: 680, dur: 0.16, type: 'sawtooth', gain: 0.05 });
    tone({ freq: 520, dur: 0.05, delay: 0.13, type: 'triangle', gain: 0.05 });
  },
  /** morte de unidade na batalha — "pop" grave e curto */
  death(): void {
    tone({ freq: 170, slideTo: 85, dur: 0.11, type: 'square', gain: 0.045 });
  },
  /** habilidade de trait disparou — brilho curto ascendente (GDD §3.10.4) */
  ability(): void {
    arp([659, 988], 0.05, { dur: 0.15, type: 'triangle', gain: 0.07 });
  },
  /** golpe crítico (Emboscada) — estalo seco e agudo */
  crit(): void {
    tone({ freq: 1050, slideTo: 320, dur: 0.09, type: 'square', gain: 0.055 });
  },
  /** Bênção de Bastet — subida cintilante, o único "desfaz a morte" do jogo */
  revive(): void {
    arp([523, 784, 1046, 1318], 0.06, { dur: 0.32, type: 'sine', gain: 0.09 });
    vibrate([12, 30, 22]);
  },
  /** fim da batalha — vitória (arpejo) / derrota (tom caindo) */
  win(): void {
    arp([523, 659, 784, 1046], 0.07, { dur: 0.28, type: 'triangle', gain: 0.12 });
  },
  loss(): void {
    tone({ freq: 300, slideTo: 150, dur: 0.4, type: 'sine', gain: 0.11 });
  },
  /** dano ao jogador — só haptic (o som fica para o desfecho) */
  damage(): void {
    vibrate(25);
  },
  /** fim de partida em 1º — fanfarra */
  victory(): void {
    arp([523, 659, 784, 1046, 1318], 0.1, { dur: 0.24, type: 'triangle', gain: 0.12 });
    vibrate([30, 50, 30, 50, 70]);
  },
  /** prêmio da rodada PvE — a caixa amassa (thunk grave) e o gato salta (brilho) */
  loot(): void {
    tone({ freq: 190, slideTo: 110, dur: 0.12, type: 'square', gain: 0.07 });
    tone({ freq: 330, dur: 0.07, type: 'triangle', gain: 0.05, delay: 0.06 });
    arp([659, 880, 1175, 1568], 0.07, { dur: 0.24, type: 'triangle', gain: 0.12 });
    vibrate([15, 40, 25]);
  },
};
