// ── Tipos do núcleo. Nada aqui depende de UI. ──────────────────────────────

export interface UnitDef {
  id: string;
  nome: string;
  custo: number;
  traits: string[];
  hp: number;
  atk: number;
  attackSpeed: number; // ataques por segundo
  alcance: number; // em células hexagonais
  /** arte da unidade (arquivo em /sprites) — usado só pela UI; o core ignora */
  sprite?: string;
  /** arte alternativa a partir de 3★ (ex.: Bengal coberto de folhagem) */
  spriteStars3?: string;
  /** monstro neutro de PvE (GDD v0.17): fora da loja/pool/boards aleatórios */
  creep?: boolean;
}

export type TraitEffectType =
  | 'hpMult'
  | 'attackSpeedMult'
  | 'damageTakenMult'
  | 'damageDealtMult'
  | 'shieldPct'
  | 'lifesteal'
  | 'backlineSpawn'
  // efeitos de ECONOMIA DE PARTIDA (GDD v0.4): aplicados pelo match na virada
  // de rodada aos portadores em campo; ignorados pela batalha.
  | 'incomePerRound'
  // rerolls grátis por rodada (capstone do Burguês, GDD §3.10.4 v0.19): é o
  // único capstone que não passa pela máquina de habilidades, porque o gatilho
  // dele é a virada de rodada e não um evento de combate.
  | 'freeRerollsPerRound'
  // DORMINHOCO (GDD v0.5): a unidade começa dormindo por `sleepTicks` ticks
  // (protegida, sem agir) e ao acordar multiplica ATK e vel. de ataque por
  // `wakeMult`.
  | 'sleepTicks'
  | 'wakeMult';

export interface TraitEffect {
  type: TraitEffectType;
  value?: number;
}

// ── Habilidades de capstone (GDD §3.10.3, v0.19) ────────────────────────────
// Uma habilidade é { gatilho, efeitos[] } declarada num threshold do trait.
// Não há mana nem ativação manual: o gatilho é um evento do combate. Quem
// carrega o trait carrega a habilidade — como qualquer outro efeito de trait.

/** Momento do combate em que a habilidade dispara. */
export type AbilityTrigger =
  | 'onBattleStart' // tick 0, depois dos spawns e do teleporte
  | 'onKill' // a portadora matou alguém
  | 'onDeath' // a portadora morreu
  | 'onAllyDeath' // morreu um aliado do MESMO trait
  | 'onWake'; // a portadora acordou (Dorminhoco)

/** Quem recebe um efeito que não é de área: só a portadora ou o bando todo. */
export type AbilityScope = 'self' | 'trait';

export type AbilityEffect =
  // Efeitos de ÁREA: sempre sobre inimigos a distância ≤ radius (padrão 1) da
  // unidade que disparou.
  | { type: 'stun'; ticks: number; radius?: number }
  | { type: 'aoeDamage'; damage: number; radius?: number }
  // Efeitos de BANDO: scope 'trait' (padrão) atinge os portadores vivos do
  // trait no mesmo lado; 'self', só quem disparou.
  | { type: 'healPct'; pct: number; scope?: AbilityScope }
  | { type: 'hasteBurst'; mult: number; ticks: number; scope?: AbilityScope }
  // Arma N acertos CRÍTICOS: o próximo ataque de cada alvo multiplica o dano
  // por `mult` e consome uma carga. Não é dano na hora — é dano guardado para
  // o momento em que a unidade escolher bater.
  | { type: 'critNextAttack'; mult: number; hits?: number; scope?: AbilityScope }
  // Sempre sobre quem disparou: ressuscita na hora, com pct do HP máximo.
  | { type: 'reviveOnce'; pct: number }
  // Acorda na hora os portadores do trait que ainda dormem (Dorminhoco). O
  // despertar deles dispara o próprio onWake — é assim que a cadeia anda, uma
  // resolução por vez.
  | { type: 'wakeTrait' }
  // Portadores do trait passam a focar o inimigo de maior ATK vivo.
  | { type: 'markTarget'; damageMult?: number };

export interface TraitAbility {
  trigger: AbilityTrigger;
  effects: AbilityEffect[];
  /** dispara no máximo 1× por batalha no lado todo (ex.: uma vida extra) */
  oncePerBattle?: boolean;
  /** texto curto para a UI (o core ignora) */
  desc?: string;
}

export interface TraitThreshold {
  count: number;
  effects: TraitEffect[];
  /** habilidade do threshold (GDD §3.10.3); só o threshold ATIVO vale */
  ability?: TraitAbility;
  /** texto curto do efeito para a UI (o core ignora) */
  desc?: string;
}

export interface TraitDef {
  id: string;
  nome: string;
  thresholds: TraitThreshold[];
  /** cor identitária da trait (hex) para a UI — o core ignora */
  cor?: string;
}

// Célula em coordenadas offset (odd-r, pointy-top): col ∈ [0, cols), row ∈ [0, rows)
export interface Cell {
  col: number;
  row: number;
}

export type Side = 'A' | 'B';

// Posição em coordenadas LOCAIS do jogador: row 0 = linha de frente, row 3 = retaguarda.
// O motor converte para coordenadas globais do tabuleiro (lado B é espelhado).
export interface UnitPlacement {
  unitId: string;
  stars: number;
  cell: Cell;
}

export interface BattleSetup {
  boardA: UnitPlacement[];
  boardB: UnitPlacement[];
  // Reservado para mecânicas futuras com aleatoriedade em combate.
  // A batalha do MVP é 100% determinística mesmo sem seed.
  seed?: number;
}

export interface ActiveTrait {
  traitId: string;
  nome: string;
  count: number;
  activeThreshold: number | null;
}

export interface CombatUnit {
  idx: number; // índice global e estável — usado em eventos e desempates
  side: Side;
  unitId: string;
  nome: string;
  stars: number;
  maxHp: number;
  hp: number;
  shield: number;
  atk: number;
  attackSpeed: number; // já com multiplicadores de trait
  range: number;
  damageTakenMult: number;
  damageDealtMult: number;
  lifesteal: number;
  backlineSpawn: boolean;
  /** tick em que a unidade acorda; 0 = nunca dormiu (Dorminhoco, GDD v0.5) */
  sleepUntilTick: number;
  /** multiplicador de ATK/vel. aplicado ao acordar */
  wakeMult: number;
  cell: Cell; // coordenadas globais
  alive: boolean;
  targetIdx: number | null;
  nextAttackTick: number;
  nextMoveTick: number;
  // ── Habilidades (GDD §3.10.3, v0.19) ──
  /** tick até o qual está atordoada; 0 = livre. Não reduz o dano recebido. */
  stunUntilTick: number;
  /** hasteBurst ativo: multiplica ataque e movimento até hasteUntilTick */
  hasteMult: number;
  hasteUntilTick: number;
  /** critNextAttack: cargas de crítico guardadas e o multiplicador delas */
  critCharges: number;
  critMult: number;
  /** markTarget: >0 = foca o inimigo de maior ATK, com este mult. de dano */
  markMult: number;
  /** alvo escolhido pela marcação neste tick (só para aplicar markMult) */
  markedIdx: number | null;
}

export type BattleEvent =
  // fromCell (Arranhador, GDD 3.4): célula ONDE o jogador posicionou a unidade,
  // antes do teleporte para a retaguarda inimiga. `cell` é o destino (já
  // teleportado); a UI anima o salto de fromCell→cell. Ausente = não teleportou.
  | { t: number; type: 'spawn'; idx: number; side: Side; unitId: string; stars: number; cell: Cell; hp: number; shield: number; sleepUntilTick: number; fromCell?: Cell }
  | { t: number; type: 'move'; idx: number; from: Cell; to: Cell }
  // crit = o golpe consumiu uma carga de critNextAttack (a UI destaca)
  | { t: number; type: 'attack'; idx: number; target: number; dmg: number; targetHp: number; targetShield: number; crit?: true }
  | { t: number; type: 'heal'; idx: number; amount: number; hp: number }
  | { t: number; type: 'wake'; idx: number } // Dorminhoco acordou (GDD v0.5)
  // Habilidade de capstone disparou (GDD §3.10.3). `alvos` são os idx afetados;
  // o dano/cura que ela causa continua vindo em eventos 'attack'/'heal', para a
  // UI não precisar recalcular HP a partir da habilidade.
  | { t: number; type: 'ability'; idx: number; traitId: string; alvos: number[] }
  | { t: number; type: 'stun'; idx: number; until: number }
  // `cell` porque a ressurreição pode cair numa célula VIZINHA (a original pode
  // ter sido ocupada entre a morte e a drenagem) — sem ela a UI redesenharia a
  // unidade no lugar errado.
  | { t: number; type: 'revive'; idx: number; hp: number; cell: Cell }
  | { t: number; type: 'death'; idx: number; killer: number };

export interface Survivor {
  unitId: string;
  nome: string;
  stars: number;
  hp: number;
}

// ── Tipos do loop de partida (Fase 2a) ──────────────────────────────────────

// Instância de unidade que um jogador possui (banco ou campo).
// uid é único dentro da partida e estável — é como ações e UI referenciam a unidade.
export interface UnitInstance {
  uid: number;
  unitId: string;
  stars: number;
}

// Unidade posicionada no campo do jogador, em coordenadas LOCAIS (regra 6):
// row 0 = linha de frente, row rowsPerSide-1 = retaguarda.
export interface PlacedUnit {
  unit: UnitInstance;
  cell: Cell;
}

// 'battle' fica entre a resolução da rodada e o início da próxima prep: a
// batalha já foi computada (HP/eliminações valem), mas a renda e a loja nova
// ainda não entraram. É a janela em que a UI toca o playback com a loja antiga
// ainda comprável. playRound() atravessa prep→battle→prep de uma vez, então
// quem usa só playRound (CLIs, testes) nunca observa 'battle'.
export type MatchPhase = 'prep' | 'battle' | 'over';

export interface PlayerState {
  id: number;
  nome: string;
  isBot: boolean;
  hp: number;
  elixir: number;
  alive: boolean;
  bench: UnitInstance[]; // máx. config.player.benchSlots
  board: PlacedUnit[]; // máx. boardLimit(round)
  shop: (string | null)[]; // unitIds ofertados; null = slot já comprado / pool vazio
  // Cadeado da loja (GDD v0.15): travada, as ofertas persistem para a próxima
  // rodada (seguem reservadas do pool) em vez de rerolar; reroll destrava.
  shopLocked: boolean;
  // Rerolls grátis restantes na rodada (modificador Ronrom Livre, v0.16);
  // resetado no beginPrep para o valor do modificador.
  freeRerollsLeft: number;
  placement: number | null; // 1º–4º quando definido
  // Sequência atual de resultados (GDD v0.13): >0 vitórias seguidas, <0 derrotas
  // seguidas, |streak| = tamanho; empate preserva. Alimenta o bônus de renda.
  streak: number;
}

// Pareamento de uma rodada. Quando ghost=true, o jogador `a` enfrenta uma
// CÓPIA do tabuleiro de `b` (fantasma): só `a` pode perder HP nessa batalha.
// Quando wave está presente (rodada PvE, GDD v0.17), `a` enfrenta a leva de
// creeps `wave` e `b` é o sentinela CREEP.
export interface Pairing {
  a: number;
  b: number;
  ghost: boolean;
  wave?: string; // nome da leva PvE; ausente = batalha PvP
}

// Prêmio da rodada PvE (GDD v0.17): unidade dropada ao jogador `a` após a luta
// contra a leva. `kind` distingue os desfechos de grantUnit, para a UI revelar:
//   'novo'    → nova cópia 1★ no banco (uid = a instância criada)
//   'fusao'   → completou par: uma cópia existente subiu de estrela (uid = alvo)
//   'perdido' → banco cheio sem fusão: prêmio descartado (uid = null)
export interface LootDrop {
  unitId: string;
  kind: 'novo' | 'fusao' | 'perdido';
  uid: number | null;
  stars: number; // estrela resultante (1 em 'novo'/'perdido')
}

export interface PairingBattle {
  pairing: Pairing;
  result: BattleResult;
  // Dano de jogador já aplicado (0 para quem venceu; fantasma nunca recebe).
  damage: { a: number; b: number };
  // Prêmio dropado ao jogador `a` (só em rodada PvE); ausente = sem loot.
  loot?: LootDrop;
}

export interface RoundResult {
  round: number;
  battles: PairingBattle[];
  eliminated: number[]; // ids eliminados nesta rodada, do pior para o melhor placement
}

// Modificador global da partida (GDD v0.16): 1 sorteado pela seed, aplicado aos
// 4 jogadores. Cada campo numérico é um efeito opcional aplicado num hook do
// Match; ausente = sem efeito. Adicionar um modificador que combine efeitos
// existentes é só dado; um efeito-tipo novo pede código.
export interface MatchModifier {
  id: string;
  nome: string;
  desc: string;
  board?: number; // + no limite de campo
  freeRerolls?: number; // rerolls grátis por rodada
  shopSlots?: number; // + no nº de ofertas
  playerHp?: number; // + no HP inicial
  startElixir?: number; // + no elixir inicial
}

export interface MatchState {
  seed: number;
  round: number;
  phase: MatchPhase;
  players: PlayerState[];
  pool: Record<string, number>; // unitId -> cópias restantes (compartilhado)
  nextUid: number;
  history: RoundResult[];
  modifier: MatchModifier; // regra global da partida (v0.16)
}

export interface BattleResult {
  winner: Side | 'draw';
  ticks: number;
  seconds: number;
  survivors: Record<Side, Survivor[]>;
  activeTraits: Record<Side, ActiveTrait[]>;
  events: BattleEvent[];
}
