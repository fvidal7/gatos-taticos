// ── Dados de jogo (data-driven) por INJEÇÃO. ────────────────────────────────
// units.json, traits.json e config.json são a única fonte de números de
// balanceamento; o código nunca hardcoda um stat.
//
// O core é TS puro e roda em Node E no browser, então ele não lê arquivos:
// quem inicia o processo injeta os dados uma vez via initGameData —
//  - CLIs: src/cli/node-data.ts (readFileSync);
//  - UI:   src/ui/data-init.ts (import estático resolvido pelo Vite).

import type { MatchModifier, TraitDef, UnitDef } from './types.js';

export interface GameConfig {
  grid: { cols: number; rows: number; rowsPerSide: number };
  battle: {
    ticksPerSecond: number;
    maxTicks: number;
    frenzyStartTick: number;
    frenzyAttackSpeedMult: number;
    moveIntervalTicks: number;
    /** fração do dano recebido enquanto o Dorminhoco dorme (GDD v0.5) */
    sleepDamageTakenMult: number;
  };
  stars: { statMultPerStar: number; max: number };
  economy: {
    baseIncome: number;
    interestPer: number;
    interestCap: number;
    startingElixir: number;
    sellRefundPenalty: number;
    sellMinRefund: number;
    rerollCost: number;
    shopSlots: number;
    /** bônus de renda por sequência de vitórias/derrotas (|streak|), do menor
     *  ao maior `at`; o maior `at` alcançado vale (GDD v0.13). */
    streakThresholds: { at: number; bonus: number }[];
  };
  player: {
    startingHp: number;
    benchSlots: number;
    boardLimitBase: number;
    boardLimitUpRounds: number[];
    boardLimitMax: number;
  };
  playerDamage: {
    perSurvivor: number;
    drawDamage: number;
    /** dano-base do perdedor/empate por rodada (GDD §3.6 v0.14): escala só na
     *  cauda para fechar partidas longas sem encurtar a mediana. Do menor ao
     *  maior `untilRound`; o 1º que cobre a rodada vale. */
    baseByRound: { untilRound: number; base: number }[];
  };
  shopOdds: { untilRound: number; odds: number[] }[];
  poolCopies: Record<string, number>;
  prep: { seconds: number };
  /** modificadores globais de partida (GDD v0.16); 1 sorteado pela seed */
  matchModifiers: MatchModifier[];
  /** rodadas PvE contra creeps (GDD v0.17) */
  pve: {
    rounds: number[];
    damage: number; // dano ao jogador que perde a leva (0 = onboarding-safe)
    winLootCost: number; // custo da unidade dropada ao vencer (0 = sem loot)
    waves: { round: number; nome: string; board: { unitId: string; cell: { col: number; row: number } }[] }[];
  };
  bots: {
    gulosoMaxRerolls: number;
    roladorMaxRerolls: number;
    roladorReservaMin: number;
    economistaTetoPoupanca: number;
    economistaRodadaGastar: number;
    economistaHpDesespero: number;
    /** streaker (lose-streak-econ): HP em que larga a poupança e faz o spike */
    streakerHpSpike: number;
    /** rodada-limite para o spike, mesmo com HP alto */
    streakerRoundSpike: number;
    /** rerolls no turno de spike (dump agressivo, estilo rolador) */
    streakerSpikeRerolls: number;
  };
}

export interface GameData {
  units: UnitDef[];
  traits: TraitDef[];
  config: GameConfig;
}

let data: GameData | null = null;
let fingerprint: string | null = null;

/** Injeta os dados de jogo (uma vez por processo). Valida referências cruzadas. */
export function initGameData(d: GameData): void {
  const traitIds = new Set(d.traits.map((t) => t.id));
  for (const u of d.units) {
    for (const t of u.traits) {
      if (!traitIds.has(t)) {
        throw new Error(`units.json: unidade "${u.id}" referencia trait desconhecido "${t}"`);
      }
    }
  }
  data = d;
  fingerprint = null;
}

/**
 * Impressão digital dos dados de jogo: FNV-1a (32 bits, hex) do JSON dos três
 * arquivos. Cliente e servidor a comparam na entrada da sala — com dados
 * diferentes, os dois simulariam regras diferentes em silêncio (já aconteceu: o
 * servidor no ar rodava thresholds antigos e nenhuma habilidade disparava).
 * O JSON lido do disco e o importado pelo Vite dão o mesmo texto (mesmas
 * chaves, na mesma ordem, e os mesmos números).
 */
export function dataFingerprint(): string {
  if (fingerprint === null) {
    const d = required();
    const text = JSON.stringify([d.units, d.traits, d.config]);
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    fingerprint = h.toString(16).padStart(8, '0');
  }
  return fingerprint;
}

function required(): GameData {
  if (!data) {
    throw new Error(
      'Dados de jogo não inicializados — chame initGameData() (CLI: node-data.ts; UI: data-init.ts)',
    );
  }
  return data;
}

export function loadUnits(): UnitDef[] {
  return required().units;
}

export function loadTraits(): TraitDef[] {
  return required().traits;
}

export function loadConfig(): GameConfig {
  return required().config;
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

/** Desfaz a injeção (útil em testes que trocam os dados). */
export function resetDataCache(): void {
  data = null;
  fingerprint = null;
}
