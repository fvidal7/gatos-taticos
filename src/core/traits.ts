// ── Resolução de traits. ───────────────────────────────────────────────────
// Regra do GDD 3.4: thresholds contam UNIDADES DISTINTAS (unitId) do trait em
// campo; o maior threshold atingido é o ativo (não cumulativo); os efeitos se
// aplicam apenas às unidades portadoras do trait.

import { loadTraits, unitById } from './data.js';
import type { ActiveTrait, TraitAbility, TraitEffect, UnitPlacement } from './types.js';

export interface ResolvedEffects {
  hpMult: number;
  attackSpeedMult: number;
  damageTakenMult: number;
  damageDealtMult: number;
  shieldPct: number;
  lifesteal: number;
  backlineSpawn: boolean;
  /** elixir extra na virada de rodada (efeito de partida — GDD v0.4) */
  incomePerRound: number;
  /** rerolls grátis por rodada (efeito de partida — GDD §3.10.4 v0.19) */
  freeRerollsPerRound: number;
  /** ticks que a unidade dorme no início da batalha (Dorminhoco — GDD v0.5) */
  sleepTicks: number;
  /** multiplicador de ATK/vel. ao acordar */
  wakeMult: number;
}

const NEUTRAL: ResolvedEffects = {
  hpMult: 1,
  attackSpeedMult: 1,
  damageTakenMult: 1,
  damageDealtMult: 1,
  shieldPct: 0,
  lifesteal: 0,
  backlineSpawn: false,
  incomePerRound: 0,
  freeRerollsPerRound: 0,
  sleepTicks: 0,
  wakeMult: 1,
};

export interface TraitContext {
  active: ActiveTrait[];
  /** Efeitos já resolvidos por unitId (aplicados só aos portadores). */
  effectsFor(unitId: string): ResolvedEffects;
  /**
   * Habilidades do threshold ATIVO de cada trait (GDD §3.10.3), na ordem do
   * traits.json — ordem fixa é o que torna a resolução determinística quando
   * dois traits respondem ao mesmo gatilho.
   */
  abilities: { traitId: string; ability: TraitAbility }[];
}

export function resolveTraits(board: UnitPlacement[]): TraitContext {
  // 1. Conta unidades distintas por trait
  const distinct = new Map<string, Set<string>>();
  for (const p of board) {
    const def = unitById(p.unitId);
    for (const traitId of def.traits) {
      if (!distinct.has(traitId)) distinct.set(traitId, new Set());
      distinct.get(traitId)!.add(p.unitId);
    }
  }

  // 2. Resolve threshold ativo por trait (ordem fixa: ordem do traits.json)
  const active: ActiveTrait[] = [];
  const effectsByTrait = new Map<string, TraitEffect[]>();
  const abilities: { traitId: string; ability: TraitAbility }[] = [];
  for (const trait of loadTraits()) {
    const count = distinct.get(trait.id)?.size ?? 0;
    if (count === 0) continue;
    let activeThreshold: number | null = null;
    let effects: TraitEffect[] = [];
    let ability: TraitAbility | undefined;
    for (const th of trait.thresholds) {
      if (count >= th.count) {
        activeThreshold = th.count;
        effects = th.effects; // maior threshold atingido substitui o anterior
        ability = th.ability; // idem: a habilidade do threshold menor não sobrevive
      }
    }
    active.push({ traitId: trait.id, nome: trait.nome, count, activeThreshold });
    if (activeThreshold !== null) effectsByTrait.set(trait.id, effects);
    if (activeThreshold !== null && ability) abilities.push({ traitId: trait.id, ability });
  }

  // 3. Combina efeitos por unidade portadora
  const effectsFor = (unitId: string): ResolvedEffects => {
    const out: ResolvedEffects = { ...NEUTRAL };
    for (const traitId of unitById(unitId).traits) {
      const effects = effectsByTrait.get(traitId);
      if (!effects) continue;
      for (const e of effects) {
        switch (e.type) {
          case 'hpMult': out.hpMult *= e.value!; break;
          case 'attackSpeedMult': out.attackSpeedMult *= e.value!; break;
          case 'damageTakenMult': out.damageTakenMult *= e.value!; break;
          case 'damageDealtMult': out.damageDealtMult *= e.value!; break;
          case 'shieldPct': out.shieldPct += e.value!; break;
          case 'lifesteal': out.lifesteal += e.value!; break;
          case 'backlineSpawn': out.backlineSpawn = true; break;
          case 'incomePerRound': out.incomePerRound += e.value!; break;
          case 'freeRerollsPerRound': out.freeRerollsPerRound += e.value!; break;
          case 'sleepTicks': out.sleepTicks = Math.max(out.sleepTicks, e.value!); break;
          case 'wakeMult': out.wakeMult = Math.max(out.wakeMult, e.value!); break;
        }
      }
    }
    return out;
  };

  return { active, effectsFor, abilities };
}
