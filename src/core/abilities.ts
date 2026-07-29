// ── Habilidades de capstone (GDD §3.10.3, v0.19). ──────────────────────────
// A máquina, não as habilidades: aqui moram a fila de gatilhos e os seis
// efeitos. Quais traits têm qual habilidade é dado (`traits.json`).
//
// DETERMINISMO (regra nº 5 do projeto). Duas garantias, e as duas importam:
//
//  1. Gatilhos NÃO são resolvidos onde ocorrem. Eles entram numa fila e são
//     drenados no fim do tick, em ordem crescente do idx de quem disparou
//     (desempate pela ordem de enfileiramento). Sem isso, uma morte em cadeia
//     resolveria na ordem em que o laço de unidades topou com ela.
//  2. Um gatilho disparado DENTRO da resolução (uma explosão que mata alguém,
//     e essa morte tem `onDeath`) vai para a fila do tick SEGUINTE, nunca para
//     a que está sendo drenada. Isso corta recursão infinita por construção —
//     a cadeia só avança um elo por tick — e é o que permite um `onDeath` que
//     mata sem travar o motor.
//
// A varredura de alvos sempre percorre `units` (que está em ordem de idx) e
// filtra; nunca itera Map/Set.

import type { Grid } from './grid.js';
import type {
  AbilityEffect,
  AbilityTrigger,
  BattleEvent,
  Cell,
  CombatUnit,
  Side,
  TraitAbility,
} from './types.js';

/** Um gatilho pendente: o que aconteceu e com quem. */
export interface PendingTrigger {
  kind: AbilityTrigger;
  /** quem morreu (onDeath/onAllyDeath), matou (onKill), acordou (onWake) ou
   *  carrega a habilidade (onBattleStart) */
  srcIdx: number;
  /** ordem de chegada — desempate estável quando o mesmo idx enfileira duas vezes */
  seq: number;
}

/** O que os efeitos precisam do motor de batalha. */
export interface AbilityWorld {
  units: CombatUnit[]; // em ordem de idx
  grid: Grid;
  events: BattleEvent[];
  /** habilidades ativas de cada lado, na ordem do traits.json */
  abilitiesOf(side: Side): { traitId: string; ability: TraitAbility }[];
  /** true se a unidade carrega o trait */
  carries(unit: CombatUnit, traitId: string): boolean;
  vacate(cell: Cell): void;
  occupy(cell: Cell, idx: number): void;
  isFree(cell: Cell): boolean;
  /** enfileira um gatilho para o PRÓXIMO tick (ver garantia 2 no topo) */
  enqueueNext(kind: AbilityTrigger, srcIdx: number): void;
}

/** Portadores VIVOS do trait num lado, em ordem de idx. */
function carriers(world: AbilityWorld, side: Side, traitId: string): CombatUnit[] {
  return world.units.filter((u) => u.alive && u.side === side && world.carries(u, traitId));
}

/** Inimigos vivos a distância ≤ radius, em ordem de idx. */
function enemiesWithin(world: AbilityWorld, from: CombatUnit, radius: number): CombatUnit[] {
  return world.units.filter(
    (u) => u.alive && u.side !== from.side && world.grid.distance(u.cell, from.cell) <= radius,
  );
}

/**
 * Célula para uma unidade que ressuscita: a própria, se ainda estiver livre;
 * senão a célula livre mais próxima (desempate por row, depois col — varredura
 * de ordem fixa, nunca dependente de iteração de Map). null = tabuleiro cheio.
 */
function reviveCell(world: AbilityWorld, at: Cell): Cell | null {
  if (world.isFree(at)) return at;
  let best: Cell | null = null;
  let bestDist = Infinity;
  for (let row = 0; row < world.grid.rows; row++) {
    for (let col = 0; col < world.grid.cols; col++) {
      const cell = { col, row };
      if (!world.isFree(cell)) continue;
      const d = world.grid.distance(at, cell);
      if (d < bestDist) {
        bestDist = d;
        best = cell;
      }
    }
  }
  return best;
}

/** Dano de habilidade: atravessa escudo como um ataque e pode matar. */
function damageUnit(
  world: AbilityWorld,
  source: CombatUnit,
  target: CombatUnit,
  amount: number,
  tick: number,
): void {
  const dmg = Math.max(1, Math.round(amount));
  let remaining = dmg;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, remaining);
    target.shield -= absorbed;
    remaining -= absorbed;
  }
  target.hp -= remaining;
  // O HP vem em evento 'attack' de propósito: a UI deriva HP dos eventos e não
  // deveria precisar entender cada efeito de habilidade para manter a conta.
  world.events.push({
    t: tick,
    type: 'attack',
    idx: source.idx,
    target: target.idx,
    dmg,
    targetHp: Math.max(0, target.hp),
    targetShield: target.shield,
  });
  if (target.hp <= 0) {
    target.alive = false;
    target.hp = 0;
    world.vacate(target.cell);
    world.events.push({ t: tick, type: 'death', idx: target.idx, killer: source.idx });
    // cadeia: vai para o tick seguinte (garantia 2)
    world.enqueueNext('onDeath', target.idx);
    world.enqueueNext('onAllyDeath', target.idx);
    world.enqueueNext('onKill', source.idx);
  }
}

/**
 * Aplica uma habilidade. Devolve os idx afetados (para o evento 'ability') ou
 * null se ela não teve efeito nenhum — nesse caso nem evento sai, para a UI não
 * animar habilidade que não aconteceu.
 */
function applyEffects(
  world: AbilityWorld,
  actor: CombatUnit,
  traitId: string,
  effects: AbilityEffect[],
  tick: number,
): number[] | null {
  const afetados: number[] = [];
  const marca = (u: CombatUnit) => {
    if (!afetados.includes(u.idx)) afetados.push(u.idx);
  };

  for (const e of effects) {
    switch (e.type) {
      case 'stun': {
        for (const alvo of enemiesWithin(world, actor, e.radius ?? 1)) {
          const until = Math.max(alvo.stunUntilTick, tick + e.ticks);
          alvo.stunUntilTick = until;
          world.events.push({ t: tick, type: 'stun', idx: alvo.idx, until });
          marca(alvo);
        }
        break;
      }
      case 'aoeDamage': {
        // lista fixada ANTES de aplicar: quem morre no meio não sai do alvo dos
        // demais, e a ordem não depende de quem morreu primeiro
        for (const alvo of enemiesWithin(world, actor, e.radius ?? 1)) {
          if (!alvo.alive) continue;
          damageUnit(world, actor, alvo, e.damage, tick);
          marca(alvo);
        }
        break;
      }
      case 'healPct': {
        const alvos = e.scope === 'self' ? [actor] : carriers(world, actor.side, traitId);
        for (const alvo of alvos) {
          const heal = Math.min(Math.round(alvo.maxHp * e.pct), alvo.maxHp - alvo.hp);
          if (heal <= 0) continue;
          alvo.hp += heal;
          world.events.push({ t: tick, type: 'heal', idx: alvo.idx, amount: heal, hp: alvo.hp });
          marca(alvo);
        }
        break;
      }
      case 'hasteBurst': {
        const alvos = e.scope === 'self' ? [actor] : carriers(world, actor.side, traitId);
        for (const alvo of alvos) {
          alvo.hasteMult = e.mult;
          alvo.hasteUntilTick = Math.max(alvo.hasteUntilTick, tick + e.ticks);
          marca(alvo);
        }
        break;
      }
      case 'critNextAttack': {
        // GARANTE n cargas, não soma: com escopo de bando, os N portadores
        // disparam a mesma habilidade e somar daria N críticos a cada um. Mesma
        // razão do `max` em stun e hasteBurst — efeito idempotente por disparo.
        const n = e.hits ?? 1;
        const alvos = e.scope === 'self' ? [actor] : carriers(world, actor.side, traitId);
        for (const alvo of alvos) {
          alvo.critCharges = Math.max(alvo.critCharges, n);
          alvo.critMult = e.mult;
          marca(alvo);
        }
        break;
      }
      case 'reviveOnce': {
        if (actor.alive) break; // só faz sentido sobre quem acabou de morrer
        const cell = reviveCell(world, actor.cell);
        if (!cell) break; // tabuleiro cheio: a carga se perde, sem evento
        actor.alive = true;
        actor.hp = Math.max(1, Math.round(actor.maxHp * e.pct));
        actor.cell = cell;
        actor.targetIdx = null;
        world.occupy(cell, actor.idx);
        world.events.push({ t: tick, type: 'revive', idx: actor.idx, hp: actor.hp, cell: { ...cell } });
        marca(actor);
        break;
      }
      case 'wakeTrait': {
        for (const alvo of carriers(world, actor.side, traitId)) {
          // `tick` e não 0: o laço de batalha acorda quem tem sleepUntilTick > 0
          // e já vencido, então isto agenda o despertar para a próxima passada.
          if (alvo.sleepUntilTick <= tick) continue; // já acordado
          alvo.sleepUntilTick = Math.max(1, tick);
          marca(alvo);
        }
        break;
      }
      case 'markTarget': {
        for (const alvo of carriers(world, actor.side, traitId)) {
          alvo.markMult = e.damageMult ?? 1;
          marca(alvo);
        }
        break;
      }
    }
  }
  return afetados.length > 0 ? afetados : null;
}

/**
 * Expande um gatilho pendente nos pares (quem age, qual habilidade) que
 * respondem a ele, em ordem determinística.
 *
 * A distinção que importa: `onKill`/`onDeath`/`onWake` são da PRÓPRIA unidade
 * que disparou; `onAllyDeath` é do bando — todos os portadores vivos do trait
 * do morto, no mesmo lado, respondem.
 */
function respondersTo(
  world: AbilityWorld,
  pending: PendingTrigger,
): { actor: CombatUnit; traitId: string; ability: TraitAbility }[] {
  const src = world.units[pending.srcIdx];
  if (!src) return [];
  const out: { actor: CombatUnit; traitId: string; ability: TraitAbility }[] = [];

  for (const { traitId, ability } of world.abilitiesOf(src.side)) {
    if (ability.trigger !== pending.kind) continue;

    if (pending.kind === 'onAllyDeath') {
      // o morto tem de ser do trait; quem responde é o resto do bando vivo
      if (!world.carries(src, traitId)) continue;
      for (const c of carriers(world, src.side, traitId)) {
        if (c.idx !== src.idx) out.push({ actor: c, traitId, ability });
      }
      continue;
    }

    // demais gatilhos: a própria unidade, se ela carrega o trait
    if (!world.carries(src, traitId)) continue;
    // onDeath é o único que age sobre unidade morta (é o ponto dele)
    if (!src.alive && pending.kind !== 'onDeath') continue;
    out.push({ actor: src, traitId, ability });
  }
  return out;
}

/**
 * Drena a fila de um tick. `fired` guarda as habilidades `oncePerBattle` já
 * gastas por lado (chave `side|traitId`) e sobrevive entre ticks.
 *
 * Os gatilhos gerados aqui dentro NÃO entram nesta drenagem — `enqueueNext` os
 * manda para o tick seguinte.
 */
export function drainTriggers(
  world: AbilityWorld,
  queue: PendingTrigger[],
  fired: Set<string>,
  tick: number,
): void {
  const ordered = [...queue].sort((a, b) => a.srcIdx - b.srcIdx || a.seq - b.seq);
  for (const pending of ordered) {
    for (const { actor, traitId, ability } of respondersTo(world, pending)) {
      const key = `${actor.side}|${traitId}`;
      if (ability.oncePerBattle && fired.has(key)) continue;
      const afetados = applyEffects(world, actor, traitId, ability.effects, tick);
      if (!afetados) continue; // não pegou em ninguém: não gasta a carga nem emite evento
      if (ability.oncePerBattle) fired.add(key);
      world.events.push({ t: tick, type: 'ability', idx: actor.idx, traitId, alvos: afetados });
    }
  }
}
