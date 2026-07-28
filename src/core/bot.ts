// ── Bots do MVP (GDD §4). ───────────────────────────────────────────────────
// Helpers de fusão, compra e posicionamento parametrizados por perfil.
// Todos os perfis usam exclusivamente as ações validadas do Match — o bot não
// toca no estado diretamente, exatamente como a UI faz.
//
// Perfis: guloso (baseline), economista, rolador, colecionador, flex —
// ver a definição de cada um em PROFILES; knobs numéricos em config.bots.
// flex e rolador compartilham a compra e diferem só no TeamSelector, de
// propósito: a diferença entre os dois isola o valor de usar trait como
// desempate ao escalar (GDD §9).

import { loadConfig, loadTraits, unitById } from './data.js';
import { boardLimit, copiesInvested, type BotFn, type Match } from './match.js';
import { createRng } from './rng.js';
import type { PlayerState, UnitInstance } from './types.js';

const COL_ORDER = [2, 1, 3, 0, 4]; // colunas centrais primeiro

function allUnits(p: PlayerState): UnitInstance[] {
  return [...p.bench, ...p.board.map((b) => b.unit)];
}

/** Funde pares repetidamente até não haver mais fusão possível. */
function mergeAllPairs(match: Match, playerId: number): void {
  const cfg = loadConfig();
  const p = match.player(playerId);
  for (;;) {
    // agrupa por unitId+stars (ordem determinística: unitId, depois stars)
    const groups = new Map<string, UnitInstance[]>();
    for (const u of allUnits(p)) {
      if (u.stars >= cfg.stars.max) continue;
      const k = `${u.unitId}|${u.stars}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(u);
    }
    const keys = [...groups.keys()].sort();
    const key = keys.find((k) => groups.get(k)!.length >= 2);
    if (!key) return;
    const pair = groups.get(key)!.sort((a, b) => a.uid - b.uid);
    // destino: instância em campo se houver (mantém a posição); origem: do banco se houver
    const onBoard = (u: UnitInstance) => p.board.some((b) => b.unit.uid === u.uid);
    const dst = pair.find(onBoard) ?? pair[0];
    const src = pair.find((u) => u.uid !== dst.uid && !onBoard(u)) ?? pair.find((u) => u.uid !== dst.uid)!;
    match.merge(playerId, src.uid, dst.uid);
  }
}

interface Offer {
  unitId: string;
  slot: number;
  custo: number;
  /** compra completaria um par 1★ (fusão imediata) */
  par: boolean;
}

function shopOffers(match: Match, playerId: number): Offer[] {
  const p = match.player(playerId);
  const owned1Star = new Set(allUnits(p).filter((u) => u.stars === 1).map((u) => u.unitId));
  return p.shop
    .map((unitId, slot) => ({ unitId, slot }))
    .filter((o): o is { unitId: string; slot: number } => o.unitId !== null)
    .filter((o) => match.state.pool[o.unitId] > 0)
    .map((o) => ({ ...o, custo: unitById(o.unitId).custo, par: owned1Star.has(o.unitId) }));
}

interface BuyPolicy {
  /** elixir que o perfil se recusa a gastar neste turno */
  reserve(p: PlayerState, round: number): number;
  maxRerolls: number;
  /** elixir mínimo que deve sobrar além do custo do reroll para valer rolar */
  rerollFloor: number;
  /** decide a compra entre as ofertas pagáveis; null = prefere reroll/parar */
  choose(options: Offer[], rerollsLeft: number): Offer | null;
}

/** Loop de compra compartilhado: funde → compra pela política → reroll se ela recusar. */
function buyPhase(match: Match, playerId: number, policy: BuyPolicy): void {
  const cfg = loadConfig();
  const p = match.player(playerId);
  let rerolls = 0;
  for (;;) {
    mergeAllPairs(match, playerId);
    if (p.bench.length >= cfg.player.benchSlots) return;

    const budget = p.elixir - policy.reserve(p, match.state.round);
    const canReroll =
      budget >= cfg.economy.rerollCost + policy.rerollFloor && rerolls < policy.maxRerolls;
    const options = shopOffers(match, playerId).filter((o) => o.custo <= budget);
    const pick = options.length > 0 ? policy.choose(options, canReroll ? policy.maxRerolls - rerolls : 0) : null;

    if (pick) {
      match.buy(playerId, pick.slot);
      continue;
    }
    // política recusou (ou nada pagável): tenta reroll dentro do orçamento
    if (canReroll) {
      match.reroll(playerId);
      rerolls++;
      continue;
    }
    return;
  }
}

/** Ordenação gulosa: completa par > mais cara > menor slot. */
function greedyChoose(options: Offer[]): Offer | null {
  if (options.length === 0) return null;
  const sorted = [...options].sort((a, b) => {
    if (a.par !== b.par) return a.par ? -1 : 1;
    if (a.custo !== b.custo) return b.custo - a.custo;
    return a.slot - b.slot;
  });
  return sorted[0];
}

type TeamSelector = (units: UnitInstance[], limit: number) => UnitInstance[];

/** Valor bruto de uma unidade: custo × cópias investidas (1★=1, 2★=2, 3★=4). */
const unitValue = (u: UnitInstance): number => unitById(u.unitId).custo * copiesInvested(u.stars);

/** Titulares por valor bruto: custo × cópias investidas, desempate por uid. */
const teamByCost: TeamSelector = (units, limit) => {
  return [...units].sort((a, b) => unitValue(b) - unitValue(a) || a.uid - b.uid).slice(0, limit);
};

/** Thresholds de cada trait, lidos de traits.json (data-driven). */
const thresholdsByTrait = (): Map<string, number[]> =>
  new Map(loadTraits().map((t) => [t.id, t.thresholds.map((th) => th.count)]));

/** Ganho de trait ao somar uma unidade a um time: 3 se atinge um threshold, 1 se só aproxima. */
function marginalTraitGain(
  u: UnitInstance,
  counts: Map<string, Set<string>>,
  ths: Map<string, number[]>,
): number {
  let marginal = 0;
  for (const traitId of unitById(u.unitId).traits) {
    const set = counts.get(traitId);
    if (!set || !set.has(u.unitId)) {
      marginal += (ths.get(traitId) ?? []).includes((set?.size ?? 0) + 1) ? 3 : 1;
    }
  }
  return marginal;
}

/** Registra as unidades DISTINTAS que o time já tem de cada trait. */
function addToTraitCounts(u: UnitInstance, counts: Map<string, Set<string>>): void {
  for (const traitId of unitById(u.unitId).traits) {
    if (!counts.has(traitId)) counts.set(traitId, new Set());
    counts.get(traitId)!.add(u.unitId);
  }
}

/**
 * Titulares do flex: o VALOR BRUTO manda (mesma régua do teamByCost) e o trait
 * só DESEMPATA entre unidades de valor igual — nunca se banca uma unidade
 * melhor para encaixar trait. É o oposto exato do colecionador, que pesa
 * cobertura ×16 sobre valor e por isso bancaria um 3★ por um 1★.
 */
const teamByValueThenTraits: TeamSelector = (units, limit) => {
  const ths = thresholdsByTrait();
  const chosen: UnitInstance[] = [];
  const remaining = [...units].sort((a, b) => a.uid - b.uid); // ordem estável (determinismo)
  const counts = new Map<string, Set<string>>();

  while (chosen.length < limit && remaining.length > 0) {
    let best: UnitInstance | null = null;
    let bestValue = -1;
    let bestMarginal = -1;
    for (const u of remaining) {
      const v = unitValue(u);
      const m = marginalTraitGain(u, counts, ths);
      // valor domina; trait só decide quando o valor empata
      if (v > bestValue || (v === bestValue && m > bestMarginal)) {
        best = u;
        bestValue = v;
        bestMarginal = m;
      }
    }
    if (!best) break;
    chosen.push(best);
    remaining.splice(remaining.indexOf(best), 1);
    addToTraitCounts(best, counts);
  }
  return chosen;
};

/** Posiciona os titulares: melee rows 0–1, ranged rows 3–2, centro primeiro. */
function positionPhase(match: Match, playerId: number, selectTeam: TeamSelector): void {
  const p = match.player(playerId);
  const limit = match.boardLimit;

  const desired = selectTeam(allUnits(p), limit);
  const desiredUids = new Set(desired.map((u) => u.uid));

  // tira do campo quem saiu do time titular (se o banco couber)
  const cfg = loadConfig();
  for (const placed of [...p.board]) {
    if (!desiredUids.has(placed.unit.uid) && p.bench.length < cfg.player.benchSlots) {
      match.bench(playerId, placed.unit.uid);
    }
  }

  // posiciona titulares que estão no banco
  const occupied = () => new Set(p.board.map((b) => `${b.cell.col},${b.cell.row}`));
  for (const u of desired) {
    if (p.board.some((b) => b.unit.uid === u.uid)) continue;
    if (p.board.length >= limit) break;
    const melee = unitById(u.unitId).alcance <= 1;
    const rowOrder = melee ? [0, 1, 2, 3] : [3, 2, 1, 0];
    const occ = occupied();
    let done = false;
    for (const row of rowOrder) {
      if (done) break;
      for (const col of COL_ORDER) {
        if (!occ.has(`${col},${row}`)) {
          match.place(playerId, u.uid, { col, row });
          done = true;
          break;
        }
      }
    }
  }
}

/** Turno completo do bot guloso (baseline do MVP). Assinatura BotFn. */
export function greedyBot(match: Match, playerId: number): void {
  const bots = loadConfig().bots;
  buyPhase(match, playerId, {
    reserve: () => 0,
    maxRerolls: bots.gulosoMaxRerolls,
    rerollFloor: 2,
    choose: greedyChoose,
  });
  mergeAllPairs(match, playerId);
  positionPhase(match, playerId, teamByCost);
}

// ── Perfis da Frente 2 ───────────────────────────────────────────────────────

export type BotProfile =
  | 'guloso'
  | 'economista'
  | 'rolador'
  | 'colecionador'
  | 'flex'
  | 'streaker'
  | 'capstone';
export const PROFILES: readonly BotProfile[] = [
  'guloso',
  'economista',
  'rolador',
  'colecionador',
  'flex',
  'streaker',
  'capstone',
];

/**
 * Economista: preserva juros — guarda múltiplos de 5 (até o teto do config) e
 * só gasta o excedente; libera tudo na rodada de gatilho ou com HP baixo.
 */
function economistaBot(match: Match, playerId: number): void {
  const cfg = loadConfig();
  const bots = cfg.bots;
  buyPhase(match, playerId, {
    reserve: (p, round) => {
      if (round >= bots.economistaRodadaGastar || p.hp <= bots.economistaHpDesespero) return 0;
      // corpo em campo primeiro: só poupa depois de ter time para o limite atual
      if (allUnits(p).length < boardLimit(round)) return 0;
      return Math.min(
        bots.economistaTetoPoupanca,
        Math.floor(p.elixir / cfg.economy.interestPer) * cfg.economy.interestPer,
      );
    },
    maxRerolls: 0, // reroll corrói os juros — economista nunca rola
    rerollFloor: 0,
    choose: greedyChoose,
  });
  mergeAllPairs(match, playerId);
  positionPhase(match, playerId, teamByCost);
}

/**
 * Compra do rolador: caça pares para fundir cedo — compra qualquer completador
 * de par; sem completador na loja, prefere reroll enquanto tiver fôlego;
 * esgotado o fôlego, compra como o guloso para não desperdiçar o turno.
 * Compartilhada com o flex: os dois só diferem em como escalam (TeamSelector).
 */
function roladorBuyPolicy(match: Match, playerId: number): BuyPolicy {
  const bots = loadConfig().bots;
  return {
    reserve: () => 0,
    maxRerolls: bots.roladorMaxRerolls,
    rerollFloor: bots.roladorReservaMin,
    choose: (options, rerollsLeft) => {
      const pares = options.filter((o) => o.par);
      if (pares.length > 0) return greedyChoose(pares);
      // sem base para caçar par, joga guloso; com base, gasta fôlego em reroll
      if (allUnits(match.player(playerId)).length < 3) return greedyChoose(options);
      return rerollsLeft > 0 ? null : greedyChoose(options);
    },
  };
}

/** Rolador: compra caçando pares e escala pelas unidades de maior valor bruto. */
function roladorBot(match: Match, playerId: number): void {
  buyPhase(match, playerId, roladorBuyPolicy(match, playerId));
  mergeAllPairs(match, playerId);
  positionPhase(match, playerId, teamByCost);
}

/**
 * Flex: compra e funde EXATAMENTE como o rolador (o melhor perfil do MVP) e
 * difere dele numa única coisa — usa trait como desempate ao escalar. É o
 * arquétipo humano que faltava no roster: guloso/economista/rolador ignoram
 * traits e o colecionador os idolatra; ninguém joga como se joga de verdade,
 * "as traits saem das unidades fortes que você conseguiu comprar".
 *
 * Como só o TeamSelector muda, a diferença flex − rolador isola o valor de
 * usar trait como critério de desempate.
 */
function flexBot(match: Match, playerId: number): void {
  buyPhase(match, playerId, roladorBuyPolicy(match, playerId));
  mergeAllPairs(match, playerId);
  positionPhase(match, playerId, teamByValueThenTraits);
}

/**
 * Seletor paramétrico entre o flex e o colecionador: pontua cada titular por
 * `valor + λ·ganhoDeTrait`. λ é a taxa de câmbio "quanto valor bruto topo abrir
 * mão para avançar um breakpoint". λ→0 = teamByCost (rolador); λ pequeno (<1/6,
 * abaixo do menor passo de valor) ≈ flex (trait só desempata); λ grande banca
 * unidades piores por trait, rumo ao colecionador. Usado só pelo experimento de
 * tolerância a trait (não é um perfil do roster).
 */
const teamByValuePlusTraits =
  (lambda: number): TeamSelector =>
  (units, limit) => {
    const ths = thresholdsByTrait();
    const chosen: UnitInstance[] = [];
    const remaining = [...units].sort((a, b) => a.uid - b.uid); // ordem estável
    const counts = new Map<string, Set<string>>();
    while (chosen.length < limit && remaining.length > 0) {
      let best: UnitInstance | null = null;
      let bestScore = -Infinity;
      for (const u of remaining) {
        const score = unitValue(u) + lambda * marginalTraitGain(u, counts, ths);
        if (score > bestScore) {
          best = u;
          bestScore = score;
        }
      }
      if (!best) break;
      chosen.push(best);
      remaining.splice(remaining.indexOf(best), 1);
      addToTraitCounts(best, counts);
    }
    return chosen;
  };

/**
 * Bot de tolerância a trait: compra e funde como o rolador/flex e escala com o
 * seletor paramétrico acima. Existe para medir se há valor de trait deixado na
 * mesa pelo uso magro do flex (só desempate). Fora do PROFILES de propósito.
 */
export function traitTolerantBot(lambda: number): BotFn {
  const selectTeam = teamByValuePlusTraits(lambda);
  return (match, playerId) => {
    buyPhase(match, playerId, roladorBuyPolicy(match, playerId));
    mergeAllPairs(match, playerId);
    positionPhase(match, playerId, selectTeam);
  };
}

/**
 * Titulares do caçador de capstone: os membros DISTINTOS do trait alvo primeiro
 * (o mais valioso de cada unitId), depois preenche por valor bruto. É o oposto
 * do flex — aqui o trait manda e o valor só ordena dentro do compromisso.
 */
const teamByCapstone =
  (traitId: string): TeamSelector =>
  (units, limit) => {
    const byValue = (a: UnitInstance, b: UnitInstance) => unitValue(b) - unitValue(a) || a.uid - b.uid;
    const membros = [...units]
      .filter((u) => unitById(u.unitId).traits.includes(traitId))
      .sort((a, b) => a.uid - b.uid); // ordem estável antes do Map (determinismo)
    // uma instância por unitId (a de maior valor): distintas é o que conta no threshold
    const melhorPorId = new Map<string, UnitInstance>();
    for (const u of membros) {
      const atual = melhorPorId.get(u.unitId);
      if (!atual || unitValue(u) > unitValue(atual)) melhorPorId.set(u.unitId, u);
    }
    const escolhidos = [...melhorPorId.values()].sort(byValue).slice(0, limit);
    const uids = new Set(escolhidos.map((u) => u.uid));
    const resto = units.filter((u) => !uids.has(u.uid)).sort(byValue);
    return [...escolhidos, ...resto].slice(0, limit);
  };

/**
 * Caçador de capstone (Etapa 0 da v0.19): comprometido com UM trait desde a
 * rodada 1 — prioriza membros dele na loja, rola atrás dos que faltam e escala
 * pondo os distintos em campo. Existe para medir a ATINGIBILIDADE de um
 * breakpoint de 4 distintas com alguém realmente tentando: o colecionador
 * espalha cobertura por todos os traits e por isso não responde essa pergunta
 * (é a lição do streaker — sem um bot que joga PARA o eixo, a régua não o vê).
 *
 * Exportado com `traitId` explícito para o `capstone-probe`, que mede um trait
 * por vez; o perfil de roster (`capstoneBot`, abaixo) sorteia o alvo pela seed.
 */
export function capstoneHunterBot(traitId: string, rerollAgressivo = false): BotFn {
  const selectTeam = teamByCapstone(traitId);
  const ehMembro = (unitId: string) => unitById(unitId).traits.includes(traitId);
  return (match, playerId) => {
    const bots = loadConfig().bots;
    const p = match.player(playerId);
    // Por padrão gasta EXATAMENTE como o flex (mesmos knobs de reroll do
    // rolador): assim a diferença caçador − flex isola o compromisso com o
    // trait, não a rolagem. `rerollAgressivo` afrouxa isso de propósito, só
    // para medir o TETO de atingibilidade de quem rola atrás dos membros.
    buyPhase(match, playerId, {
      reserve: () => 0,
      maxRerolls: rerollAgressivo ? bots.gulosoMaxRerolls : bots.roladorMaxRerolls,
      rerollFloor: rerollAgressivo ? 2 : bots.roladorReservaMin,
      choose: (options, rerollsLeft) => {
        const distintasAlvo = new Set(
          allUnits(p).map((u) => u.unitId).filter(ehMembro),
        );
        const score = (o: Offer): number => {
          const membro = ehMembro(o.unitId);
          if (membro && o.par) return 5; // fusão E trait: nunca passar
          if (membro && !distintasAlvo.has(o.unitId)) return 4; // avança o breakpoint
          if (o.par) return 3; // fusão de graça continua valendo
          if (membro) return 2; // cópia do alvo sem par imediato
          return 1;
        };
        const sorted = [...options].sort(
          (a, b) => score(b) - score(a) || b.custo - a.custo || a.slot - b.slot,
        );
        const melhor = sorted[0];
        // nada que sirva ao compromisso e ainda falta membro: rola atrás dele
        if (score(melhor) <= 1 && rerollsLeft > 0 && distintasAlvo.size < 4) return null;
        return melhor;
      },
    });
    mergeAllPairs(match, playerId);
    positionPhase(match, playerId, selectTeam);
  };
}

// Isola o sorteio do trait-alvo das outras sequências que saem da mesma seed
// (perfis, loja). Sem separar, o alvo andaria junto com o perfil sorteado.
const CAPSTONE_RNG_SALT = 0x43415053; // "CAPS"

/**
 * Capstone: sorteia UM trait pela seed e persegue os 4 membros dele a partida
 * inteira, rolando atrás do que falta. É o arquétipo que a Fase 3 existe para
 * criar — o jogador que se compromete com uma comp em vez de colher trait de
 * graça —, e sem ele no roster o `balance` não consegue dizer se o capstone
 * pagou (lição do streaker, GDD §3.3).
 *
 * ROLA de propósito. A sonda mediu as duas metades separadas: comprometer sem
 * rolar custa ~−5 pp, rolar sem comprometer vale ~0, e as duas juntas pagam
 * ~+19 pp (GDD §3.10). Medir a metade que não funciona diria só o que já se
 * sabe; o perfil de roster tem de ser a MELHOR versão do arquétipo, senão o
 * teste 2 do §7 responde a pergunta errada.
 *
 * O alvo sai só dos traits que têm capstone declarado (`count >= 4` no
 * traits.json): perseguir um breakpoint que não existe seria conteúdo morto.
 */
function capstoneBot(match: Match, playerId: number): void {
  const comCapstone = loadTraits().filter((t) => t.thresholds.some((th) => th.count >= 4));
  if (comCapstone.length === 0) return flexBot(match, playerId); // sem capstone no dado: joga flex
  // seed + playerId (ambos estáveis na partida) → o mesmo alvo em toda rodada
  const rng = createRng((match.state.seed ^ CAPSTONE_RNG_SALT) + playerId);
  const alvo = comCapstone[rng.int(comCapstone.length)].id;
  capstoneHunterBot(alvo, true)(match, playerId);
}

/**
 * Colecionador: maximiza traits ativos — pontua ofertas e escala o time pela
 * cobertura de unidades DISTINTAS rumo aos thresholds (lidos de traits.json).
 */
function colecionadorBot(match: Match, playerId: number): void {
  const cfg = loadConfig();
  const p = match.player(playerId);

  // pontos por adicionar a unidade `unitId` a um conjunto com `count` distintas do trait
  const thresholdCounts = new Map(loadTraits().map((t) => [t.id, t.thresholds.map((th) => th.count)]));
  const gain = (traitId: string, count: number): number =>
    (thresholdCounts.get(traitId) ?? []).includes(count + 1) ? 3 : 1;

  const distinctByTrait = (unitIds: Iterable<string>): Map<string, Set<string>> => {
    const map = new Map<string, Set<string>>();
    for (const id of unitIds) {
      for (const traitId of unitById(id).traits) {
        if (!map.has(traitId)) map.set(traitId, new Set());
        map.get(traitId)!.add(id);
      }
    }
    return map;
  };

  buyPhase(match, playerId, {
    reserve: () => 0,
    maxRerolls: cfg.bots.gulosoMaxRerolls,
    rerollFloor: 2,
    choose: (options) => {
      const owned = new Set(allUnits(p).map((u) => u.unitId));
      const counts = distinctByTrait(owned);
      const score = (o: Offer): number => {
        if (o.par) return 4; // fusão vale como ativar um threshold — não passar par
        if (owned.has(o.unitId)) return 1; // cópia sem par imediato
        return unitById(o.unitId).traits.reduce(
          (s, t) => s + gain(t, counts.get(t)?.size ?? 0),
          0,
        );
      };
      const sorted = [...options].sort(
        (a, b) => score(b) - score(a) || b.custo - a.custo || a.slot - b.slot,
      );
      return sorted[0];
    },
  });
  mergeAllPairs(match, playerId);

  // titulares por cobertura de traits (greedy marginal), completando por valor
  const teamByTraits: TeamSelector = (units, limit) => {
    const chosen: UnitInstance[] = [];
    const remaining = [...units].sort((a, b) => a.uid - b.uid);
    const counts = new Map<string, Set<string>>();
    const value = (u: UnitInstance) => unitById(u.unitId).custo * copiesInvested(u.stars);
    while (chosen.length < limit && remaining.length > 0) {
      let best: UnitInstance | null = null;
      let bestScore = -1;
      for (const u of remaining) {
        let marginal = 0;
        for (const traitId of unitById(u.unitId).traits) {
          const set = counts.get(traitId);
          if (!set || !set.has(u.unitId)) marginal += gain(traitId, set?.size ?? 0);
        }
        const s = marginal * 16 + value(u); // traits pesam bem mais; valor bruto desempata
        if (s > bestScore) {
          bestScore = s;
          best = u;
        }
      }
      if (!best) break;
      chosen.push(best);
      remaining.splice(remaining.indexOf(best), 1);
      for (const traitId of unitById(best.unitId).traits) {
        if (!counts.has(traitId)) counts.set(traitId, new Set());
        counts.get(traitId)!.add(best.unitId);
      }
    }
    return chosen;
  };
  positionPhase(match, playerId, teamByTraits);
}

/**
 * Streaker (lose-streak-econ): o arquétipo que testa se o bônus de streak
 * (GDD v0.13) sustenta um 2º eixo. Enquanto o HP aguenta e antes da rodada de
 * spike, guarda quase tudo e mantém o board fraco DE PROPÓSITO — só pega pares
 * baratos (fusão de graça), nunca rola, nunca compra unidade solta. Perde as
 * rodadas, e cada derrota rende juros + bônus de derrota crescente. No spike
 * (HP arriscado ou rodada-limite) larga a poupança acumulada de uma vez, como o
 * rolador, e escala pelo maior valor bruto.
 *
 * É o análogo do economista para o eixo de streak — existe para MEDIR o
 * arquétipo, não porque o balance dependa dele.
 */
function streakerBot(match: Match, playerId: number): void {
  const bots = loadConfig().bots;
  const p = match.player(playerId);
  const spiking = p.hp <= bots.streakerHpSpike || match.state.round >= bots.streakerRoundSpike;

  if (spiking) {
    // dump: caça par + reroll agressivo (mesma política do rolador, com o teto
    // de rerolls do spike) e escala por valor bruto
    const policy = roladorBuyPolicy(match, playerId);
    buyPhase(match, playerId, { ...policy, maxRerolls: bots.streakerSpikeRerolls });
  } else {
    // loss-streak: guarda; só pega par (não gasta com unidade solta nem rola)
    buyPhase(match, playerId, {
      reserve: () => 0,
      maxRerolls: 0,
      rerollFloor: 0,
      choose: (options) => {
        const pares = options.filter((o) => o.par);
        return pares.length > 0 ? greedyChoose(pares) : null;
      },
    });
  }
  mergeAllPairs(match, playerId);
  positionPhase(match, playerId, teamByCost);
}

export const botByProfile: Record<BotProfile, BotFn> = {
  guloso: greedyBot,
  economista: economistaBot,
  rolador: roladorBot,
  colecionador: colecionadorBot,
  flex: flexBot,
  streaker: streakerBot,
  capstone: capstoneBot,
};

// Isola o sorteio de perfis do RNG da loja: as duas sequências saem da mesma
// seed do match e, sem separar, andariam juntas.
const PROFILE_RNG_SALT = 0x50524f46; // "PROF"

/**
 * Perfil determinístico por seed+jogador (mesma seed → mesma partida).
 *
 * Uma permutação sorteada, e não uma janela do array: `PROFILES[(seed + id) %
 * n]` dava sempre perfis VIZINHOS no array, então dos 10 trios de bots possíveis
 * só 5 aconteciam (nunca guloso+rolador+flex, por exemplo) e a ordem entre eles
 * era fixa. O balance usa o mesmo variedBot, então os confrontos que nunca
 * saíam também nunca eram medidos.
 */
export function profileFor(seed: number, playerId: number): BotProfile {
  const order = createRng(seed ^ PROFILE_RNG_SALT).shuffle(PROFILES);
  return order[playerId % order.length];
}

/** Bot com perfil variado por partida — os 3 bots de uma partida recebem perfis distintos. */
export function variedBot(match: Match, playerId: number): void {
  botByProfile[profileFor(match.state.seed, playerId)](match, playerId);
}
