import { loadTraits, traitById } from '../core/data.js';

const FALLBACK = '#a99cd6'; // --text-dim, para trait sem cor definida

/** Cor identitária da trait (do traits.json); fallback neutro se ausente. */
export function traitColor(traitId: string): string {
  return loadTraits().find((t) => t.id === traitId)?.cor ?? FALLBACK;
}

export function traitName(traitId: string): string {
  return traitById(traitId).nome;
}
