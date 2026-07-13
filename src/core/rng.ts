// ── RNG determinístico (mulberry32). ───────────────────────────────────────
// Regra do projeto: NENHUM Math.random() no /core. Toda aleatoriedade
// (loja, pool, geração de times de teste) passa por aqui, com seed explícita.
// A batalha do MVP não usa RNG — é determinística por construção.

export interface Rng {
  /** float em [0, 1) */
  next(): number;
  /** inteiro em [0, max) */
  int(max: number): number;
  /** escolhe um item do array */
  pick<T>(arr: readonly T[]): T;
  /** embaralha uma cópia do array (Fisher-Yates) */
  shuffle<T>(arr: readonly T[]): T[];
}

export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = (): number => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (max) => Math.floor(next() * max),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    shuffle: (arr) => {
      const out = arr.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
}
