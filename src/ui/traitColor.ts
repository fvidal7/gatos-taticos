import { loadTraits, traitById } from '../core/data.js';

const FALLBACK = '#a99cd6'; // --text-dim, para trait sem cor definida

/** Cor identitária da trait (do traits.json); fallback neutro se ausente. */
export function traitColor(traitId: string): string {
  return loadTraits().find((t) => t.id === traitId)?.cor ?? FALLBACK;
}

export function traitName(traitId: string): string {
  return traitById(traitId).nome;
}

/** Nome curto para espaço apertado (carta da loja): sem o "Gato " das origens —
 *  "Gato de Rua" → "de Rua" leria mal, então o "de " também cai. O ícone ao lado
 *  já diz que é trait. */
export function traitShortName(traitId: string): string {
  return traitName(traitId).replace(/^Gato (de )?/, '');
}

/**
 * Descrição da habilidade do trait (GDD §3.10.4). Os thresholds repetem a mesma
 * habilidade (o ✓4 é o ✓2 com stats melhores), então basta o primeiro que a
 * declara. null = trait sem habilidade (Burguês, que é econômico).
 */
export function abilityDesc(traitId: string): string | null {
  return traitById(traitId).thresholds.find((t) => t.ability?.desc)?.ability?.desc ?? null;
}

/** Só o NOME da habilidade ("Briga de Beco: cura o bando" → "Briga de Beco"). */
export function abilityName(traitId: string): string {
  const desc = abilityDesc(traitId);
  if (!desc) return traitName(traitId);
  const i = desc.indexOf(':');
  return i > 0 ? desc.slice(0, i) : desc;
}
