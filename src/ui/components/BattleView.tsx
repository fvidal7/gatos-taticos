// ── Playback da batalha (GDD §5): a UI só anima BattleEvent[]. ──────────────
// O resultado já foi resolvido pelo core; aqui reconstruímos o estado visual
// tick a tick (reprocessando os eventos até o tick atual — barato e puro) e
// avançamos num relógio próprio a 10 ticks/s (1× ou 2×).
// Tabuleiro completo 5×8 em coordenadas GLOBAIS, em 2.5D (a mesma geometria da
// preparação, board25.ts); o lado do jogador é espelhado só em PIXELS, para
// ficar embaixo — grama do meu lado, terra do lado inimigo.
//
// Duas camadas de animação:
//  - declarativa (React + CSS): posição, sono, atordoamento, números, anéis de
//    habilidade — estado que se lê do replay num tick qualquer;
//  - imperativa (Web Animations, battle/fx.ts): o que é INSTANTE — investida,
//    tranco, flash, pulo, morte, projétil, partículas. Dispara quando o playback
//    CRUZA o evento (como os sons) e nunca recalcula regra.
// Tudo anda no mesmo relógio: a velocidade vira playbackRate de toda animação
// do tabuleiro, e o hit-stop congela relógio e animações juntos. O congelamento
// é PAGO de volta (o relógio corre um pouco mais rápido em seguida), então a
// duração total da batalha não muda — o servidor online dá uma janela fixa.

import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { loadConfig, unitById } from '../../core/data.js';
import { hexLayout, radiusForWidth } from '../hex.js';
import { BOARD_SQUASH, DEPTH_PER_R, FIG_PER_HEXW, figBox, heightPerR, tileStyle } from '../board25.js';
import { useElementSize } from '../useElementSize.js';
import type { BattleEvent, BattleResult, Cell, Side } from '../../core/types.js';
import { sfx } from '../sfx.js';
import { abilityName, traitColor } from '../traitColor.js';
import * as fx from '../battle/fx.js';
import { UnitFigure } from './UnitFigure.js';

interface UnitVis {
  idx: number;
  side: Side;
  unitId: string;
  stars: number;
  cell: Cell;
  hp: number;
  maxHp: number;
  shield: number;
  alive: boolean;
  deadAt: number | null;
  sleepUntilTick: number; // Dorminhoco: dorme até este tick (0 = não dorme)
  fromCell: Cell | null; // Arranhador: célula de origem do salto (null = não saltou)
  stunUntilTick: number; // habilidade: atordoada até este tick (0 = livre)
  revivedAt: number | null; // tick em que ressuscitou (Bênção de Bastet)
}

interface Floaty {
  key: string;
  idx: number; // unidade onde o número aparece
  text: string;
  kind: 'dmg' | 'heal' | 'crit';
}

// Disparo de habilidade de trait (evento 'ability'): anel no chão da
// conjuradora, na cor do trait. `label` marca o disparo que ganha o nome da
// habilidade — um por trait/lado/tick, senão os 3 portadores de um bando
// escreveriam o mesmo nome três vezes em cima do outro.
interface Cast {
  key: string;
  traitId: string;
  cell: Cell; // célula da conjuradora NO MOMENTO do disparo (ela pode andar depois)
  label: boolean;
}

// Janela do anel/nome de uma habilidade disparada.
const CAST_TICKS = 10;
// Janela do brilho em quem a habilidade pegou.
const TOUCH_TICKS = 4;
// Janela dos números de dano/cura.
const FLOATY_TICKS = 8;
// Quanto a arte da fileira do fundo sobe acima do tabuleiro (em pegadas) — menos
// que na preparação: em cima está só o cabeçalho da batalha.
const PAD_TOP_PER_FIG = 0.7;
// Hit-stop: congela no crítico e na eliminação (golpe normal não: são dezenas
// por batalha e somariam segundos).
const FREEZE_CRIT_MS = 110;
const FREEZE_KILL_MS = 70;
// Depois de um congelamento, o relógio corre até 30% mais rápido até pagar o
// tempo parado — a duração total da batalha fica a mesma.
const REPAY_RATE = 0.3;
// Cor do projétil por time.
const SHOT_ALLY = '#ffd84d';
const SHOT_FOE = '#ff7070';
// Replay com prazo (online): tempo deixado para o resultado e o resumo depois
// do último golpe, e o teto da aceleração automática.
const FIT_RESERVE_MS = 2500;
const MAX_FIT_RATE = 3;

function replayTo(
  result: BattleResult,
  tick: number,
): {
  units: Map<number, UnitVis>;
  floaties: Floaty[];
  casts: Cast[];
  touched: Map<number, { t: number; traitId: string }>;
} {
  const units = new Map<number, UnitVis>();
  const floaties: Floaty[] = [];
  const casts: Cast[] = [];
  // idx → disparo mais recente que o afetou (para o brilho na cor do trait)
  const touched = new Map<number, { t: number; traitId: string }>();
  const labeled = new Set<string>();
  // O índice do evento desempata as chaves de React: (tick, atacante, alvo) NÃO
  // é único desde que as habilidades entraram — uma unidade pode acertar o
  // mesmo alvo por ataque normal e por AoE no mesmo tick. Como o replay
  // reprocessa sempre a mesma lista na mesma ordem, o índice é estável entre
  // ticks, e é disso que a animação one-shot (CSS no mount) depende.
  let ei = -1;
  for (const e of result.events) {
    ei++;
    if (e.t > tick) break;
    if (e.type === 'spawn') {
      units.set(e.idx, {
        idx: e.idx,
        side: e.side,
        unitId: e.unitId,
        stars: e.stars,
        cell: e.cell,
        hp: e.hp,
        maxHp: e.hp,
        shield: e.shield,
        alive: true,
        deadAt: null,
        sleepUntilTick: e.sleepUntilTick,
        fromCell: e.fromCell ?? null,
        stunUntilTick: 0,
        revivedAt: null,
      });
    } else if (e.type === 'move') {
      units.get(e.idx)!.cell = e.to;
    } else if (e.type === 'attack') {
      const u = units.get(e.target)!;
      u.hp = e.targetHp;
      u.shield = e.targetShield;
      if (tick - e.t < FLOATY_TICKS) {
        floaties.push({ key: `a${ei}`, idx: e.target, text: `-${e.dmg}`, kind: e.crit ? 'crit' : 'dmg' });
      }
    } else if (e.type === 'heal') {
      units.get(e.idx)!.hp = e.hp;
      if (tick - e.t < FLOATY_TICKS) {
        floaties.push({ key: `h${ei}`, idx: e.idx, text: `+${e.amount}`, kind: 'heal' });
      }
    } else if (e.type === 'death') {
      const u = units.get(e.idx)!;
      u.alive = false;
      u.deadAt = e.t;
    } else if (e.type === 'stun') {
      const u = units.get(e.idx)!;
      u.stunUntilTick = Math.max(u.stunUntilTick, e.until);
    } else if (e.type === 'revive') {
      // desfaz a morte: a unidade volta viva, com o HP e na célula do core
      const u = units.get(e.idx)!;
      u.alive = true;
      u.deadAt = null;
      u.hp = e.hp;
      u.cell = e.cell;
      u.revivedAt = e.t;
    } else if (e.type === 'ability') {
      for (const alvo of e.alvos) {
        const prev = touched.get(alvo);
        if (!prev || e.t >= prev.t) touched.set(alvo, { t: e.t, traitId: e.traitId });
      }
      if (tick - e.t < CAST_TICKS) {
        const caster = units.get(e.idx)!;
        // um nome por trait/lado/tick; os demais disparos só desenham o anel
        const lk = `${e.t}|${e.traitId}|${caster.side}`;
        const label = !labeled.has(lk);
        if (label) labeled.add(lk);
        casts.push({ key: `c${ei}`, traitId: e.traitId, cell: { ...caster.cell }, label });
      }
    }
  }
  return { units, floaties, casts, touched };
}

/** Altura (em pegadas) do topo da arte acima do pé da caixa — ver .fig-img. */
const artTop = (stars: number) => (stars >= 3 ? 1.59 : stars === 2 ? 1.47 : 1.37);

interface Props {
  result: BattleResult;
  humanSide: Side;
  title: ReactNode;
  /** Último tick tocado: o placar da rodada passa a valer aqui, junto com o resultado na tela. */
  onEnded?(): void;
  onDone(): void;
  /** Até quando o replay pode tocar (ms, Date.now) — no online, a janela do
   *  servidor, que troca de fase quando ela acaba. Batalha que não caberia
   *  acelera sozinha, em vez de ser cortada no meio. null = sem prazo. */
  deadline?: number | null;
}

export function BattleView({ result, humanSide, title, onEnded, onDone, deadline = null }: Props) {
  const cfg = loadConfig();
  const { cols, rows } = cfg.grid;
  const tps = cfg.battle.ticksPerSecond;
  const [wrapRef, size] = useElementSize<HTMLDivElement>();
  const boardRef = useRef<HTMLDivElement>(null);
  const fxRef = useRef<HTMLDivElement>(null);
  const [tick, setTick] = useState(0);
  const [speed, setSpeed] = useState(1); // escolha do jogador: 1× ou 2×
  // Piso de velocidade para caber no prazo (1 = cabe). Recalculado quando o
  // prazo chega — no online ele vem na mensagem de fase, logo depois da rodada.
  const [minRate, setMinRate] = useState(1);
  // a velocidade que vale: a do jogador, ou mais, se o prazo pedir
  const rate = Math.max(speed, minRate);
  const rateRef = useRef(rate);
  rateRef.current = rate;
  // acc = ms de batalha decorridos; debt = ms congelados ainda não pagos
  const clock = useRef({ acc: 0, last: 0, debt: 0, freezeUntil: 0 });
  const paused = useRef<Animation[]>([]);
  const reduced = useMemo(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false, []);

  const ended = tick >= result.ticks;

  useEffect(() => {
    if (!ended) return;
    onEnded?.();
    result.winner === humanSide ? sfx.win() : result.winner !== 'draw' && sfx.loss();
    // onEnded fora das deps: só interessa a virada de ended, e o callback é
    // recriado a cada render do MatchScreen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ended]);

  // "Fwip" do salto dos Arranhadores: toca 1× no início da batalha (a animação
  // de arco roda no mount de cada saltador, então o som acompanha).
  useEffect(() => {
    if (result.events.some((e) => e.type === 'spawn' && e.fromCell)) sfx.leap();
  }, [result]);

  // Sons conforme o playback CRUZA os eventos (um ref guarda o último tick
  // sonorizado, para não repetir o que já tocou). No máximo um som de cada tipo
  // por avanço: num tick com 3 explosões, 3 "pops" viram um.
  const lastSfxTick = useRef(-1);
  useEffect(() => {
    lastSfxTick.current = -1; // nova batalha reinicia o rastreio
  }, [result]);
  useEffect(() => {
    const from = lastSfxTick.current;
    if (tick <= from) return;
    let died = false;
    let cast = false;
    let revived = false;
    let crit = false;
    for (const e of result.events) {
      if (e.t <= from) continue;
      if (e.t > tick) break;
      if (e.type === 'death') died = true;
      else if (e.type === 'ability') cast = true;
      else if (e.type === 'revive') revived = true;
      else if (e.type === 'attack' && e.crit) crit = true;
    }
    if (died) sfx.death();
    // a ressurreição tem som próprio e vem junto do 'ability' que a causou
    if (revived) sfx.revive();
    else if (cast) sfx.ability();
    if (crit) sfx.crit();
    lastSfxTick.current = tick;
  }, [tick, result]);

  // Relógio: ms de batalha = tempo real × velocidade, parado no hit-stop e
  // pagando o tempo parado em seguida.
  useEffect(() => {
    let raf = 0;
    const c = clock.current;
    c.acc = 0;
    c.debt = 0;
    c.freezeUntil = 0;
    c.last = performance.now();
    const step = (now: number) => {
      const dt = now - c.last;
      c.last = now;
      if (now < c.freezeUntil) {
        c.debt += dt;
      } else {
        const repay = Math.min(c.debt, dt * REPAY_RATE);
        c.debt -= repay;
        c.acc += (dt + repay) * rateRef.current;
      }
      const t = Math.floor(c.acc / (1000 / tps));
      setTick(Math.min(t, result.ticks));
      if (t < result.ticks) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [result, tps]);

  // Quanto falta de batalha ÷ quanto falta de prazo (menos a reserva) = a
  // velocidade mínima. Usa o que já tocou (acc), porque o prazo chega um pouco
  // depois do começo do replay.
  useEffect(() => {
    if (deadline === null) {
      setMinRate(1);
      return;
    }
    const restante = (result.ticks / tps) * 1000 - clock.current.acc;
    const prazo = deadline - Date.now() - FIT_RESERVE_MS;
    const precisa = prazo <= 0 ? MAX_FIT_RATE : restante / prazo;
    setMinRate(Math.min(MAX_FIT_RATE, Math.max(1, precisa)));
  }, [deadline, result, tps]);

  /** Congela relógio e todas as animações do tabuleiro por `ms` (tempo real). */
  const hitStop = (ms: number) => {
    if (reduced) return;
    const c = clock.current;
    const now = performance.now();
    if (now + ms <= c.freezeUntil) return;
    if (now >= c.freezeUntil) {
      // só o que estava rodando — retomar um efeito já terminado o reiniciaria
      paused.current = (boardRef.current?.getAnimations({ subtree: true }) ?? []).filter((a) => a.playState === 'running');
      for (const a of paused.current) a.pause();
    }
    c.freezeUntil = now + ms;
    const resume = () => {
      const left = clock.current.freezeUntil - performance.now();
      if (left > 0) {
        window.setTimeout(resume, left + 1);
        return;
      }
      for (const a of paused.current) a.play();
      paused.current = [];
    };
    window.setTimeout(resume, ms + 1);
  };

  const { units, floaties, casts, touched } = useMemo(() => replayTo(result, tick), [result, tick]);

  // raio limitado pela LARGURA e pela ALTURA disponíveis (telas curtas)
  const rW = size.w > 0 ? radiusForWidth(size.w, cols) : 0;
  const rH = size.h > 0 ? (size.h - 4) / heightPerR(rows, PAD_TOP_PER_FIG) : rW;
  const r = Math.max(0, Math.min(rW, rH));
  const ready = r > 0;
  const layout = hexLayout(cols, rows, r, BOARD_SQUASH);
  const depth = Math.round(r * DEPTH_PER_R);
  const fig = layout.hexW * FIG_PER_HEXW;
  const padTop = Math.round(fig * PAD_TOP_PER_FIG);
  // espelhamento SÓ em pixels: lado do jogador sempre embaixo
  const toScreen = (cell: Cell) => {
    const p = layout.center(cell);
    return humanSide === 'A' ? { x: p.x, y: layout.height - p.y } : { x: layout.width - p.x, y: p.y };
  };
  /** onde o gato pisa, em px do tabuleiro (com o espaço de cima) */
  const feet = (u: UnitVis): fx.Pt => {
    const p = toScreen(u.cell);
    return { x: p.x, y: padTop + p.y };
  };
  const chest = (p: fx.Pt): fx.Pt => ({ x: p.x, y: p.y - fig * 0.55 });

  // corpo (.fig) de cada unidade, para os efeitos imperativos. Um callback por
  // idx (estável), senão o React desligaria e religaria o ref a cada render.
  const unitEls = useRef(new Map<number, HTMLDivElement>());
  const refCbs = useRef(new Map<number, (el: HTMLDivElement | null) => void>());
  const refFor = (idx: number) => {
    let cb = refCbs.current.get(idx);
    if (!cb) {
      cb = (el) => {
        if (el) unitEls.current.set(idx, el);
        else unitEls.current.delete(idx);
      };
      refCbs.current.set(idx, cb);
    }
    return cb;
  };
  const figOf = (idx: number) => unitEls.current.get(idx)?.querySelector<HTMLElement>('.fig') ?? null;

  // Toda animação do tabuleiro (CSS e WAAPI) segue a velocidade do replay —
  // inclusive as que acabaram de montar neste render.
  useLayoutEffect(() => {
    for (const a of boardRef.current?.getAnimations({ subtree: true }) ?? []) {
      if (a.playbackRate !== rate) a.updatePlaybackRate(rate);
    }
  });

  // ── Diretor: dispara os efeitos dos eventos que o playback acabou de cruzar ──
  const dir = useRef<{ result: BattleResult | null; next: number; launch: number; last: number }>({
    result: null,
    next: 0,
    launch: 0,
    last: -1,
  });
  useLayoutEffect(() => {
    const st = dir.current;
    if (st.result !== result) {
      st.result = result;
      st.next = 0;
      st.launch = 0;
      st.last = -1;
      fxRef.current?.replaceChildren();
    }
    const layer = fxRef.current;
    const board = boardRef.current;
    if (!ready || !layer || !board || st.last === tick) return;
    const ctx: fx.FxCtx = { layer, rate, reduced };
    const evs = result.events;
    // pulou vários ticks de uma vez (aba voltou do fundo): sem efeito atrasado
    const behind = st.last >= 0 && tick - st.last > 3;
    const tickF = clock.current.acc / (1000 / tps);

    // 1) antecipação: investida (melee) e disparo (à distância) dos ataques que
    //    caem até o próximo tick — o golpe chega junto com o número de dano
    while (st.launch < evs.length && evs[st.launch].t <= tick + 1) {
      const e = evs[st.launch++];
      if (e.type !== 'attack' || behind || e.t < tick) continue;
      const a = units.get(e.idx);
      const t = units.get(e.target);
      if (!a || !t) continue;
      const pa = feet(a);
      const pt = feet(t);
      const d = fx.dir(pa, pt);
      const body = figOf(e.idx);
      // com movimento reduzido o corpo não pula nem avança: o golpe fica no
      // flash e no número (o projétil segue — é ele que diz quem atirou)
      if (unitById(a.unitId).alcance <= 1) {
        if (body && !reduced) fx.lunge(body, d, rate);
      } else {
        if (body && !reduced) fx.recoil(body, d, rate);
        const lead = Math.min(160, Math.max(70, (e.t - tickF) * (1000 / tps)));
        fx.projectile(ctx, chest(pa), chest(pt), a.side === humanSide ? SHOT_ALLY : SHOT_FOE, lead);
      }
    }

    // 2) o que acontece NESTE tick
    const batch: BattleEvent[] = [];
    while (st.next < evs.length && evs[st.next].t <= tick) batch.push(evs[st.next++]);
    st.last = tick;
    if (behind || batch.length === 0) return;
    // o congelamento vem ANTES dos impactos: pausa o que já corria (a investida
    // no meio) e deixa o flash do golpe tocar durante a pausa
    const crit = batch.some((e) => e.type === 'attack' && e.crit);
    if (crit || batch.some((e) => e.type === 'death')) hitStop(crit ? FREEZE_CRIT_MS : FREEZE_KILL_MS);

    for (const e of batch) {
      if (e.type === 'attack') {
        const t = units.get(e.target);
        if (!t) continue;
        const a = units.get(e.idx);
        const pt = feet(t);
        const d = a ? fx.dir(feet(a), pt) : { x: 0, y: 0 };
        const body = figOf(e.target);
        if (body) {
          fx.flash(body, rate);
          if (!reduced) fx.knock(body, d, rate, !!e.crit);
        }
        const c = chest(pt);
        fx.burst(ctx, { x: c.x - d.x * 8, y: c.y - d.y * 8 }, {
          n: e.crit ? 10 : 5,
          colors: ['#ffffff', '#ffd84d'],
          size: e.crit ? 6 : 4,
          d0: 10,
          d1: e.crit ? 30 : 22,
          ms: 320,
        });
        if (e.crit) {
          fx.slash(ctx, c);
          if (!reduced) fx.shake(board, 6, rate);
        }
      } else if (e.type === 'move') {
        const body = figOf(e.idx);
        if (body && !reduced) fx.hop(body, rate);
        const u = units.get(e.idx);
        if (u) {
          const from = toScreen(e.from);
          fx.burst(ctx, { x: from.x, y: padTop + from.y + 2 }, { n: 6, colors: ['#d9c6a4', '#b9a07c'], size: 4, d0: 8, d1: 16, ms: 380, up: 6 });
        }
      } else if (e.type === 'death') {
        const u = units.get(e.idx);
        const body = figOf(e.idx);
        if (u && body) {
          if (reduced) fx.vanish(body, rate);
          else fx.die(body, u.side === humanSide ? -1 : 1, rate);
        }
        if (u) fx.burst(ctx, chest(feet(u)), { n: 14, colors: ['#ffffff', '#d9dcef', '#b9bdd6'], size: 6, d0: 16, d1: 34, ms: 520 });
      } else if (e.type === 'wake') {
        const u = units.get(e.idx);
        const body = figOf(e.idx);
        if (body && !reduced) fx.startle(body, rate);
        if (u) fx.popText(ctx, '!', { x: feet(u).x, y: feet(u).y - fig * (artTop(u.stars) + 0.15) }, 'bfx-bang');
      } else if (e.type === 'revive') {
        const u = units.get(e.idx);
        const body = figOf(e.idx);
        if (body) fx.revive(body, rate, reduced);
        if (u) fx.burst(ctx, chest(feet(u)), { n: 12, colors: ['#fff3b0', '#ffd84d'], size: 5, d0: 14, d1: 30, ms: 560 });
      } else if (e.type === 'heal') {
        const u = units.get(e.idx);
        if (u) fx.burst(ctx, chest(feet(u)), { n: 6, colors: ['#8dff99', '#ffffff'], size: 4, d0: 8, d1: 18, ms: 520, up: 14 });
      } else if (e.type === 'ability') {
        const u = units.get(e.idx);
        if (u) {
          const cor = traitColor(e.traitId);
          fx.burst(ctx, chest(feet(u)), { n: 10, colors: [cor, '#ffffff'], size: 5, d0: 14, d1: 28, ms: 480 });
        }
      }
    }
  });

  const frenzy = tick >= cfg.battle.frenzyStartTick;

  // peças ordenadas pelo y de TELA: a de baixo é desenhada depois e cobre a
  // lateral da de cima (o espelhamento inverte a ordem das fileiras globais)
  const tiles = useMemo(() => {
    const list: { cell: Cell; x: number; y: number; mine: boolean }[] = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const cell = { col, row };
        const p = toScreen(cell);
        const mine = humanSide === 'A' ? row < rows / 2 : row >= rows / 2;
        list.push({ cell, x: p.x, y: p.y, mine });
      }
    }
    return list.sort((a, b) => a.y - b.y || a.x - b.x);
    // toScreen depende só do layout e do lado
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r, humanSide, cols, rows]);

  const resultText =
    result.winner === 'draw' ? 'Empate' : result.winner === humanSide ? 'Vitória!' : 'Derrota';

  return (
    <div className="battle-view">
      <div className="battle-header">
        <span className="battle-title">{title}</span>
        <span className={`battle-clock${frenzy ? ' battle-frenzy' : ''}`}>
          {frenzy ? 'Frenesi · ' : ''}
          {(tick / tps).toFixed(0)}s
        </span>
        <button className="btn btn-mini" onClick={() => setSpeed(speed === 1 ? 2 : 1)} aria-label="Velocidade do replay">
          {/* a que vale de fato: com prazo apertado pode ser "1,4×" */}
          {Number.isInteger(rate) ? rate : rate.toFixed(1).replace('.', ',')}×
        </button>
      </div>
      <div ref={wrapRef} className="battle-board-wrap">
        <div
          ref={boardRef}
          className={`board battle-board25${frenzy ? ' board-frenzy' : ''}`}
          style={ready ? { width: layout.width, height: padTop + layout.height + depth } : undefined}
        >
          {ready &&
            tiles.map((t) => (
              <div
                key={`${t.cell.col},${t.cell.row}`}
                className={`tile25${t.mine ? '' : ' tile-foe'}${(t.cell.col + t.cell.row) % 2 ? ' tile-alt' : ''}`}
                style={tileStyle(t.x, t.y, layout, depth, padTop)}
              />
            ))}
          {ready &&
            [...units.values()]
              .filter((u) => u.alive || (u.deadAt !== null && tick - u.deadAt < 6))
              .map((u) => {
                const p = toScreen(u.cell);
                const box = figBox(p.x, p.y, fig, padTop);
                const sleeping = u.sleepUntilTick > tick;
                // sono protege e tem visual próprio; stun só aparece em quem está acordado
                const stunned = !sleeping && u.alive && u.stunUntilTick > tick;
                const reviving = u.revivedAt !== null && tick - u.revivedAt < 7;
                const touch = touched.get(u.idx);
                const touchedNow = touch !== undefined && tick - touch.t < TOUCH_TICKS && tick >= touch.t;
                // Arranhador: renderiza no destino, mas a animação (CSS, one-shot no
                // mount) o traz em arco da origem. --leap-dx/dy = deslocamento da
                // origem relativo ao destino, em pixels de tela (já espelhados).
                let leap: { dx: number; dy: number } | null = null;
                if (u.fromCell && tick < 8) {
                  const fp = toScreen(u.fromCell);
                  leap = { dx: fp.x - p.x, dy: fp.y - p.y };
                }
                const hpPct = Math.max(0, u.hp / u.maxHp) * 100;
                return (
                  <div
                    key={u.idx}
                    ref={refFor(u.idx)}
                    className={
                      `bunit${u.side === humanSide ? ' bunit-ally' : ' bunit-foe'}${u.alive ? '' : ' bunit-dead'}` +
                      `${sleeping ? ' bunit-sleep' : ''}${stunned ? ' bunit-stun' : ''}` +
                      `${touchedNow ? ' bunit-touched' : ''}${leap ? ' bunit-leap' : ''}`
                    }
                    style={
                      {
                        left: box.left,
                        top: box.top,
                        width: fig,
                        height: fig,
                        // quem está mais embaixo na tela fica na frente
                        zIndex: 10 + Math.round(p.y),
                        '--leap-dx': `${leap?.dx ?? 0}px`,
                        '--leap-dy': `${leap?.dy ?? 0}px`,
                        '--ac': touch ? traitColor(touch.traitId) : undefined,
                      } as React.CSSProperties
                    }
                  >
                    <UnitFigure unitId={u.unitId} stars={u.stars} sizePx={fig} idleSeed={u.idx} hideStars />
                    <div className="bhp-wrap" style={{ bottom: fig * artTop(u.stars) + 2 }}>
                      {u.stars > 1 && <span className="bhp-stars">{'★'.repeat(u.stars)}</span>}
                      <div className="bhp">
                        <i className="bhp-ghost" style={{ width: `${hpPct}%` }} />
                        <i className="bhp-fill" style={{ width: `${hpPct}%` }} />
                        {u.shield > 0 && <i className="bhp-shield" style={{ width: `${Math.min(1, u.shield / u.maxHp) * 100}%` }} />}
                      </div>
                    </div>
                    {sleeping && (
                      <span className="bzz" aria-hidden="true">
                        <i>z</i>
                        <i>z</i>
                        <i>Z</i>
                      </span>
                    )}
                    {stunned && (
                      <span className="bstars" aria-hidden="true">
                        <i>★</i>
                        <i>★</i>
                        <i>★</i>
                      </span>
                    )}
                    {reviving && <span className="revive-halo" aria-hidden="true" />}
                  </div>
                );
              })}
          {/* habilidades de trait (GDD §3.10.4): anel no chão da conjuradora + o
              nome, na cor do trait. A UI só lê o evento 'ability' — quem fez o quê é do core. */}
          {ready &&
            casts.map((c) => {
              const p = toScreen(c.cell);
              const cor = traitColor(c.traitId);
              const ring = layout.hexW * 1.6;
              const nome = abilityName(c.traitId);
              // O rótulo é centrado em x e sobe na animação; sem limite ele sai do
              // tabuleiro pelos lados nas colunas das pontas e por cima na fileira
              // do fundo. ~3,6px por caractere a 11px + o padding — estimativa serve.
              const meia = Math.min(nome.length * 3.6 + 12, layout.width / 2);
              const lx = Math.min(Math.max(p.x, meia), layout.width - meia);
              const ly = Math.max(padTop + p.y - fig * 1.75, 12);
              return (
                <Fragment key={c.key}>
                  <span
                    className="ability-ring"
                    aria-hidden="true"
                    style={{ left: p.x, top: padTop + p.y, width: ring, height: ring * BOARD_SQUASH * 0.8, ['--tc']: cor } as React.CSSProperties}
                  />
                  {c.label && (
                    <span className="ability-name" style={{ left: lx, top: ly, ['--tc']: cor } as React.CSSProperties}>
                      {nome}
                    </span>
                  )}
                </Fragment>
              );
            })}
          {ready &&
            floaties.map((f) => {
              const u = units.get(f.idx);
              if (!u) return null;
              const p = feet(u);
              return (
                <span key={f.key} className={`floaty floaty-${f.kind}`} style={{ left: p.x, top: p.y - fig * (artTop(u.stars) + 0.1) }}>
                  {f.text}
                </span>
              );
            })}
          {/* camada dos efeitos imperativos (partículas, projéteis): sem filhos do React */}
          <div ref={fxRef} className="bfx" aria-hidden="true" />
          {ended && (
            <div className="battle-result">
              <span
                className={`battle-result-text${
                  result.winner === 'draw' ? '' : result.winner === humanSide ? ' battle-win' : ' battle-loss'
                }`}
              >
                {resultText}
              </span>
              <button className="btn btn-battle" onClick={onDone}>
                Continuar
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
