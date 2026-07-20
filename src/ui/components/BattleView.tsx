// ── Playback da batalha (GDD §5): a UI só anima BattleEvent[]. ──────────────
// O resultado já foi resolvido pelo core; aqui reconstruímos o estado visual
// tick a tick (reprocessando os eventos até o tick atual — barato e puro) e
// avançamos com requestAnimationFrame a 10 ticks/s (1× ou 2×).
// Tabuleiro completo 5×8 em coordenadas GLOBAIS; o lado do jogador é
// espelhado apenas em PIXELS para ficar embaixo.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { loadConfig, unitById } from '../../core/data.js';
import { hexLayout, radiusForWidth, HEX_CLIP } from '../hex.js';
import type { BattleResult, Cell, Side } from '../../core/types.js';
import { sfx } from '../sfx.js';
import { UnitChip } from './UnitChip.js';

function useElementSize<T extends HTMLElement>(): [React.RefObject<T | null>, { w: number; h: number }] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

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
  hitAt: number | null; // último tick em que recebeu dano
  attackingAt: number | null; // último tick em que desferiu ataque
  attackTargetIdx: number | null; // alvo do último ataque (dash direcional do melee)
  sleepUntilTick: number; // Dorminhoco: dorme até este tick (0 = não dorme)
  wokeAt: number | null; // tick em que acordou (para o flash de despertar)
  fromCell: Cell | null; // Arranhador: célula de origem do salto (null = não saltou)
}

interface Floaty {
  key: string;
  idx: number; // unidade onde o número aparece
  t: number;
  text: string;
  kind: 'dmg' | 'heal';
}

// Raio (tracer) de um ataque à distância: da célula do atacante à do alvo.
interface Shot {
  key: string;
  from: Cell;
  to: Cell;
  t: number;
  cost: number; // custo do atacante → cor do tracer
}

// Janela (em ticks) em que uma unidade fica "reagindo" a um ataque dado/recebido.
const REACT_TICKS = 2;
// Janela em que o tracer de um ataque à distância fica visível.
const SHOT_TICKS = 3;

function replayTo(
  result: BattleResult,
  tick: number,
): { units: Map<number, UnitVis>; floaties: Floaty[]; shots: Shot[] } {
  const units = new Map<number, UnitVis>();
  const floaties: Floaty[] = [];
  const shots: Shot[] = [];
  const FLOATY_TICKS = 8;
  for (const e of result.events) {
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
        hitAt: null,
        attackingAt: null,
        attackTargetIdx: null,
        sleepUntilTick: e.sleepUntilTick,
        wokeAt: null,
        fromCell: e.fromCell ?? null,
      });
    } else if (e.type === 'wake') {
      units.get(e.idx)!.wokeAt = e.t;
    } else if (e.type === 'move') {
      units.get(e.idx)!.cell = e.to;
    } else if (e.type === 'attack') {
      const u = units.get(e.target)!;
      u.hp = e.targetHp;
      u.shield = e.targetShield;
      u.hitAt = e.t;
      const attacker = units.get(e.idx)!;
      attacker.attackingAt = e.t;
      attacker.attackTargetIdx = e.target;
      if (tick - e.t < FLOATY_TICKS) {
        floaties.push({ key: `a${e.t}-${e.idx}-${e.target}`, idx: e.target, t: e.t, text: `-${e.dmg}`, kind: 'dmg' });
      }
      // atacante à distância desenha um tracer até o alvo, na cor do seu custo
      if (tick - e.t < SHOT_TICKS && unitById(attacker.unitId).alcance > 1) {
        shots.push({ key: `s${e.t}-${e.idx}-${e.target}`, from: attacker.cell, to: u.cell, t: e.t, cost: unitById(attacker.unitId).custo });
      }
    } else if (e.type === 'heal') {
      units.get(e.idx)!.hp = e.hp;
      if (tick - e.t < FLOATY_TICKS) {
        floaties.push({ key: `h${e.t}-${e.idx}`, idx: e.idx, t: e.t, text: `+${e.amount}`, kind: 'heal' });
      }
    } else if (e.type === 'death') {
      const u = units.get(e.idx)!;
      u.alive = false;
      u.deadAt = e.t;
    }
  }
  return { units, floaties, shots };
}

interface Props {
  result: BattleResult;
  humanSide: Side;
  title: string;
  /** Último tick tocado: o placar da rodada passa a valer aqui, junto com o resultado na tela. */
  onEnded?(): void;
  onDone(): void;
}

export function BattleView({ result, humanSide, title, onEnded, onDone }: Props) {
  const cfg = loadConfig();
  const { cols, rows } = cfg.grid;
  const tps = cfg.battle.ticksPerSecond;
  const [ref, size] = useElementSize<HTMLDivElement>();
  const [tick, setTick] = useState(0);
  const [speed, setSpeed] = useState(1);
  const clock = useRef({ acc: 0, last: 0 });
  const speedRef = useRef(speed);
  speedRef.current = speed;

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
  // de arco roda no mount de cada saltador, wall-clock, então o som acompanha).
  useEffect(() => {
    if (result.events.some((e) => e.type === 'spawn' && e.fromCell)) sfx.leap();
  }, [result]);

  // "Pop" de morte conforme o playback cruza cada evento de morte. Um ref
  // guarda o último tick sonorizado para não repetir mortes já tocadas.
  const lastSfxTick = useRef(-1);
  useEffect(() => {
    lastSfxTick.current = -1; // nova batalha reinicia o rastreio
  }, [result]);
  useEffect(() => {
    const from = lastSfxTick.current;
    if (tick > from) {
      const died = result.events.some((e) => e.type === 'death' && e.t > from && e.t <= tick);
      if (died) sfx.death();
      lastSfxTick.current = tick;
    }
  }, [tick, result]);

  useEffect(() => {
    let raf = 0;
    clock.current.last = performance.now();
    const step = (now: number) => {
      clock.current.acc += (now - clock.current.last) * speedRef.current;
      clock.current.last = now;
      const t = Math.floor(clock.current.acc / (1000 / tps));
      setTick(Math.min(t, result.ticks));
      if (t < result.ticks) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [result, tps]);

  const { units, floaties, shots } = useMemo(() => replayTo(result, tick), [result, tick]);

  // raio limitado pela LARGURA e pela ALTURA disponíveis (telas curtas)
  const width = size.w;
  const rW = width > 0 ? radiusForWidth(width, cols) : 0;
  const rH = size.h > 0 ? size.h / (0.75 * (rows - 1) + 1) / 2 : rW;
  const r = Math.min(rW, rH || rW);
  const layout = hexLayout(cols, rows, r);
  // espelhamento SÓ em pixels: lado do jogador sempre embaixo
  const toScreen = (cell: Cell) => {
    const p = layout.center(cell);
    return humanSide === 'A' ? { x: p.x, y: layout.height - p.y } : { x: layout.width - p.x, y: p.y };
  };

  const frenzy = tick >= cfg.battle.frenzyStartTick;
  const cells: Cell[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) cells.push({ col, row });
  }

  const resultText =
    result.winner === 'draw' ? 'Empate' : result.winner === humanSide ? 'Vitória!' : 'Derrota';

  return (
    <div className="battle-view">
      <div className="battle-header">
        <span className="battle-title">{title}</span>
        <span className={`battle-clock${frenzy ? ' battle-frenzy' : ''}`}>
          {frenzy ? '⚡ ' : ''}
          {(tick / tps).toFixed(0)}s
        </span>
        <button className="btn btn-mini" onClick={() => setSpeed(speed === 1 ? 2 : 1)}>
          {speed}×
        </button>
      </div>
      <div ref={ref} className="battle-board-wrap">
        <div
          className={`board battle-board${frenzy ? ' board-frenzy' : ''}`}
          style={{ width: layout.width || undefined, height: layout.height || undefined }}
        >
        {width > 0 &&
          cells.map((cell) => {
            const { x, y } = toScreen(cell);
            const mine = humanSide === 'A' ? cell.row < rows / 2 : cell.row >= rows / 2;
            return (
              <div
                key={`${cell.col},${cell.row}`}
                className={`hex-cell${mine ? '' : ' hex-enemy'}`}
                style={{
                  width: layout.hexW - 3,
                  height: layout.hexH - 3,
                  left: x - layout.hexW / 2 + 1.5,
                  top: y - layout.hexH / 2 + 1.5,
                  clipPath: HEX_CLIP,
                }}
              />
            );
          })}
        {width > 0 &&
          [...units.values()]
            .filter((u) => u.alive || (u.deadAt !== null && tick - u.deadAt < 6))
            .map((u) => {
              const { x, y } = toScreen(u.cell);
              const size = layout.hexW * 0.78;
              const hit = u.hitAt !== null && tick - u.hitAt < REACT_TICKS;
              const attacking = u.attackingAt !== null && tick - u.attackingAt < REACT_TICKS;
              const low = u.alive && u.hp / u.maxHp < 0.25;
              const sleeping = u.sleepUntilTick > tick;
              const waking = u.wokeAt !== null && tick - u.wokeAt < 4;
              const dying = !u.alive && u.deadAt !== null && tick - u.deadAt < 6;
              // melee que ataca dá um micro-dash na direção do alvo (vetor unitário
              // em pixels de tela, já espelhados por toScreen)
              let dash: { x: number; y: number } | null = null;
              if (attacking && unitById(u.unitId).alcance <= 1 && u.attackTargetIdx !== null) {
                const tgt = units.get(u.attackTargetIdx);
                if (tgt) {
                  const tp = toScreen(tgt.cell);
                  const dl = Math.hypot(tp.x - x, tp.y - y) || 1;
                  dash = { x: (tp.x - x) / dl, y: (tp.y - y) / dl };
                }
              }
              // Arranhador: renderiza no destino, mas a animação (CSS, one-shot no
              // mount) o traz em arco da origem. --leap-dx/dy = deslocamento da
              // origem relativo ao destino, em pixels de tela (já espelhados).
              let leap: { dx: number; dy: number } | null = null;
              if (u.fromCell) {
                const fp = toScreen(u.fromCell);
                leap = { dx: fp.x - x, dy: fp.y - y };
              }
              return (
                <div
                  key={u.idx}
                  className={
                    `battle-unit${u.side === humanSide ? ' battle-ally' : ' battle-foe'}` +
                    `${hit ? ' battle-unit-hit' : ''}${attacking ? ' battle-unit-attacking' : ''}` +
                    `${dash ? ' battle-unit-dash' : ''}${leap ? ' battle-unit-leaping' : ''}` +
                    `${low ? ' low-hp' : ''}${sleeping ? ' battle-unit-sleeping' : ''}${waking ? ' battle-unit-waking' : ''}`
                  }
                  style={{ left: x - size / 2, top: y - size / 2, ['--dx']: dash?.x ?? 0, ['--dy']: dash?.y ?? 0, ['--leap-dx']: `${leap?.dx ?? 0}px`, ['--leap-dy']: `${leap?.dy ?? 0}px` } as React.CSSProperties}
                >
                  {u.alive && <span className="battle-disc" aria-hidden="true" />}
                  <UnitChip
                    unitId={u.unitId}
                    stars={u.stars}
                    sizePx={size}
                    hpPct={u.hp / u.maxHp}
                    shieldPct={u.shield / u.maxHp}
                    dead={!u.alive}
                  />
                  {sleeping && <span className="sleep-zzz">💤</span>}
                  {dying && <span className="death-poof" aria-hidden="true" />}
                </div>
              );
            })}
        {width > 0 &&
          shots.map((s) => {
            const a = toScreen(s.from);
            const b = toScreen(s.to);
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            const ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
            return (
              <div
                key={s.key}
                className="tracer"
                style={{ left: a.x, top: a.y, width: len, transform: `rotate(${ang}deg)`, ['--tc']: `var(--cost-${s.cost})` } as React.CSSProperties}
              />
            );
          })}
        {width > 0 &&
          floaties.map((f) => {
            const u = units.get(f.idx);
            if (!u) return null;
            const { x, y } = toScreen(u.cell);
            return (
              <span key={f.key} className={`floaty floaty-${f.kind}`} style={{ left: x, top: y - layout.hexH * 0.55 }}>
                {f.text}
              </span>
            );
          })}
          {ended && (
            <div className="battle-result">
              <span
                className={
                  result.winner === 'draw' ? '' : result.winner === humanSide ? 'battle-win' : 'battle-loss'
                }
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
