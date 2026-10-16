// ── Onboarding: dicas contextuais, uma por preparação. ───────────────────────
// A fila é a ORDEM deste array: em cada prep aparece a primeira dica ainda não
// mostrada NESTA partida cujo `round` mínimo já passou. Ou seja, `round` é um
// piso (garante que a dica não fale de algo que ainda não existe na partida) e o
// espaçamento real sai de uma por rodada.
//
// Cada dica aparece em até MAX_SHOWS partidas: quem não repara na primeira tem
// mais duas chances. Tocar em "Entendi" a aposenta na hora; o resto da caixa só
// a esconde nesta rodada (a caixa fica sobre o banco, e um toque perdido ali não
// pode custar a dica para sempre). Quem não quer nenhuma desliga na lâmpada do HUD.
//
// `{nome}` no texto vira o ícone pixel de mesmo nome (o TipCoach desenha): a dica
// mostra o MESMO desenho que a tela, não um emoji parecido.
//
// Os ids são o que vai para o localStorage: mudar o TEXTO sem mudar o id não
// reexibe a dica para quem já a aposentou. Id novo = todo mundo vê.

import { loadConfig } from '../core/data.js';

export interface Tip {
  id: string;
  /** rodada MÍNIMA em que pode aparecer */
  round: number;
  text: string;
}

const TIPS_KEY = 'gatos:tips';
/** Em quantas PARTIDAS uma dica pode aparecer antes de se aposentar sozinha. */
const MAX_SHOWS = 3;

/**
 * As dicas em vigor, na ordem em que são ensinadas. Número de balanceamento sai
 * do config (regra nº 3 do projeto): copy com número escrito à mão envelhece em
 * silêncio quando o config muda, e a dica passa a mentir.
 */
function allTips(): Tip[] {
  const eco = loadConfig().economy;
  return [
    {
      id: 'buy',
      round: 1,
      text: 'Toque num gato da loja para comprá-lo. Arraste-o até o campo para ele ir à batalha!',
    },
    {
      id: 'habilidade',
      round: 1,
      text: '2 gatos com a mesma origem/classe deixam seu time mais forte. Eles ainda ganham uma habilidade!',
    },
    {
      id: 'merge',
      round: 2,
      text: '2 gatos iguais se fundem e evoluem!',
    },
    {
      id: 'scout',
      round: 2,
      text: 'Toque num jogador no topo para espiar o tabuleiro dele. O {swords} marca seu próximo oponente.',
    },
    {
      id: 'juros',
      round: 3,
      text: `A cada ${eco.interestPer} de elixir no final da batalha, você ganha +1 (Max. ${eco.interestCap})`,
    },
    {
      id: 'streak',
      round: 3,
      text: 'Sequências de vitória ou derrota também garantem elixir extra!',
    },
    {
      id: 'lock',
      round: 4,
      text: 'O {lock} tranca a loja: as ofertas ficam para a próxima rodada. Use quando aparecer o gato certo e faltar elixir.',
    },
  ];
}

interface Stored {
  /** id da dica → em quantas partidas ela já apareceu (MAX_SHOWS = aposentada) */
  shown: Record<string, number>;
  /** o jogador desligou as dicas no 💡 */
  off: boolean;
}

function load(): Stored {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(TIPS_KEY) ?? 'null');
    // formato antigo: array de ids vistos. Vistos = aposentados, sem reexibir.
    if (Array.isArray(raw)) {
      return { shown: Object.fromEntries(raw.map((id) => [String(id), MAX_SHOWS])), off: false };
    }
    if (raw !== null && typeof raw === 'object') {
      const o = raw as Partial<Stored>;
      return { shown: o.shown ?? {}, off: !!o.off };
    }
  } catch {
    // localStorage indisponível ou lixo gravado: começa limpo
  }
  return { shown: {}, off: false };
}

function save(s: Stored): void {
  try {
    localStorage.setItem(TIPS_KEY, JSON.stringify(s));
  } catch {
    // sem persistência (modo privado etc.); o estado só não sobrevive à sessão
  }
}

// O 💡 e a caixa da dica são componentes irmãos (HUD e overlay), sem estado em
// comum: o toggle avisa quem estiver montado em vez de a tela intermediar.
const listeners = new Set<() => void>();

export function subscribeTips(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function emit(): void {
  for (const fn of listeners) fn();
}

export function tipsEnabled(): boolean {
  return !load().off;
}

export function setTipsEnabled(on: boolean): void {
  const s = load();
  s.off = !on;
  save(s);
  emit();
}

/** Sobrou alguma dica para mostrar? (Sem isso o 💡 fica no HUD para sempre.) */
export function tipsPending(): boolean {
  const s = load();
  return allTips().some((t) => (s.shown[t.id] ?? 0) < MAX_SHOWS);
}

/** Conta uma aparição — uma por partida, quem garante isso é o TipCoach. */
export function markTipShown(id: string): void {
  const s = load();
  s.shown[id] = Math.min((s.shown[id] ?? 0) + 1, MAX_SHOWS);
  save(s);
  emit(); // pode ter sido a última pendente: o 💡 se recolhe
}

/** "Entendi": aposenta a dica sem esperar as aparições restantes. */
export function markTipUnderstood(id: string): void {
  const s = load();
  s.shown[id] = MAX_SHOWS;
  save(s);
  emit();
}

/**
 * Próxima dica da rodada, ou null. `jaNestaPartida` são as que já apareceram na
 * partida em curso — elas cedem a vez à seguinte, mesmo sem confirmação, para a
 * fila andar uma por rodada em vez de insistir na mesma.
 */
export function nextTip(round: number, jaNestaPartida: ReadonlySet<string>): Tip | null {
  const s = load();
  if (s.off) return null;
  return (
    allTips().find(
      (t) => t.round <= round && (s.shown[t.id] ?? 0) < MAX_SHOWS && !jaNestaPartida.has(t.id),
    ) ?? null
  );
}
