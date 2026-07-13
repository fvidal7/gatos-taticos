// ── Escala de atributos por estrela. ────────────────────────────────────────
// Fonte única da fórmula de star-up (GDD 3.2): HP e ATK × statMultPerStar por
// estrela acima de 1★. Usada pela batalha (montagem) e pela UI (painel de
// detalhes) — a UI não recalcula regra (regra 1 do projeto).

import { loadConfig } from './data.js';
import type { UnitDef } from './types.js';

/** Multiplicador de atributos para uma unidade de `stars` estrelas. */
export function starMultiplier(stars: number): number {
  return Math.pow(loadConfig().stars.statMultPerStar, stars - 1);
}

export interface ScaledStats {
  hp: number;
  atk: number;
  attackSpeed: number; // não escala com estrela
  alcance: number;
}

/** Atributos-base da unidade escalados pelas estrelas (sem efeitos de trait). */
export function scaledStats(def: UnitDef, stars: number): ScaledStats {
  const m = starMultiplier(stars);
  return {
    hp: Math.round(def.hp * m),
    atk: Math.round(def.atk * m),
    attackSpeed: def.attackSpeed,
    alcance: def.alcance,
  };
}
