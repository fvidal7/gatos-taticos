// ── Carregamento dos dados de jogo (data-driven). ──────────────────────────
// units.json, traits.json e config.json são a única fonte de números de
// balanceamento. O código nunca hardcoda um stat.

import { readFileSync } from 'node:fs';
import type { TraitDef, UnitDef } from './types.js';

export interface GameConfig {
  grid: { cols: number; rows: number; rowsPerSide: number };
  battle: {
    ticksPerSecond: number;
    maxTicks: number;
    frenzyStartTick: number;
    frenzyAttackSpeedMult: number;
    moveIntervalTicks: number;
  };
  stars: { statMultPerStar: number; max: number };
  economy: {
    baseIncome: number;
    interestPer: number;
    interestCap: number;
    startingElixir: number;
    sellRefundPenalty: number;
    rerollCost: number;
    shopSlots: number;
  };
  player: {
    startingHp: number;
    benchSlots: number;
    boardLimitBase: number;
    boardLimitUpRounds: number[];
    boardLimitMax: number;
  };
  playerDamage: { base: number; perSurvivor: number; drawDamage: number };
  shopOdds: { untilRound: number; odds: number[] }[];
  poolCopies: Record<string, number>;
}

function loadJson<T>(relPath: string): T {
  const url = new URL(`../../data/${relPath}`, import.meta.url);
  return JSON.parse(readFileSync(url, 'utf-8')) as T;
}

let cache: {
  units?: UnitDef[];
  traits?: TraitDef[];
  config?: GameConfig;
} = {};

export function loadUnits(): UnitDef[] {
  if (!cache.units) {
    const units = loadJson<UnitDef[]>('units.json');
    const traitIds = new Set(loadTraits().map((t) => t.id));
    for (const u of units) {
      for (const t of u.traits) {
        if (!traitIds.has(t)) {
          throw new Error(`units.json: unidade "${u.id}" referencia trait desconhecido "${t}"`);
        }
      }
    }
    cache.units = units;
  }
  return cache.units;
}

export function loadTraits(): TraitDef[] {
  if (!cache.traits) cache.traits = loadJson<TraitDef[]>('traits.json');
  return cache.traits;
}

export function loadConfig(): GameConfig {
  if (!cache.config) cache.config = loadJson<GameConfig>('config.json');
  return cache.config;
}

export function unitById(id: string): UnitDef {
  const u = loadUnits().find((x) => x.id === id);
  if (!u) throw new Error(`Unidade desconhecida: "${id}"`);
  return u;
}

export function traitById(id: string): TraitDef {
  const t = loadTraits().find((x) => x.id === id);
  if (!t) throw new Error(`Trait desconhecido: "${id}"`);
  return t;
}

/** Limpa o cache (útil em testes que mexem nos dados). */
export function resetDataCache(): void {
  cache = {};
}
