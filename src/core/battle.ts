// ── Motor de batalha (GDD v0.2, seções 3.5 e 5). ───────────────────────────
// Simulação headless, determinística, em ticks fixos de 100ms.
// Entrada: BattleSetup { boardA, boardB } em coordenadas locais.
// Saída: BattleResult com lista completa de eventos — a UI só anima eventos,
// nunca calcula regra.
//
// Garantias de determinismo:
//  - unidades processadas em ordem de idx (A primeiro, na ordem do setup);
//  - alvo: menor distância, desempate por menor idx;
//  - movimento: vizinhos avaliados em ordem fixa do grid;
//  - contorno (impasse): BFS FIFO na ordem fixa de grid.neighbors;
//  - nenhuma chamada a Math.random().

import { createGrid, type Grid } from './grid.js';
import { loadConfig, unitById } from './data.js';
import { resolveTraits } from './traits.js';
import { starMultiplier } from './stats.js';
import { drainTriggers, type AbilityWorld, type PendingTrigger } from './abilities.js';
import type {
  AbilityTrigger,
  BattleEvent,
  BattleResult,
  BattleSetup,
  Cell,
  CombatUnit,
  Side,
  UnitPlacement,
} from './types.js';

// Converte coordenadas locais do jogador (row 0 = frente) para globais.
// Lado A ocupa as linhas 0..rowsPerSide-1 (frente = rowsPerSide-1).
// Lado B ocupa as linhas rowsPerSide..rows-1 (frente = rowsPerSide), colunas espelhadas.
function toGlobal(side: Side, local: Cell, cols: number, rowsPerSide: number): Cell {
  if (side === 'A') {
    return { col: local.col, row: rowsPerSide - 1 - local.row };
  }
  return { col: cols - 1 - local.col, row: rowsPerSide + local.row };
}

function validateBoard(side: Side, board: UnitPlacement[], rowsPerSide: number, cols: number, maxStars: number): void {
  const seen = new Set<string>();
  for (const p of board) {
    unitById(p.unitId); // lança se não existir
    if (p.stars < 1 || p.stars > maxStars) {
      throw new Error(`Lado ${side}: estrelas inválidas (${p.stars}) para ${p.unitId}`);
    }
    if (p.cell.col < 0 || p.cell.col >= cols || p.cell.row < 0 || p.cell.row >= rowsPerSide) {
      throw new Error(`Lado ${side}: célula local fora do tabuleiro (${p.cell.col},${p.cell.row})`);
    }
    const k = `${p.cell.col},${p.cell.row}`;
    if (seen.has(k)) throw new Error(`Lado ${side}: duas unidades na mesma célula (${k})`);
    seen.add(k);
  }
}

interface Occupancy {
  map: Map<string, number>; // cellKey -> idx
  grid: Grid;
}

function occupy(occ: Occupancy, cell: Cell, idx: number): void {
  occ.map.set(occ.grid.key(cell), idx);
}
function vacate(occ: Occupancy, cell: Cell): void {
  occ.map.delete(occ.grid.key(cell));
}
function isFree(occ: Occupancy, cell: Cell): boolean {
  return !occ.map.has(occ.grid.key(cell));
}

// Teleporte de Assassinos (GDD 3.4): spawnam na retaguarda inimiga.
// Varre as linhas inimigas da mais funda para a mais rasa; em cada linha,
// escolhe a célula livre que minimiza |col - colAtual| (desempate: menor col).
// Contorno por BFS (GDD 3.5): quando o passo guloso empaca num mínimo local —
// a única célula que aproximaria está ocupada e nenhum outro vizinho melhora — a
// unidade rota pelo MENOR caminho de células LIVRES até a célula livre mais
// próxima dentro de `range` do alvo e devolve o PRÓXIMO passo dessa rota (null se
// não há rota alcançável). Determinístico: BFS FIFO na ordem fixa de
// grid.neighbors; o Map `prev` é só consultado por chave, nunca iterado.
function pathStep(occ: Occupancy, grid: Grid, from: Cell, goalCell: Cell, range: number): Cell | null {
  const startKey = grid.key(from);
  const prev = new Map<string, Cell | null>();
  prev.set(startKey, null);
  const queue: Cell[] = [from];
  let head = 0;
  let goal: Cell | null = null;
  while (head < queue.length) {
    const cur = queue[head++];
    if (grid.key(cur) !== startKey && grid.distance(cur, goalCell) <= range) {
      goal = cur;
      break;
    }
    for (const n of grid.neighbors(cur)) {
      const k = grid.key(n);
      if (prev.has(k) || !isFree(occ, n)) continue;
      prev.set(k, cur);
      queue.push(n);
    }
  }
  if (!goal) return null;
  // Reconstrói do goal até a origem; devolve o primeiro passo depois da origem.
  let step = goal;
  for (;;) {
    const p = prev.get(grid.key(step));
    if (!p) return null; // só alcançável em caso degenerado (goal já é a origem)
    if (grid.key(p) === startKey) return step;
    step = p;
  }
}

function backlineCell(unit: CombatUnit, occ: Occupancy, rowsPerSide: number): Cell | null {
  const rows =
    unit.side === 'A'
      ? Array.from({ length: rowsPerSide }, (_, i) => occ.grid.rows - 1 - i) // 7,6,5,4
      : Array.from({ length: rowsPerSide }, (_, i) => i); // 0,1,2,3
  for (const row of rows) {
    let best: Cell | null = null;
    let bestScore = Infinity;
    for (let col = 0; col < occ.grid.cols; col++) {
      const cell = { col, row };
      if (!isFree(occ, cell)) continue;
      const score = Math.abs(col - unit.cell.col);
      if (score < bestScore) {
        bestScore = score;
        best = cell;
      }
    }
    if (best) return best;
  }
  return null;
}

export function simulateBattle(setup: BattleSetup): BattleResult {
  const cfg = loadConfig();
  const { cols, rows, rowsPerSide } = cfg.grid;
  const grid = createGrid(cols, rows);
  const occ: Occupancy = { map: new Map(), grid };
  const events: BattleEvent[] = [];

  validateBoard('A', setup.boardA, rowsPerSide, cols, cfg.stars.max);
  validateBoard('B', setup.boardB, rowsPerSide, cols, cfg.stars.max);

  const traitsA = resolveTraits(setup.boardA);
  const traitsB = resolveTraits(setup.boardB);

  // ── Montagem das unidades de combate ──
  const units: CombatUnit[] = [];
  const build = (side: Side, board: UnitPlacement[]): void => {
    const ctx = side === 'A' ? traitsA : traitsB;
    for (const p of board) {
      const def = unitById(p.unitId);
      const fx = ctx.effectsFor(p.unitId);
      const starMult = starMultiplier(p.stars);
      const maxHp = Math.round(def.hp * starMult * fx.hpMult);
      const unit: CombatUnit = {
        idx: units.length,
        side,
        unitId: def.id,
        nome: def.nome,
        stars: p.stars,
        maxHp,
        hp: maxHp,
        shield: Math.round(maxHp * fx.shieldPct),
        atk: Math.round(def.atk * starMult),
        attackSpeed: def.attackSpeed * fx.attackSpeedMult,
        range: def.alcance,
        damageTakenMult: fx.damageTakenMult,
        damageDealtMult: fx.damageDealtMult,
        lifesteal: fx.lifesteal,
        backlineSpawn: fx.backlineSpawn,
        sleepUntilTick: fx.sleepTicks, // 0 = não dorme
        wakeMult: fx.wakeMult,
        cell: toGlobal(side, p.cell, cols, rowsPerSide),
        alive: true,
        targetIdx: null,
        nextAttackTick: 0,
        nextMoveTick: 0,
        stunUntilTick: 0,
        hasteMult: 1,
        hasteUntilTick: 0,
        critCharges: 0,
        critMult: 1,
        markMult: 0,
        markedIdx: null,
      };
      units.push(unit);
      occupy(occ, unit.cell, unit.idx);
    }
  };
  build('A', setup.boardA);
  build('B', setup.boardB);

  // ── Teleporte dos Assassinos (início da batalha, ordem de idx) ──
  // Guarda a célula de ORIGEM (onde o jogador posicionou) para a UI animar o
  // salto; o combate segue usando só o destino (u.cell) após o teleporte.
  const leapFrom = new Map<number, Cell>();
  for (const u of units) {
    if (!u.backlineSpawn) continue;
    const dest = backlineCell(u, occ, rowsPerSide);
    if (dest) {
      leapFrom.set(u.idx, { ...u.cell });
      vacate(occ, u.cell);
      u.cell = dest;
      occupy(occ, u.cell, u.idx);
    }
  }

  for (const u of units) {
    const from = leapFrom.get(u.idx);
    events.push({
      t: 0, type: 'spawn', idx: u.idx, side: u.side, unitId: u.unitId,
      stars: u.stars, cell: { ...u.cell }, hp: u.hp, shield: u.shield,
      sleepUntilTick: u.sleepUntilTick,
      ...(from ? { fromCell: from } : {}),
    });
  }

  const livingOf = (side: Side): CombatUnit[] =>
    units.filter((u) => u.alive && u.side === side);

  /** hasteBurst ativo neste tick (GDD §3.10.3): acelera ataque E movimento. */
  const hasteOf = (u: CombatUnit, tick: number): number =>
    tick < u.hasteUntilTick ? u.hasteMult : 1;

  const attackCooldownTicks = (u: CombatUnit, tick: number): number => {
    const frenzy = tick >= cfg.battle.frenzyStartTick ? cfg.battle.frenzyAttackSpeedMult : 1;
    return Math.max(
      1,
      Math.round(cfg.battle.ticksPerSecond / (u.attackSpeed * frenzy * hasteOf(u, tick))),
    );
  };

  const moveIntervalTicks = (u: CombatUnit, tick: number): number =>
    Math.max(1, Math.round(cfg.battle.moveIntervalTicks / hasteOf(u, tick)));

  const acquireTarget = (u: CombatUnit): CombatUnit | null => {
    // markTarget (GDD §3.10.3): a marcação IGNORA distância e alvo atual — é o
    // ponto dela, mudar a seleção de alvo do trait inteiro.
    if (u.markMult > 0) {
      let marked: CombatUnit | null = null;
      let bestAtk = -Infinity;
      for (const e of units) {
        if (!e.alive || e.side === u.side) continue;
        if (e.atk > bestAtk) {
          // `>` estrito com units em ordem de idx = desempate pelo menor idx
          bestAtk = e.atk;
          marked = e;
        }
      }
      if (marked) {
        u.markedIdx = marked.idx;
        u.targetIdx = marked.idx;
        return marked;
      }
      u.markedIdx = null;
    }

    const current = u.targetIdx !== null ? units[u.targetIdx] : null;
    if (current && current.alive) return current;
    let best: CombatUnit | null = null;
    let bestDist = Infinity;
    for (const e of units) {
      if (!e.alive || e.side === u.side) continue;
      const d = grid.distance(u.cell, e.cell);
      if (d < bestDist || (d === bestDist && best !== null && e.idx < best.idx)) {
        bestDist = d;
        best = e;
      }
    }
    u.targetIdx = best ? best.idx : null;
    return best;
  };

  // ── Máquina de habilidades (GDD §3.10.3) ──
  // `pending` é a fila do tick corrente (drenada no fim dele); `nextPending`
  // recebe o que for disparado DENTRO da drenagem e vira a fila do tick
  // seguinte — é o que impede recursão infinita numa cadeia de mortes.
  let pending: PendingTrigger[] = [];
  let nextPending: PendingTrigger[] = [];
  let seq = 0;
  const firedOnce = new Set<string>(); // habilidades oncePerBattle já gastas
  const enqueue = (kind: AbilityTrigger, srcIdx: number): void => {
    pending.push({ kind, srcIdx, seq: seq++ });
  };

  const world: AbilityWorld = {
    units,
    grid,
    events,
    abilitiesOf: (side) => (side === 'A' ? traitsA.abilities : traitsB.abilities),
    carries: (unit, traitId) => unitById(unit.unitId).traits.includes(traitId),
    vacate: (cell) => vacate(occ, cell),
    occupy: (cell, idx) => occupy(occ, cell, idx),
    isFree: (cell) => isFree(occ, cell),
    enqueueNext: (kind, srcIdx) => {
      nextPending.push({ kind, srcIdx, seq: seq++ });
    },
  };

  /**
   * Drena a fila do tick e promove o que foi disparado dentro dela.
   *
   * Consequência assumida: a checagem de fim de batalha acontece no INÍCIO do
   * tick, então um gatilho gerado por uma habilidade que varre o lado inimigo
   * nunca chega a ser resolvido — a batalha acaba antes. Na prática: quem morre
   * de ataque normal ainda ressuscita (a morte foi enfileirada no corpo do tick
   * e drena no fim dele), mas a última unidade de um lado, morta por uma
   * explosão durante a drenagem, não. É o preço de a batalha terminar quando um
   * lado é varrido, e vale registrar porque diferencia dois casos que o jogador
   * leria como iguais.
   */
  const resolveTick = (tick: number): void => {
    if (pending.length > 0) drainTriggers(world, pending, firedOnce, tick);
    pending = nextPending;
    nextPending = [];
  };

  // onBattleStart: uma vez por portadora (mesmo que ela carregue dois traits
  // com habilidade — respondersTo devolve as duas), resolvido ANTES do tick 0
  // para que marcação e abertura valham já no primeiro ataque.
  for (const u of units) {
    const abilities = world.abilitiesOf(u.side);
    if (abilities.some((a) => a.ability.trigger === 'onBattleStart' && world.carries(u, a.traitId))) {
      enqueue('onBattleStart', u.idx);
    }
  }
  resolveTick(0);

  // ── Loop principal ──
  let tick = 0;
  let winner: Side | 'draw' | null = null;

  for (tick = 0; tick <= cfg.battle.maxTicks; tick++) {
    if (livingOf('A').length === 0 || livingOf('B').length === 0) break;

    for (const u of units) {
      if (!u.alive) continue;

      // ── Dorminhoco (GDD v0.5): dorme até sleepUntilTick, depois acorda amplificado ──
      if (u.sleepUntilTick > 0) {
        if (tick >= u.sleepUntilTick) {
          u.atk = Math.round(u.atk * u.wakeMult);
          u.attackSpeed *= u.wakeMult;
          u.sleepUntilTick = 0;
          events.push({ t: tick, type: 'wake', idx: u.idx });
          enqueue('onWake', u.idx);
        } else {
          continue; // ainda dormindo: não age (mas ocupa a célula e pode ser atacado)
        }
      }

      // Atordoada (GDD §3.10.3): não age, mas ocupa célula e leva dano cheio —
      // é a diferença entre stun e o sono do Dorminhoco, que protege.
      if (tick < u.stunUntilTick) continue;

      const target = acquireTarget(u);
      if (!target) continue; // sem inimigos vivos — o loop externo encerra

      const dist = grid.distance(u.cell, target.cell);

      if (dist <= u.range) {
        // ── Ataque ──
        if (tick >= u.nextAttackTick) {
          // alvo dormindo recebe dano reduzido (Dorminhoco — GDD v0.5)
          const sleepFactor = target.sleepUntilTick > tick ? cfg.battle.sleepDamageTakenMult : 1;
          // bônus de dano contra o alvo MARCADO (markTarget, GDD §3.10.3)
          const markFactor = u.markedIdx !== null && target.idx === u.markedIdx ? u.markMult : 1;
          // carga de crítico (critNextAttack): consumida no golpe, não no tempo
          const crit = u.critCharges > 0;
          if (crit) u.critCharges--;
          const critFactor = crit ? u.critMult : 1;
          const raw =
            u.atk * u.damageDealtMult * target.damageTakenMult * sleepFactor * markFactor * critFactor;
          const dmg = Math.max(1, Math.round(raw));
          let remaining = dmg;
          if (target.shield > 0) {
            const absorbed = Math.min(target.shield, remaining);
            target.shield -= absorbed;
            remaining -= absorbed;
          }
          target.hp -= remaining;
          events.push({
            t: tick, type: 'attack', idx: u.idx, target: target.idx,
            dmg, targetHp: Math.max(0, target.hp), targetShield: target.shield,
            ...(crit ? { crit: true as const } : {}),
          });

          if (u.lifesteal > 0) {
            const heal = Math.min(Math.round(dmg * u.lifesteal), u.maxHp - u.hp);
            if (heal > 0) {
              u.hp += heal;
              events.push({ t: tick, type: 'heal', idx: u.idx, amount: heal, hp: u.hp });
            }
          }

          if (target.hp <= 0) {
            target.alive = false;
            target.hp = 0;
            vacate(occ, target.cell);
            events.push({ t: tick, type: 'death', idx: target.idx, killer: u.idx });
            enqueue('onDeath', target.idx);
            enqueue('onAllyDeath', target.idx);
            enqueue('onKill', u.idx);
          }

          u.nextAttackTick = tick + attackCooldownTicks(u, tick);
        }
      } else if (tick >= u.nextMoveTick) {
        // ── Movimento: vizinho livre que MELHORA a distância ao alvo ──
        // (empate na distância não move — evita oscilação)
        let best: Cell | null = null;
        let bestDist = dist;
        for (const n of grid.neighbors(u.cell)) {
          if (!isFree(occ, n)) continue;
          const nd = grid.distance(n, target.cell);
          if (nd < bestDist) {
            bestDist = nd;
            best = n;
          }
        }
        // Preso num mínimo local (o caminho direto está bloqueado por outra
        // unidade): contorna pelo menor caminho até o alcance em vez de congelar.
        if (!best) best = pathStep(occ, grid, u.cell, target.cell, u.range);
        if (best) {
          const from = { ...u.cell };
          vacate(occ, u.cell);
          u.cell = best;
          occupy(occ, u.cell, u.idx);
          events.push({ t: tick, type: 'move', idx: u.idx, from, to: { ...best } });
        }
        u.nextMoveTick = tick + moveIntervalTicks(u, tick);
      }
    }

    // Fim do tick: só agora os gatilhos acumulados são resolvidos, em ordem de
    // idx — a garantia nº 1 da regra de determinismo (ver abilities.ts).
    resolveTick(tick);
  }

  const aliveA = livingOf('A');
  const aliveB = livingOf('B');
  if (aliveA.length > 0 && aliveB.length === 0) winner = 'A';
  else if (aliveB.length > 0 && aliveA.length === 0) winner = 'B';
  else winner = 'draw'; // timeout com vivos dos dois lados (pós-Frenesi)

  const toSurvivors = (list: CombatUnit[]) =>
    list.map((u) => ({ unitId: u.unitId, nome: u.nome, stars: u.stars, hp: u.hp }));

  return {
    winner,
    ticks: Math.min(tick, cfg.battle.maxTicks),
    seconds: Math.min(tick, cfg.battle.maxTicks) / cfg.battle.ticksPerSecond,
    survivors: { A: toSurvivors(aliveA), B: toSurvivors(aliveB) },
    activeTraits: { A: traitsA.active, B: traitsB.active },
    events,
  };
}

/** Dano-base do perdedor/empate na rodada (GDD §3.6): schedule por rodada,
 *  o 1º `untilRound` que cobre a rodada vale. */
export function baseDamageForRound(round: number): number {
  const sched = loadConfig().playerDamage.baseByRound;
  return (sched.find((s) => round <= s.untilRound) ?? sched[sched.length - 1]).base;
}

// Dano ao jogador (GDD §3.6): base(rodada) + 1 por sobrevivente inimigo; o
// base escala na cauda (v0.14) para fechar partidas longas. Empate: ambos
// levam base(rodada) + drawDamage.
export function playerDamage(result: BattleResult, round: number): { A: number; B: number } {
  const cfg = loadConfig();
  const base = baseDamageForRound(round);
  if (result.winner === 'draw') {
    const d = base + cfg.playerDamage.drawDamage;
    return { A: d, B: d };
  }
  const losers: Side = result.winner === 'A' ? 'B' : 'A';
  const dmg = base + cfg.playerDamage.perSurvivor * result.survivors[result.winner].length;
  return losers === 'A' ? { A: dmg, B: 0 } : { A: 0, B: dmg };
}
