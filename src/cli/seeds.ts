// ── Seed-base dos CLIs de medição. ──────────────────────────────────────────
// Todo instrumento daqui varre `i` de 0 a N−1 a partir da seed-base. Somando a
// base crua (`SEED_BASE + i`), duas bases consecutivas compartilham N−1 das N
// amostras: rodar "seeds 1, 2, 3" com N = 1500 mede a MESMA amostra três vezes,
// com 2 partidas novas, e o resultado sai idêntico entre "seeds" — o que se lê
// como robustez quando é a mesma medida repetida.
//
// Por isso a base ANDA DE DEZ MILHÕES: qualquer N realista cabe entre duas
// bases, e as amostras ficam de fato independentes. O argumento de linha de
// comando continua sendo 1, 2, 3… — a multiplicação mora aqui.
export const SEED_STRIDE = 10_000_000;

/** Converte o argumento de seed-base (1, 2, 3…) na base efetiva, sem sobreposição. */
export function seedBase(arg: number): number {
  return arg * SEED_STRIDE;
}
