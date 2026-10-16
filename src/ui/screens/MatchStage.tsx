// ── A tela de partida — UMA para os dois modos. ─────────────────────────────
// Consome um MatchFeed (state/feed.ts): o offline (useLocalMatch) e o online
// (useRemoteMatch, adaptado em OnlineScreen) entregam visão, rodada e fase do
// mesmo jeito, e as ações saem pelo mesmo MatchAction. Tudo o que é tela mora
// aqui uma vez só: playback, HUD congelado, dano voando, fusão, prêmio PvE,
// modificador, fichas, dicas, toast, perfil.
//
// O avanço de rodada é dirigido pelas FASES do feed (no online, mensagens do
// servidor; no offline, o servidor de bolso). A única diferença de ritmo é o
// resumo: com `feed.advance`, ele tem "Continuar"; sem, o servidor avança.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { loadConfig, unitById } from '../../core/data.js';
import { computePairings, isPveRound } from '../../core/match.js';
import { resolveTraits } from '../../core/traits.js';
import type { Cell, LootDrop, PairingBattle, PlayerState, RoundResult, Side } from '../../core/types.js';
import type { PlayerView } from '../../core/view.js';
import type { CompUnit, ProfileStats } from '../../core/record.js';
import type { MatchFeed } from '../state/feed.js';
import { useDnd, type DragPayload, type DropTarget } from '../dnd.js';
import { recordMatch } from '../profile.js';
import { sfx } from '../sfx.js';
import { PlayersBar, type PlayerHud } from '../components/PlayersBar.js';
import { TraitsPanel } from '../components/TraitsPanel.js';
import { PrepBoard } from '../components/PrepBoard.js';
import { Bench } from '../components/Bench.js';
import { Shop } from '../components/Shop.js';
import { BattleView } from '../components/BattleView.js';
import { RoundSummary } from '../components/RoundSummary.js';
import { Podium } from '../components/Podium.js';
import { LootReveal } from '../components/LootReveal.js';
import { UnitFigure } from '../components/UnitFigure.js';
import { UnitDetails } from '../components/UnitDetails.js';
import { TraitDetails } from '../components/TraitDetails.js';
import { PlayerScout } from '../components/PlayerScout.js';
import { TipCoach } from '../components/TipCoach.js';
import { ArenaBackdrop } from '../components/ArenaBackdrop.js';
import { PixelIcon } from '../components/PixelIcon.js';

interface Props {
  feed: MatchFeed;
  onExit(): void;
  /** ações do pódio: offline "Jogar de novo"; online, revanche e sair */
  podiumActions: ReactNode;
  /** o que mostrar enquanto a 1ª visão não chegou (online) */
  waiting?: ReactNode;
  /** classe extra na raiz (o online tem ajustes próprios de CSS) */
  className?: string;
}

/** Carry do jogador (maior estrela, custo desempata) para o avatar do HUD —
 *  scouting num relance. */
function carryOf(board: PlayerView['board']): string | null {
  let best: string | null = null;
  let score = -1;
  for (const b of board) {
    const s = b.unit.stars * 1000 + unitById(b.unit.unitId).custo;
    if (s > score) {
      score = s;
      best = b.unit.unitId;
    }
  }
  return best;
}

/** Reconstrói um PlayerState da visão do próprio assento — os campos privados
 *  vêm preenchidos quando self=true. É o que os componentes de partida leem. */
function toPlayerState(pv: PlayerView): PlayerState {
  return {
    id: pv.id,
    nome: pv.nome,
    isBot: pv.isBot,
    hp: pv.hp,
    elixir: pv.elixir ?? 0,
    alive: pv.alive,
    bench: pv.bench ?? [],
    board: pv.board,
    shop: pv.shop ?? [],
    shopLocked: pv.shopLocked ?? false,
    freeRerollsLeft: pv.freeRerollsLeft ?? 0,
    placement: pv.placement,
    streak: pv.streak,
  };
}

const hudOf = (players: PlayerView[]): PlayerHud[] =>
  players.map((p) => ({
    id: p.id,
    nome: p.nome,
    hp: p.hp,
    alive: p.alive,
    placement: p.placement,
    streak: p.streak,
    carryUnitId: carryOf(p.board),
  }));

/** Dano sofrido por jogador na rodada (fantasma não recebe) — o "−N" do fim da
 *  batalha e o HP "de antes" do HUD congelado. */
function damageByPlayer(round: RoundResult): Record<number, number> {
  const dmg: Record<number, number> = {};
  for (const b of round.battles) {
    if (b.damage.a > 0) dmg[b.pairing.a] = (dmg[b.pairing.a] ?? 0) + b.damage.a;
    if (b.damage.b > 0 && !b.pairing.ghost) dmg[b.pairing.b] = (dmg[b.pairing.b] ?? 0) + b.damage.b;
  }
  return dmg;
}

type UiPhase = 'prep' | 'battle' | 'summary' | 'over';

type Detail =
  | { kind: 'unit'; unitId: string; stars: number }
  | { kind: 'trait'; traitId: string; count: number }
  | { kind: 'player'; playerId: number };

export function MatchStage({ feed, onExit, podiumActions, waiting, className }: Props) {
  const cfg = loadConfig();
  const { view, meId: seatId, phase, round, roundNonce, notice, noticeNonce, readyUp } = feed;

  const [ui, setUi] = useState<UiPhase>('prep');
  // rodada em playback e a MINHA batalha nela (null = não lutei: vai ao resumo)
  const [playRound, setPlayRound] = useState<RoundResult | null>(null);
  const [myBattle, setMyBattle] = useState<PairingBattle | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const scout = (playerId: number) => setDetail({ kind: 'player', playerId });
  const [muted, setMuted] = useState(sfx.muted);
  const toggleMute = () => {
    const m = !muted;
    sfx.setMuted(m);
    setMuted(m);
  };
  // Modificador da partida (v0.16): revelado uma vez quando a 1ª visão chega e
  // re-exibível pelo chip. O ref evita reabrir a cada nova visão.
  const [revealMod, setRevealMod] = useState(false);
  const modShownRef = useRef(false);
  // Enquanto a batalha toca, o HUD mostra o HP de ANTES (a visão já é
  // pós-batalha e entregaria o resultado); ao terminar, o HP real cai com o
  // "−N" voando sobre os cards.
  const [battleEnded, setBattleEnded] = useState(false);
  const [damageFlash, setDamageFlash] = useState<Record<number, number> | null>(null);
  // Juice de fusão: uid que subiu de estrela (diff entre visões), com nonce
  // para reagendar a limpeza mesmo em fusões repetidas na mesma unidade.
  const [pulse, setPulse] = useState<{ uid: number; nonce: number } | null>(null);
  const prevUnitsRef = useRef<Map<number, number> | null>(null);
  // Prêmio da rodada PvE (v0.17): revelado na caixa de papelão ao fim do
  // playback; o gato "aterrissa" no banco na entrega. Até lá o 'novo' fica
  // escondido do banco.
  const [loot, setLoot] = useState<{ drop: LootDrop; won: boolean } | null>(null);
  const [lootDelivered, setLootDelivered] = useState(false);
  // Perfil local: agregado JÁ COM esta partida, preenchido no 'over'.
  const [profileStats, setProfileStats] = useState<ProfileStats | null>(null);
  // Tabuleiro com que entrei na última batalha. A visão da rodada já é
  // pós-batalha e a eliminação zera o board (match.ts), então a comp é
  // fotografada na preparação — depois não existe mais.
  const compRef = useRef<CompUnit[]>([]);
  // Como a partida acabou PARA MIM: latch na rodada que me eliminou, porque ela
  // segue sem mim e a rodada final é a duração dos outros.
  const finalRef = useRef<{ rounds: number; comp: CompUnit[] } | null>(null);
  // A barra superior como estava na preparação desta rodada: é o que ela mostra
  // durante o playback. A visão da rodada já é pós-batalha — HP, sequência e o
  // tabuleiro (avatar) do eliminado entregariam o resultado antes da hora.
  const prepHudRef = useRef<{ round: number; hud: PlayerHud[] } | null>(null);
  // relógio da contagem da preparação (re-render a cada virada de segundo)
  const [now, setNow] = useState(() => Date.now());

  const me = useMemo(
    () => (view && seatId !== null && view.players[seatId] ? toPlayerState(view.players[seatId]) : null),
    [view, seatId],
  );

  // Nova rodada resolvida → toca a MINHA batalha (ou vai direto ao resumo).
  useEffect(() => {
    if (!round || roundNonce === 0 || seatId === null) return;
    setPlayRound(round);
    if (round.eliminated.includes(seatId)) {
      finalRef.current = { rounds: round.round, comp: compRef.current };
    }
    const mine = round.battles.find(
      (b) => b.pairing.a === seatId || (b.pairing.b === seatId && !b.pairing.ghost),
    );
    setMyBattle(mine ?? null);
    setBattleEnded(false);
    setDamageFlash(null);
    // prêmio PvE: guarda para revelar ao fim do playback (PvP tem loot undefined)
    setLootDelivered(false);
    setLoot(mine?.loot ? { drop: mine.loot, won: mine.result.winner === 'A' } : null);
    setUi(mine ? 'battle' : 'summary');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundNonce]);

  // A fase dita o resto: 'over' encerra; 'prep' abre a próxima preparação (a
  // 'battle' já foi tratada pelo efeito da rodada acima).
  useEffect(() => {
    if (!phase) return;
    if (phase.phase === 'over') setUi('over');
    else if (phase.phase === 'prep') setUi('prep');
  }, [phase]);

  // Fotografias da preparação — ver compRef e prepHudRef.
  useEffect(() => {
    if (ui === 'prep' && me?.alive) {
      compRef.current = me.board.map((b) => ({ unitId: b.unit.unitId, stars: b.unit.stars }));
    }
  }, [ui, me]);
  useEffect(() => {
    if (view?.phase === 'prep') prepHudRef.current = { round: view.round, hud: hudOf(view.players) };
  }, [view]);

  // Fim de partida: o stinger (fanfarra em 1º, tom de derrota no resto) e a
  // gravação no perfil local — o único ponto de gravação: partida abandonada
  // (fechar a aba antes do fim) não vira um 4º lugar no histórico. Espera a
  // colocação existir (no online, fase e visão chegam pelo fio em ordem não
  // garantida). Idempotente pelo matchId: o StrictMode dispara duas vezes em dev
  // e uma reconexão pode reentregar a mesma visão.
  useEffect(() => {
    if (ui !== 'over' || !view || seatId === null || profileStats) return;
    const placement = view.players[seatId]?.placement;
    if (placement === null || placement === undefined) return;
    placement === 1 ? sfx.victory() : sfx.loss();
    const fim = finalRef.current ?? { rounds: view.round, comp: compRef.current };
    setProfileStats(
      recordMatch({
        mode: feed.mode,
        seed: view.seed,
        placement,
        rounds: fim.rounds,
        modifier: view.modifier.id,
        comp: fim.comp,
      }),
    );
  }, [ui, view, seatId, profileStats, feed.mode]);

  // Recusa ou aviso do core → toast.
  useEffect(() => {
    if (!notice || noticeNonce === 0) return;
    setToast(notice);
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [noticeNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  // Contagem da preparação: re-renderiza na virada de cada segundo do prazo (o
  // prazo é do feed — no online, o servidor é a autoridade e isto é só dica).
  const endsAt = phase?.phase === 'prep' ? phase.endsAt : null;
  useEffect(() => {
    if (ui !== 'prep' || endsAt === null) return;
    const left = endsAt - Date.now();
    if (left <= 0) return;
    const t = setTimeout(() => setNow(Date.now()), (left % 1000) + 15);
    return () => clearTimeout(t);
  }, [ui, endsAt, now]);
  // lido do relógio na hora (o `now` só agenda o re-render): numa prep nova o
  // `now` guardado é da anterior e faria a contagem começar acima do prazo
  const secondsLeft =
    endsAt === null
      ? cfg.prep.seconds
      : Math.min(cfg.prep.seconds, Math.max(0, Math.ceil((endsAt - Math.max(now, Date.now())) / 1000)));

  // Modificador: revela uma vez, quando a 1ª visão com modificador não-padrão
  // chega (no online a visão é assíncrona).
  useEffect(() => {
    const mod = view?.modifier;
    if (mod && mod.id !== 'padrao' && !modShownRef.current) {
      modShownRef.current = true;
      setRevealMod(true);
    }
  }, [view]);

  useEffect(() => {
    if (!revealMod) return;
    const t = setTimeout(() => setRevealMod(false), 3800);
    return () => clearTimeout(t);
  }, [revealMod]);

  // Fusão: compara os meus uid→estrela entre visões consecutivas. Estrela só
  // sobe por fusão (compra, mergeOrSwap, prêmio), então um aumento = juice +
  // som. Vale igual para a ação local e para a que volta pelo fio.
  useEffect(() => {
    if (!view || seatId === null) return;
    const mine = view.players[seatId];
    if (!mine) return;
    const units = new Map<number, number>();
    for (const u of mine.bench ?? []) units.set(u.uid, u.stars);
    for (const b of mine.board) units.set(b.unit.uid, b.unit.stars);
    const prev = prevUnitsRef.current;
    // A fusão-prêmio (PvE) também sobe uma estrela, mas tem seu próprio reveal
    // (a caixa, que pulsa na entrega). Lido da rodada, não do estado.
    const lootFusao = round?.battles.find((b) => b.pairing.a === seatId)?.loot;
    const skipUid = lootFusao?.kind === 'fusao' ? lootFusao.uid : null;
    if (prev) {
      for (const [uid, stars] of units) {
        if (uid === skipUid) continue;
        const before = prev.get(uid);
        if (before !== undefined && stars > before) {
          setPulse({ uid, nonce: Date.now() });
          stars >= 3 ? sfx.merge3() : sfx.merge();
          break;
        }
      }
    }
    prevUnitsRef.current = units;
  }, [view, seatId, round]);

  useEffect(() => {
    if (!pulse) return;
    const t = setTimeout(() => setPulse(null), 600);
    return () => clearTimeout(t);
  }, [pulse]);

  useEffect(() => {
    if (!damageFlash) return;
    const t = setTimeout(() => setDamageFlash(null), 1600);
    return () => clearTimeout(t);
  }, [damageFlash]);

  // Entrega o prêmio: fecha a caixa e faz o gato "aterrissar" no banco (para de
  // esconder + pulsa). Toque ou timer chamam. (A unidade já está no banco — a
  // visão já a tem; isto é só a coreografia.)
  const deliverLoot = () => {
    if (!loot || lootDelivered) return;
    setLootDelivered(true);
    if (loot.drop.uid !== null) setPulse({ uid: loot.drop.uid, nonce: Date.now() });
  };

  // Reveal da caixa: aparece quando a batalha PvE termina. Som quando abre +
  // entrega agendada; um toque adianta.
  const lootRevealing = ui === 'battle' && battleEnded && !!loot && !lootDelivered;
  useEffect(() => {
    if (!lootRevealing) return;
    const s = setTimeout(() => sfx.loot(), 550);
    const d = setTimeout(() => deliverLoot(), 3200);
    return () => {
      clearTimeout(s);
      clearTimeout(d);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lootRevealing]);

  // ── Ações (mesmo MatchAction nos dois modos) ──────────────────────────────
  // Compra da loja — toque (sem destino) ou arrasto até uma casa (compra e
  // posiciona numa ação só). O som de fusão, quando há, sai do diff de visões.
  const buy = (slot: number, cell?: Cell) => {
    if (feed.send(cell ? { type: 'buyAndPlace', slot, cell } : { type: 'buy', slot })) sfx.buy();
  };
  const onDrop = (p: DragPayload, t: DropTarget) => {
    if (p.kind === 'shop') {
      buy(p.slot, t.kind === 'cell' ? t.cell : undefined);
      return;
    }
    if (t.kind === 'sell') {
      if (feed.send({ type: 'sell', uid: p.uid })) sfx.sell(); // vender vale também na batalha
      return;
    }
    // posicionar/fundir/rebancar mexem no tabuleiro — só na preparação, porque
    // no playback ele está em combate. (O core também recusa; aqui evitamos o
    // toast de erro.)
    if (!me || view?.phase !== 'prep') return;
    if (t.kind === 'cell') {
      const cur = me.board.find((b) => b.unit.uid === p.uid);
      if (cur && cur.cell.col === t.cell.col && cur.cell.row === t.cell.row) return; // soltou onde já estava
      if (feed.send({ type: 'place', uid: p.uid, cell: t.cell })) sfx.place();
    } else if (t.kind === 'bench') {
      if (p.from === 'board') feed.send({ type: 'bench', uid: p.uid });
    } else if (t.kind === 'unit') {
      // sobre outra unidade: funde se der, senão troca de lugar
      feed.send({ type: 'mergeOrSwap', src: p.uid, dst: t.uid });
    }
  };
  // Toque na loja = comprar; toque no banco/campo = detalhes da unidade.
  const onTap = (p: DragPayload) => {
    if (p.kind === 'shop') {
      buy(p.slot);
      return;
    }
    setDetail({ kind: 'unit', unitId: p.unitId, stars: p.stars });
  };
  const { drag, start } = useDnd(onDrop, onTap);

  const openTrait = (traitId: string) => {
    if (!me) return;
    const active = resolveTraits(
      me.board.map((b) => ({ unitId: b.unit.unitId, stars: b.unit.stars, cell: b.cell })),
    ).active;
    setDetail({ kind: 'trait', traitId, count: active.find((tr) => tr.traitId === traitId)?.count ?? 0 });
  };

  const dropCell = drag?.target?.kind === 'cell' ? drag.target.cell : null;
  const mergeUid = drag?.target?.kind === 'unit' ? drag.target.uid : null;

  if (!me || !view) return <>{waiting ?? null}</>;

  const humanSide: Side = myBattle && myBattle.pairing.b === seatId ? 'B' : 'A';
  const nameOf = (id: number) => (id === seatId ? 'Você' : view.players[id]?.nome ?? `Jogador ${id + 1}`);

  // Próximo oponente: o pareamento é puro (ids vivos + rodada), então sai da
  // visão do mesmo jeito nos dois modos.
  const nextOpp = (() => {
    if (ui !== 'prep' || !me.alive || isPveRound(view.round)) return null;
    const aliveIds = view.players.filter((p) => p.alive).map((p) => p.id);
    const pr = computePairings(aliveIds, view.round).find(
      (p) => p.a === seatId || (p.b === seatId && !p.ghost),
    );
    if (!pr) return null;
    return { id: pr.a === seatId ? pr.b : pr.a, ghost: pr.ghost };
  })();

  // Ready-up: só aparece com 2+ humanos esperados. Com um humano só (o resto
  // bots), apertar Batalhar resolve a rodada no mesmo instante — "1/1" seria um
  // ruído que pisca. O numerador já vem filtrado pelos esperados (Arena).
  const readyHud =
    readyUp && readyUp.humans.length >= 2
      ? {
          count: readyUp.ready.length,
          total: readyUp.humans.length,
          mine: seatId !== null && readyUp.ready.includes(seatId),
        }
      : null;

  // Durante o playback (antes de terminar), o HUD fica como estava na
  // preparação desta rodada. Sem a fotografia (reconexão no meio da batalha),
  // reconstrói: HP atual + dano da rodada, e o eliminado ainda vivo. No fim,
  // volta ao HP real + "−N".
  const liveHud = hudOf(view.players);
  const showFrozen = ui === 'battle' && !battleEnded;
  const frozenHud = (): PlayerHud[] => {
    const snap = prepHudRef.current;
    if (playRound && snap?.round === playRound.round) return snap.hud;
    const dmg = playRound ? damageByPlayer(playRound) : {};
    const elim = new Set(playRound?.eliminated ?? []);
    return liveHud.map((h) => ({ ...h, hp: h.hp + (dmg[h.id] ?? 0), alive: h.alive || elim.has(h.id) }));
  };
  const players = showFrozen ? frozenHud() : liveHud;

  // Eliminado com a partida ainda rolando (só no online: o offline fecha o
  // pódio de uma vez). Banco e loja não servem mais; fica um aviso.
  const spectating = ui === 'prep' && !me.alive;

  return (
    <div className={`match-screen${className ? ` ${className}` : ''}`}>
      {/* o quintal, atrás de tudo — puramente decorativo */}
      <ArenaBackdrop />

      <PlayersBar
        players={players}
        round={view.round}
        meId={seatId ?? -1}
        onSelectPlayer={scout}
        muted={muted}
        onToggleMute={toggleMute}
        damage={showFrozen ? null : damageFlash}
        maxHp={view.maxHp}
        nextOppId={nextOpp?.id ?? null}
        nextOppGhost={nextOpp?.ghost ?? false}
      />

      {/* modificador e traits na MESMA linha: o chip sozinho comia uma linha
          inteira, e em tela baixa cada linha é tabuleiro a menos. Na batalha a
          linha some — o modificador já foi revelado, e o tabuleiro de 8
          fileiras precisa da altura. */}
      {!(ui === 'battle' && myBattle) && (
        <div className="hud-row">
          {view.modifier.id !== 'padrao' && (
            <button className="modifier-chip" onClick={() => setRevealMod(true)} title={view.modifier.desc}>
              <PixelIcon name="bolt" size={18} />
              {view.modifier.nome}
            </button>
          )}
          <TraitsPanel player={me} version={roundNonce} onSelectTrait={openTrait} />
        </div>
      )}

      {ui === 'battle' && myBattle ? (
        <BattleView
          result={myBattle.result}
          humanSide={humanSide}
          title={
            myBattle.pairing.wave ? (
              `Você vs ${myBattle.pairing.wave}` // rodada PvE (creeps)
            ) : (
              <>
                Você vs {nameOf(myBattle.pairing.a === seatId ? myBattle.pairing.b : myBattle.pairing.a)}
                {myBattle.pairing.ghost && <PixelIcon name="ghost" size={18} title="fantasma: não leva dano" />}
              </>
            )
          }
          onEnded={() => {
            if (playRound) {
              const dmg = damageByPlayer(playRound);
              if (Object.keys(dmg).length > 0) setDamageFlash(dmg);
              if (seatId !== null && dmg[seatId]) sfx.damage();
            }
            setBattleEnded(true);
          }}
          onDone={() => setUi('summary')}
          deadline={phase?.phase === 'battle' ? (phase.replayEndsAt ?? null) : null}
        />
      ) : (
        <PrepBoard
          player={me}
          boardLimit={view.boardLimit}
          onDragStart={start}
          dropCell={dropCell}
          mergeUid={mergeUid}
          draggingUid={drag?.payload.kind === 'unit' ? drag.payload.uid : null}
          pulseUid={pulse?.uid ?? null}
        />
      )}

      {!spectating && (
        <Bench
          player={me}
          onDragStart={start}
          highlight={drag !== null && (drag.payload.kind === 'shop' || drag.payload.from === 'board')}
          mergeUid={mergeUid}
          draggingUid={drag?.payload.kind === 'unit' ? drag.payload.uid : null}
          pulseUid={pulse?.uid ?? null}
          hideUid={loot && loot.drop.kind === 'novo' && !lootDelivered ? loot.drop.uid : null}
        />
      )}

      {(ui === 'prep' || ui === 'battle') && !spectating && (
        <Shop
          player={me}
          round={view.round}
          mode={ui === 'prep' ? 'prep' : 'battle'}
          locked={me.shopLocked}
          onToggleLock={() => feed.send({ type: 'setShopLock', locked: !me.shopLocked })}
          onReroll={() => {
            if (feed.send({ type: 'reroll' })) sfx.reroll();
          }}
          onBattle={feed.ready}
          readyUp={readyHud}
          secondsLeft={secondsLeft}
          onDragStart={start}
          sellDrag={drag?.payload.kind === 'unit' ? drag.payload : null}
          sellHover={drag?.target?.kind === 'sell'}
        />
      )}

      {spectating && (
        <div className="spectate-card">
          <p className="spectate-title">Você ficou em {me.placement}º</p>
          <p className="spectate-text">A partida segue entre os outros. O pódio aparece no fim.</p>
          <button className="btn" onClick={onExit}>
            Sair
          </button>
        </div>
      )}

      {ui === 'summary' && playRound && (
        <RoundSummary
          round={playRound}
          meId={seatId ?? -1}
          nameOf={nameOf}
          placementOf={(id) => view.players[id]?.placement ?? null}
          onContinue={feed.advance}
        />
      )}

      {ui === 'over' && (
        <Podium
          rows={view.players.map((p) => ({ id: p.id, nome: p.nome, placement: p.placement, me: p.id === seatId }))}
          myPlacement={me.placement}
          stats={profileStats}
        >
          {podiumActions}
        </Podium>
      )}

      {drag && (
        <div className="drag-ghost" style={{ transform: `translate(${drag.x}px, ${drag.y}px)` }}>
          <UnitFigure
            unitId={drag.payload.unitId}
            stars={drag.payload.kind === 'unit' ? drag.payload.stars : 1}
            sizePx={60}
            still
          />
        </div>
      )}
      {detail?.kind === 'unit' && (
        <UnitDetails
          unitId={detail.unitId}
          stars={detail.stars}
          poolLeft={view.pool[detail.unitId]}
          onClose={() => setDetail(null)}
        />
      )}
      {detail?.kind === 'trait' && (
        <TraitDetails traitId={detail.traitId} count={detail.count} onClose={() => setDetail(null)} />
      )}
      {detail?.kind === 'player' &&
        (() => {
          const pv = view.players[detail.playerId];
          if (!pv) return null;
          return (
            <PlayerScout
              nome={pv.nome}
              board={pv.board}
              hp={pv.hp}
              alive={pv.alive}
              placement={pv.placement}
              maxHp={view.maxHp}
              isMe={pv.id === seatId}
              onClose={() => setDetail(null)}
            />
          );
        })()}
      {lootRevealing && loot && <LootReveal drop={loot.drop} won={loot.won} onDeliver={deliverLoot} />}
      {revealMod && view.modifier.id !== 'padrao' && (
        <div className="modifier-reveal" onClick={() => setRevealMod(false)}>
          <span className="modifier-reveal-tag">Modificador da partida</span>
          <span className="modifier-reveal-name">
            <PixelIcon name="bolt" size={27} />
            {view.modifier.nome}
          </span>
          <span className="modifier-reveal-desc">{view.modifier.desc}</span>
        </div>
      )}
      <TipCoach round={view.round} active={ui === 'prep' && me.alive} />
      {toast && (
        <div className="toast" onClick={() => setToast(null)}>
          {toast}
        </div>
      )}
    </div>
  );
}
