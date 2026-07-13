// ── Injeção dos dados de jogo em ambiente Node. ─────────────────────────────
// Único lugar fora da UI que lê os JSONs do disco. Todo entrypoint de CLI
// chama initFromDisk() antes de usar o core.

import { readFileSync } from 'node:fs';
import { initGameData, type GameConfig } from '../core/data.js';
import type { TraitDef, UnitDef } from '../core/types.js';

function readJson<T>(relPath: string): T {
  const url = new URL(`../../data/${relPath}`, import.meta.url);
  return JSON.parse(readFileSync(url, 'utf-8')) as T;
}

export function initFromDisk(): void {
  initGameData({
    units: readJson<UnitDef[]>('units.json'),
    traits: readJson<TraitDef[]>('traits.json'),
    config: readJson<GameConfig>('config.json'),
  });
}
