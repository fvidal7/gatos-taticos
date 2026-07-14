// ── Loja e pool compartilhado (GDD 3.3). ───────────────────────────────────
// O pool é finito e compartilhado entre os 4 jogadores: cópias por unidade
// vêm de config.poolCopies (indexado pelo custo). O sorteio da loja é em dois
// passos com RNG seedado: (1) custo pelas odds da faixa de rodada,
// (2) unidade uniforme entre as daquele custo COM estoque.
//
// Regra complementar (proposta para o GDD): se um custo não tem nenhuma
// unidade com estoque, suas odds são renormalizadas entre os custos
// disponíveis; se as odds dos custos disponíveis somam 0 (ex.: rodada 1 com
// custos baratos esgotados), sorteia uniforme entre eles; pool inteiro vazio
// produz slot null.
//
// O roll NÃO reserva cópias — só a compra remove do pool. Dois slots podem
// oferecer a última cópia de uma unidade; a validação acontece na compra.
// Quando uma compra ZERA o estoque de uma unidade, o Match apaga as ofertas
// congeladas dela em todas as lojas (Match.pruneStaleShops), para que uma
// unidade esgotada não continue exibida — evitando a compra que falharia.

import { loadConfig, loadUnits } from './data.js';
import type { Rng } from './rng.js';

export type Pool = Record<string, number>;

export function createPool(): Pool {
  const cfg = loadConfig();
  const pool: Pool = {};
  for (const u of loadUnits()) {
    const copies = cfg.poolCopies[String(u.custo)];
    if (copies === undefined) {
      throw new Error(`config.poolCopies não define cópias para custo ${u.custo} (unidade "${u.id}")`);
    }
    pool[u.id] = copies;
  }
  return pool;
}

function oddsForRound(round: number): number[] {
  const cfg = loadConfig();
  for (const tier of cfg.shopOdds) {
    if (round <= tier.untilRound) return tier.odds;
  }
  return cfg.shopOdds[cfg.shopOdds.length - 1].odds;
}

/** Sorteia uma oferta; null se o pool inteiro está vazio. */
function rollSlot(rng: Rng, pool: Pool, round: number): string | null {
  const units = loadUnits();
  const odds = oddsForRound(round);

  // Custos (1-indexados) que têm ao menos uma unidade com estoque.
  const availableCosts: number[] = [];
  for (let cost = 1; cost <= odds.length; cost++) {
    if (units.some((u) => u.custo === cost && pool[u.id] > 0)) availableCosts.push(cost);
  }
  if (availableCosts.length === 0) return null;

  // Sorteio do custo: renormaliza as odds entre os custos disponíveis;
  // se somam 0, uniforme entre eles.
  const total = availableCosts.reduce((s, c) => s + odds[c - 1], 0);
  let cost: number;
  if (total === 0) {
    cost = availableCosts[rng.int(availableCosts.length)];
  } else {
    let r = rng.next() * total;
    cost = availableCosts[availableCosts.length - 1];
    for (const c of availableCosts) {
      r -= odds[c - 1];
      if (r < 0) {
        cost = c;
        break;
      }
    }
  }

  // Sorteio da unidade: uniforme entre as do custo com estoque
  // (ordem estável: ordem do units.json).
  const candidates = units.filter((u) => u.custo === cost && pool[u.id] > 0);
  return candidates[rng.int(candidates.length)].id;
}

export function rollShop(rng: Rng, pool: Pool, round: number, slots: number): (string | null)[] {
  return Array.from({ length: slots }, () => rollSlot(rng, pool, round));
}
