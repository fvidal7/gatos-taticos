// ── Injeção dos dados de jogo no browser. ───────────────────────────────────
// Os JSONs entram no bundle via import estático do Vite. Este módulo precisa
// ser importado ANTES de qualquer uso do core (main.tsx o importa primeiro).

import unitsJson from '../../data/units.json';
import traitsJson from '../../data/traits.json';
import configJson from '../../data/config.json';
import { initGameData, type GameConfig } from '../core/data.js';
import type { TraitDef, UnitDef } from '../core/types.js';

initGameData({
  units: unitsJson as UnitDef[],
  traits: traitsJson as unknown as TraitDef[],
  config: configJson as GameConfig,
});
