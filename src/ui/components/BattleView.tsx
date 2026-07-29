// ── Playback da batalha (GDD §5): a UI só anima BattleEvent[]. ──────────────
// O resultado já foi resolvido pelo core; aqui reconstruímos o estado visual
// tick a tick (reprocessando os eventos até o tick atual — barato e puro) e
// avançamos com requestAnimationFrame a 10 ticks/s (1× ou 2×).
// Tabuleiro completo 5×8 em coordenadas GLOBAIS; o lado do jogador é
// espelhado apenas em PIXELS para ficar embaixo.

import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { loadConfig, unitById } from '../../core/data.js';
import { hexLayout, radiusForWidth, HEX_CLIP } from '../hex.js';
import type { BattleResult, Cell, Side } from '../../core/types.js';
import { sfx } from '../sfx.js';
import { abilityName, traitColor } from '../traitColor.js';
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
  stunUntilTick: number; // habilidade: atordoada até este tick (0 = livre)
  revivedAt: number | null; // tick em que ressuscitou (Bênção de Bastet)
  critHitAt: number | null; // último tick em que levou um golpe crítico
}

interface Floaty {
  key: string;
  idx: number; // unidade onde o número aparece
  t: number;
  text: string;
  kind: 'dmg' | 'heal' | 'crit';
}

// Disparo de habilidade de trait (evento 'ability'): anel na conjuradora, na
// cor do trait. `label` marca o disparo que ganha o nome da habilidade — um por
// trait/lado/tick, senão os 3 portadores de um bando escreveriam o mesmo nome
// três vezes em cima do outro.
interface Cast {
  key: string;
  traitId: string;
  t: number;
  cell: Cell; // célula da conjuradora NO MOMENTO do disparo (ela pode andar depois)
  label: boolean;
}

// Raio (tracer) de um ataque à distância: da célula do atacante à do alvo.
interface Shot {
  key: string;
  from: Cell;
  to: Cell;
  t: number;
  side: Side; // lado do atacante → cor do tracer por time (aliado/inimigo)
}

// Janela (em ticks) em que uma unidade fica "reagindo" a um ataque dado/recebido.
const REACT_TICKS = 2;
// Janela em que o tracer de um ataque à distância fica visível.
const SHOT_TICKS = 3;
// Janela do anel/nome de uma habilidade disparada.
const CAST_TICKS = 10;
// Janela do brilho em quem a habilidade pegou.
const TOUCH_TICKS = 4;

function replayTo(
  result: BattleResult,
  tick: number,
): {
  units: Map<number, UnitVis>;
  floaties: Floaty[];
  shots: Shot[];
  casts: Cast[];
  touched: Map<number, { t: number; traitId: string }>;
} {
  const units = new Map<number, UnitVis>();
  const floaties: Floaty[] = [];
  const shots: Shot[] = [];
  const casts: Cast[] = [];
  // idx → disparo mais recente que o afetou (para o brilho na cor do trait)
  const touched = new Map<number, { t: number; traitId: string }>();
  const labeled = new Set<string>();
  const FLOATY_TICKS = 8;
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
        hitAt: null,
        attackingAt: null,
        attackTargetIdx: null,
        sleepUntilTick: e.sleepUntilTick,
        wokeAt: null,
        fromCell: e.fromCell ?? null,
        stunUntilTick: 0,
        revivedAt: null,
        critHitAt: null,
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
      if (e.crit) u.critHitAt = e.t;
      const attacker = units.get(e.idx)!;
      attacker.attackingAt = e.t;
      attacker.attackTargetIdx = e.target;
      if (tick - e.t < FLOATY_TICKS) {
        floaties.push({
          key: `a${ei}`,
          idx: e.target,
          t: e.t,
          text: `-${e.dmg}`,
          kind: e.crit ? 'crit' : 'dmg',
        });
      }
      // atacante à distância desenha um tracer até o alvo, na cor do seu time
      if (tick - e.t < SHOT_TICKS && unitById(attacker.unitId).alcance > 1) {
        shots.push({ key: `s${ei}`, from: attacker.cell, to: u.cell, t: e.t, side: attacker.side });
      }
    } else if (e.type === 'heal') {
      units.get(e.idx)!.hp = e.hp;
      if (tick - e.t < FLOATY_TICKS) {
        floaties.push({ key: `h${ei}`, idx: e.idx, t: e.t, text: `+${e.amount}`, kind: 'heal' });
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
        casts.push({
          key: `c${ei}`,
          traitId: e.traitId,
          t: e.t,
          cell: { ...caster.cell },
          label,
        });
      }
    }
  }
  return { units, floaties, shots, casts, touched };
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

  const { units, floaties, shots, casts, touched } = useMemo(() => replayTo(result, tick), [result, tick]);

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
              const sleeping = u.sleepUntilTick > tick;
              const waking = u.wokeAt !== null && tick - u.wokeAt < 4;
              const dying = !u.alive && u.deadAt !== null && tick - u.deadAt < 6;
              // sono protege e tem visual próprio; stun só aparece em quem está acordado
              const stunned = !sleeping && u.alive && u.stunUntilTick > tick;
              const reviving = u.revivedAt !== null && tick - u.revivedAt < 7;
              const critHit = u.critHitAt !== null && tick - u.critHitAt < 3;
              const touch = touched.get(u.idx);
              const touchedNow = touch !== undefined && tick - touch.t < TOUCH_TICKS && tick >= touch.t;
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
                    `${sleeping ? ' battle-unit-sleeping' : ''}${waking ? ' battle-unit-waking' : ''}` +
                    `${stunned ? ' battle-unit-stunned' : ''}${touchedNow ? ' battle-unit-touched' : ''}` +
                    `${critHit ? ' battle-unit-crit' : ''}${reviving ? ' battle-unit-reviving' : ''}`
                  }
                  style={{ left: x - size / 2, top: y - size / 2, ['--dx']: dash?.x ?? 0, ['--dy']: dash?.y ?? 0, ['--leap-dx']: `${leap?.dx ?? 0}px`, ['--leap-dy']: `${leap?.dy ?? 0}px`, ['--ac']: touch ? traitColor(touch.traitId) : undefined } as React.CSSProperties}
                >
                  <UnitChip
                    unitId={u.unitId}
                    stars={u.stars}
                    sizePx={size}
                    hpPct={u.hp / u.maxHp}
                    shieldPct={u.shield / u.maxHp}
                    dead={!u.alive}
                  />
                  {sleeping && <span className="sleep-zzz">💤</span>}
                  {stunned && <span className="stun-swirl" aria-hidden="true">💫</span>}
                  {reviving && <span className="revive-halo" aria-hidden="true" />}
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
                style={{ left: a.x, top: a.y, width: len, transform: `rotate(${ang}deg)`, ['--tc']: s.side === humanSide ? 'var(--ok)' : 'var(--danger)' } as React.CSSProperties}
              />
            );
          })}
        {/* habilidades de trait (GDD §3.10.4): anel na conjuradora + o nome, na
            cor do trait. A UI só lê o evento 'ability' — quem fez o quê é do core. */}
        {width > 0 &&
          casts.map((c) => {
            const { x, y } = toScreen(c.cell);
            const cor = traitColor(c.traitId);
            const ring = layout.hexW * 1.5;
            const nome = abilityName(c.traitId);
            // O rótulo é centrado em x e sobe 14px na animação; sem limite ele
            // sai do tabuleiro por cima (Arranhador salta para a linha 0) e
            // pelos lados nas colunas das pontas. ~3,4px por caractere a 11px
            // bold + o padding — estimativa serve, é rótulo flutuante.
            const meia = Math.min(nome.length * 3.4 + 10, layout.width / 2);
            const lx = Math.min(Math.max(x, meia), layout.width - meia);
            const ly = Math.max(y - layout.hexH * 0.85, 14);
            return (
              <Fragment key={c.key}>
                <span
                  className="ability-ring"
                  aria-hidden="true"
                  style={{ left: x, top: y, width: ring, height: ring, ['--tc']: cor } as React.CSSProperties}
                />
                {c.label && (
                  <span className="ability-name" style={{ left: lx, top: ly, ['--tc']: cor } as React.CSSProperties}>
                    {nome}
                  </span>
                )}
              </Fragment>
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
