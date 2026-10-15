// ── Tela de partida ONLINE (Fase 4c). ───────────────────────────────────────
// Espelha a MatchScreen (offline), mas o estado vem do servidor autoritativo e
// as ações vão pelo fio (rm.send). Reusa os MESMOS componentes de apresentação:
// para eles, `me` é um PlayerState reconstruído da visão privada do meu assento.
// O avanço de rodada é dirigido pelas mensagens 'round'/'phase' do servidor, não
// por timer local nem por tap de "Continuar" (a MatchScreen offline segue intacta).

import { useEffect, useRef, useState } from 'react';
import { loadConfig, unitById } from '../../core/data.js';
import { computePairings, isPveRound } from '../../core/match.js';
import { resolveTraits } from '../../core/traits.js';
import type { LootDrop, PairingBattle, PlayerState, RoundResult, Side } from '../../core/types.js';
import type { PlayerView } from '../../core/view.js';
import type { CompUnit, ProfileStats } from '../../core/record.js';
import { useDnd, type DragPayload, type DropTarget } from '../dnd.js';
import { recordMatch } from '../profile.js';
import { sfx } from '../sfx.js';
import { useRemoteMatch, type ConnectIntent } from '../net/useRemoteMatch.js';
import { PlayersBar, type PlayerHud } from '../components/PlayersBar.js';
import { TraitsPanel } from '../components/TraitsPanel.js';
import { PrepBoard } from '../components/PrepBoard.js';
import { Bench } from '../components/Bench.js';
import { Shop } from '../components/Shop.js';
import { BattleView } from '../components/BattleView.js';
import { UnitChip } from '../components/UnitChip.js';
import { UnitFigure } from '../components/UnitFigure.js';
import { UnitDetails } from '../components/UnitDetails.js';
import { TraitDetails } from '../components/TraitDetails.js';
import { PlayerScout } from '../components/PlayerScout.js';
import { ProfileMilestone } from '../components/Profile.js';
import { TipCoach } from '../components/TipCoach.js';
import { ArenaBackdrop } from '../components/ArenaBackdrop.js';
import { PixelIcon } from '../components/PixelIcon.js';

interface Props {
  intent: ConnectIntent;
  onExit(): void;
}

/** Carry do jogador (maior estrela, custo desempata) para o avatar do HUD. */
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

/** Reconstrói um PlayerState a partir da visão privada do próprio assento —
 *  todos os campos privados vêm preenchidos quando self=true. */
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
 *  batalha. Mesma soma do onBattleEnded offline. */
function damageByPlayer(round: RoundResult): Record<number, number> {
  const dmg: Record<number, number> = {};
  for (const b of round.battles) {
    if (b.damage.a > 0) dmg[b.pairing.a] = (dmg[b.pairing.a] ?? 0) + b.damage.a;
    if (b.damage.b > 0 && !b.pairing.ghost) dmg[b.pairing.b] = (dmg[b.pairing.b] ?? 0) + b.damage.b;
  }
  return dmg;
}

type UiPhase = 'prep' | 'battle' | 'summary' | 'over';

/**
 * Casca: conexão, lobby e a decisão de qual dos dois está no ar.
 *
 * A partida vive num filho com `key={matchNonce}` de propósito. Ela guarda uma
 * dúzia de pedaços de estado (playback, loot, dano, comp da última prep) e, ao
 * jogar de novo NA MESMA SALA, o componente seria reaproveitado com tudo isso
 * dentro. Zerar campo a campo é a solução que esquece um: o guard `profileStats`
 * do registro de perfil, por exemplo, faria a 2ª partida não entrar no histórico.
 * Remontar não tem campo para esquecer.
 */
export function OnlineScreen({ intent, onExit }: Props) {
  const rm = useRemoteMatch(intent);
  const matchNonce = rm.lobby?.matchNonce ?? 0;
  // O servidor devolve a sala ao lobby no PRIMEIRO pedido de revanche, mas quem
  // ainda está lendo o pódio não pode ser arrancado dele: só vou para o lobby
  // quando eu mesmo peço. Zera a cada partida nova.
  const [noLobby, setNoLobby] = useState(false);
  useEffect(() => {
    setNoLobby(false);
  }, [matchNonce]);

  if (rm.status === 'error') {
    return (
      <div className="online-screen online-message">
        <p>Não deu para conectar.</p>
        <p className="online-error">{rm.error}</p>
        <button className="btn btn-battle" onClick={onExit}>Voltar</button>
      </div>
    );
  }
  if (rm.status === 'connecting' || !rm.lobby) {
    return <div className="online-screen online-message"><p>Conectando…</p></div>;
  }

  // Já joguei alguma e ainda não pedi revanche = pódio, mesmo com a sala já
  // devolvida ao lobby por outro jogador.
  const emPartida = rm.lobby.started || (matchNonce > 0 && !noLobby);
  if (!emPartida) return <Lobby rm={rm} onExit={onExit} />;
  return (
    <RemoteMatch
      key={matchNonce}
      rm={rm}
      onExit={onExit}
      onRematch={() => {
        rm.rematch();
        setNoLobby(true);
      }}
    />
  );
}

function RemoteMatch({
  rm,
  onExit,
  onRematch,
}: {
  rm: ReturnType<typeof useRemoteMatch>;
  onExit(): void;
  onRematch(): void;
}) {
  const cfg = loadConfig();
  const { view, seatId, phase, round, roundNonce, reject, rejectNonce, readyUp } = rm;

  const [ui, setUi] = useState<UiPhase>('prep');
  const [playRound, setPlayRound] = useState<RoundResult | null>(null);
  const [myBattle, setMyBattle] = useState<PairingBattle | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(cfg.prep.seconds);
  const [toast, setToast] = useState<string | null>(null);
  const [detail, setDetail] = useState<
    | { kind: 'unit'; unitId: string; stars: number }
    | { kind: 'trait'; traitId: string; count: number }
    | { kind: 'player'; playerId: number }
    | null
  >(null);
  const scout = (playerId: number) => setDetail({ kind: 'player', playerId });
  // Modificador da partida (v0.16): revelado uma vez quando a 1ª visão chega e
  // re-exibível pelo chip. O ref evita reabrir a cada nova visão do servidor.
  const [revealMod, setRevealMod] = useState(false);
  const modShownRef = useRef(false);
  // Congela o HUD no fim da batalha: enquanto toca, mostra o HP de ANTES; ao
  // terminar, o HP real cai com o "−N" voando (damageFlash). Espelha o offline.
  const [battleEnded, setBattleEnded] = useState(false);
  const [damageFlash, setDamageFlash] = useState<Record<number, number> | null>(null);
  // Juice de fusão: uid que subiu de estrela (detectado por diff entre visões).
  const [pulse, setPulse] = useState<{ uid: number; nonce: number } | null>(null);
  const prevUnitsRef = useRef<Map<number, number> | null>(null);
  // Prêmio da rodada PvE (v0.17): revelado como caixa 📦 ao fim do playback; o
  // gato "aterrissa" no banco na entrega. `delivered` esconde o chip 'novo' até lá.
  const [loot, setLoot] = useState<{ drop: LootDrop; won: boolean } | null>(null);
  const [lootDelivered, setLootDelivered] = useState(false);
  // Perfil local: agregado JÁ COM esta partida, preenchido no 'over'.
  const [profileStats, setProfileStats] = useState<ProfileStats | null>(null);
  // Tabuleiro com que entrei na última batalha. A visão chega SEMPRE pós-batalha
  // e a eliminação zera o board (match.ts), então a comp tem de ser fotografada
  // na preparação — depois não existe mais.
  const compRef = useRef<CompUnit[]>([]);
  // Como a partida acabou PARA MIM: latch na rodada que me eliminou, porque ela
  // segue sem mim e `view.round` no fim é a duração dos outros.
  const finalRef = useRef<{ rounds: number; comp: CompUnit[] } | null>(null);

  const me = view && seatId !== null ? toPlayerState(view.players[seatId]) : null;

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

  // Fase do servidor dita o resto: 'over' encerra; 'prep' abre a próxima
  // preparação (a 'battle' já foi tratada pelo efeito da rodada acima).
  useEffect(() => {
    if (!phase) return;
    if (phase.phase === 'over') setUi('over');
    else if (phase.phase === 'prep') {
      setUi('prep');
      setSecondsLeft(cfg.prep.seconds);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // Fotografia da comp durante a preparação — ver compRef.
  useEffect(() => {
    if (ui === 'prep' && me?.alive) {
      compRef.current = me.board.map((b) => ({ unitId: b.unit.unitId, stars: b.unit.stars }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui, view]);

  // Registro da partida no perfil local. Efeito próprio (e não dentro do 'over'
  // acima) porque a fase e a visão chegam pelo fio em ordem não garantida: aqui
  // ele espera a colocação existir. Idempotente pelo matchId — StrictMode dispara
  // duas vezes em dev, e uma reconexão pode reentregar a mesma visão.
  useEffect(() => {
    if (ui !== 'over' || !view || seatId === null || profileStats) return;
    const placement = view.players[seatId]?.placement;
    if (placement === null || placement === undefined) return;
    const fim = finalRef.current ?? { rounds: view.round, comp: compRef.current };
    setProfileStats(
      recordMatch({
        mode: 'online',
        seed: view.seed,
        placement,
        rounds: fim.rounds,
        modifier: view.modifier.id,
        comp: fim.comp,
      }),
    );
  }, [ui, view, seatId, profileStats]);

  // Recusa do servidor → toast.
  useEffect(() => {
    if (!reject) return;
    setToast(reject);
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [rejectNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  // Contagem visual da preparação (o servidor é a autoridade; isto é só dica).
  useEffect(() => {
    if (ui !== 'prep' || secondsLeft <= 0) return;
    const t = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [ui, secondsLeft]);

  // Modificador: revela uma vez, quando a 1ª visão com modificador não-padrão
  // chega (offline sabe disso no mount; aqui a visão é assíncrona).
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
  // sobe por fusão (compra/mergeOrSwap), então um aumento = juice + som. Offline
  // compara antes/depois na hora da ação; aqui a ação é assíncrona pelo fio.
  useEffect(() => {
    if (!view || seatId === null) return;
    const mine = view.players[seatId];
    if (!mine) return;
    const units = new Map<number, number>();
    for (const u of mine.bench ?? []) units.set(u.uid, u.stars);
    for (const b of mine.board) units.set(b.unit.uid, b.unit.stars);
    const prev = prevUnitsRef.current;
    // A fusão-loot (PvE) também sobe uma estrela, mas tem seu próprio reveal (a
    // caixa, que pulsa na entrega). Lido do round, não do estado assíncrono.
    const lootFusaoUid = round?.battles.find((b) => b.pairing.a === seatId)?.loot;
    const skipUid = lootFusaoUid?.kind === 'fusao' ? lootFusaoUid.uid : null;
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
  // esconder + pulsa). Toque ou timer chamam. (O servidor já pôs a unidade no
  // banco — a view já a tem; isto é só a coreografia.)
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

  // ── Ações (vão pelo fio) ────────────────────────────────────────────────────
  const buy = (slot: number) => {
    rm.send({ type: 'buy', slot });
    sfx.buy();
  };
  const onDrop = (p: DragPayload, t: DropTarget) => {
    if (p.kind === 'shop') {
      // Sem encadear posição: o uid da compra nasce no servidor. Arrastar da
      // loja compra (cai no banco); posicionar é um 2º gesto a partir do banco.
      buy(p.slot);
      return;
    }
    if (t.kind === 'sell') {
      rm.send({ type: 'sell', uid: p.uid });
      sfx.sell();
      return;
    }
    if (!me || phase?.phase !== 'prep') return; // tabuleiro só mexe na prep
    if (t.kind === 'cell') {
      const cur = me.board.find((b) => b.unit.uid === p.uid);
      if (cur && cur.cell.col === t.cell.col && cur.cell.row === t.cell.row) return;
      rm.send({ type: 'place', uid: p.uid, cell: t.cell });
      sfx.place();
    } else if (t.kind === 'bench') {
      if (p.from === 'board') rm.send({ type: 'bench', uid: p.uid });
    } else if (t.kind === 'unit') {
      rm.send({ type: 'mergeOrSwap', src: p.uid, dst: t.uid });
    }
  };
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

  if (!me || !view) {
    return <div className="online-screen online-message"><p>Entrando na partida…</p></div>;
  }

  const humanSide: Side = myBattle && myBattle.pairing.b === seatId ? 'B' : 'A';
  const nameOf = (id: number) => (id === seatId ? 'Você' : view.players[id]?.nome ?? `Jogador ${id + 1}`);

  // Próximo oponente (⚔️): o pareamento é puro (ids vivos + rodada), então o
  // cliente o reconstrói do mesmo jeito que o offline usa match.pairings().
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

  // Durante o playback (antes de terminar), congela o HUD no HP de ANTES da
  // rodada: HP atual + dano da rodada (a view já é pós-batalha), e quem foi
  // eliminado ainda aparece vivo. No fim, volta ao HP real + "−N".
  const liveHud = hudOf(view.players);
  const showFrozen = ui === 'battle' && !battleEnded;
  const players = showFrozen && playRound
    ? (() => {
        const dmg = damageByPlayer(playRound);
        const elim = new Set(playRound.eliminated);
        return liveHud.map((h) => ({
          ...h,
          hp: h.hp + (dmg[h.id] ?? 0),
          alive: h.alive || elim.has(h.id),
        }));
      })()
    : liveHud;

  return (
    <div className="match-screen online-screen">
      <ArenaBackdrop />

      <PlayersBar
        players={players}
        round={view.round}
        meId={seatId ?? -1}
        onSelectPlayer={scout}
        muted={sfx.muted}
        onToggleMute={() => sfx.setMuted(!sfx.muted)}
        damage={showFrozen ? null : damageFlash}
        maxHp={view.maxHp}
        nextOppId={nextOpp?.id ?? null}
        nextOppGhost={nextOpp?.ghost ?? false}
      />

      {/* modificador e traits na MESMA linha; some na batalha (ver MatchScreen) */}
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
            myBattle.pairing.wave
              ? `Você vs ${myBattle.pairing.wave}`
              : `Você vs ${nameOf(myBattle.pairing.a === seatId ? myBattle.pairing.b : myBattle.pairing.a)}${
                  myBattle.pairing.ghost ? ' 👻' : ''
                }`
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

      <Bench
        player={me}
        onDragStart={start}
        highlight={drag !== null && (drag.payload.kind === 'shop' || drag.payload.from === 'board')}
        mergeUid={mergeUid}
        draggingUid={drag?.payload.kind === 'unit' ? drag.payload.uid : null}
        pulseUid={pulse?.uid ?? null}
        hideUid={loot && loot.drop.kind === 'novo' && !lootDelivered ? loot.drop.uid : null}
      />

      {(ui === 'prep' || ui === 'battle') && (
        <Shop
          player={me}
          round={view.round}
          mode={ui === 'prep' ? 'prep' : 'battle'}
          locked={me.shopLocked}
          onToggleLock={() => rm.send({ type: 'setShopLock', locked: !me.shopLocked })}
          onReroll={() => {
            rm.send({ type: 'reroll' });
            sfx.reroll();
          }}
          onBattle={() => rm.ready()}
          readyUp={readyHud}
          secondsLeft={secondsLeft}
          onDragStart={start}
          sellDrag={drag?.payload.kind === 'unit' ? drag.payload : null}
          sellHover={drag?.target?.kind === 'sell'}
        />
      )}

      {ui === 'summary' && playRound && (
        <RemoteSummary round={playRound} nameOf={nameOf} placementOf={(id) => view.players[id]?.placement ?? null} />
      )}

      {ui === 'over' && (
        <div className="overlay">
          <div className="overlay-card">
            <h2>{view.players[seatId!]?.placement === 1 ? '🏆 Vitória!' : 'Fim de partida'}</h2>
            <ul className="summary-list">
              {[...view.players]
                .sort((a, b) => (a.placement ?? 9) - (b.placement ?? 9))
                .map((p) => (
                  <li key={p.id} className={`summary-line${p.id === seatId ? ' summary-me' : ''}`}>
                    <span>
                      {p.placement === 1 ? '👑 ' : ''}
                      {p.placement}º {p.id === seatId ? 'Você' : p.nome}
                    </span>
                  </li>
                ))}
            </ul>
            {profileStats && (
              <ProfileMilestone stats={profileStats} placement={view.players[seatId!]?.placement ?? null} />
            )}
            {(() => {
              // Quem já pediu revanche, entre os que continuam na sala. Some
              // quando estou sozinho: "1 de 1 quer jogar de novo" não informa nada.
              const naSala = rm.lobby?.seats.filter((s) => s.connected) ?? [];
              const querem = naSala.filter((s) => s.readyForNext).length;
              return naSala.length > 1 && querem > 0 ? (
                <p className="rematch-count">
                  {querem} de {naSala.length} querem jogar de novo
                </p>
              ) : null;
            })()}
            <button className="btn btn-battle" onClick={onRematch}>
              Jogar de novo
            </button>
            <button className="btn" onClick={onExit}>Sair</button>
          </div>
        </div>
      )}

      {drag && (
        <div className="drag-ghost" style={{ transform: `translate(${drag.x}px, ${drag.y}px)` }}>
          <UnitFigure unitId={drag.payload.unitId} stars={drag.payload.kind === 'unit' ? drag.payload.stars : 1} sizePx={60} still />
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
      {detail?.kind === 'player' && (() => {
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
      {lootRevealing && loot && (
        <div className="loot-reveal-backdrop" onClick={deliverLoot}>
          <div className="loot-reveal">
            <span className="loot-msg">
              {loot.won ? 'Amassou eles! Largaram essa caixa' : 'Te amassaram, mas deixaram cair a caixa'}
            </span>
            <div className="loot-stage">
              <span className="loot-box" aria-hidden="true">📦</span>
              <div className="loot-prize">
                {loot.drop.kind === 'perdido' ? (
                  <span className="loot-lost">Banco cheio — o prêmio escapou 🐾</span>
                ) : (
                  <>
                    <UnitChip unitId={loot.drop.unitId} stars={loot.drop.stars} sizePx={64} />
                    <span className="loot-name">
                      {unitById(loot.drop.unitId).nome}
                      {loot.drop.kind === 'fusao' && <span className="loot-star"> ★{loot.drop.stars}</span>}
                    </span>
                  </>
                )}
              </div>
            </div>
            <span className="loot-tap-hint">tocar para continuar</span>
          </div>
        </div>
      )}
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
      <TipCoach round={view.round} active={ui === 'prep'} />
      {toast && (
        <div className="toast" onClick={() => setToast(null)}>{toast}</div>
      )}
    </div>
  );
}

// ── Lobby (sala por código) ──────────────────────────────────────────────────
function Lobby({ rm, onExit }: { rm: ReturnType<typeof useRemoteMatch>; onExit(): void }) {
  const lobby = rm.lobby!;
  const conectados = lobby.seats.filter((s) => s.connected);
  const humans = conectados.length;
  // Host = menor assento conectado (mesma regra do servidor, em lobby.ts): quem
  // criou a sala pode ter saído, e a sala não pode ficar sem quem inicie.
  const isHost = conectados.length > 0 && rm.seatId === conectados[0].seatId;
  // Revanche: a sala já jogou. O lobby volta a ser o ponto de partida; o ✓/⏳
  // por assento mostra quem já voltou do resultado, mas nada começa sozinho —
  // quem inicia é o anfitrião (ou a sala enche com 4 humanos).
  const revanche = lobby.matchNonce > 0;
  return (
    <div className="online-screen online-lobby">
      <div className="online-card">
        <div className="ol-header">
          <span className="ol-title">{revanche ? 'Próxima partida' : 'Sala'}</span>
          <span className="lobby-count">{humans}/4</span>
        </div>

        <div className="online-code">
          <span className="online-code-label">Código</span>
          <span className="online-code-value">{lobby.code}</span>
        </div>

        <ul className="online-seats">
          {lobby.seats.map((s) => (
            <li key={s.seatId} className={`online-seat${s.seatId === rm.seatId ? ' online-seat-me' : ''}`}>
              <span className="online-seat-n">{s.seatId + 1}</span>
              <span className="online-seat-name">
                {s.seatId === rm.seatId ? 'Você' : s.connected ? s.displayName : 'aguardando…'}
              </span>
              {revanche && s.connected && (
                <span className="online-seat-ready">{s.readyForNext ? '✓' : '⏳'}</span>
              )}
            </li>
          ))}
        </ul>

        <p className="online-hint">
          {revanche
            ? isHost
              ? 'Toque em Iniciar para a próxima. Mesmo código — chame mais gente ou espere quem caiu voltar; assentos vazios viram bots.'
              : 'Aguardando o anfitrião iniciar a próxima. O código é o mesmo.'
            : humans < 4
              ? 'Compartilhe o código. Assentos vazios viram bots ao iniciar.'
              : 'Sala cheia — vai começar!'}
        </p>

        <div className="online-actions">
          {isHost && (
            <button className="btn btn-battle" onClick={() => rm.start()}>Iniciar</button>
          )}
          <button className="btn" onClick={onExit}>Sair</button>
        </div>
      </div>
    </div>
  );
}

// ── Resumo da rodada (remoto: sem Match; nomes/colocações vêm da visão) ───────
function RemoteSummary({
  round,
  nameOf,
  placementOf,
}: {
  round: RoundResult;
  nameOf: (id: number) => string;
  placementOf: (id: number) => number | null;
}) {
  return (
    <div className="overlay overlay-passive">
      <div className="overlay-card">
        <h2>Rodada {round.round}</h2>
        <ul className="summary-list">
          {round.battles.map((b, i) => {
            if (b.pairing.wave) {
              return (
                <li key={i} className="summary-line">
                  <span>{nameOf(b.pairing.a)} vs {b.pairing.wave} 🐭</span>
                  <span className="summary-result">{b.result.winner === 'A' ? 'venceu' : 'perdeu'}</span>
                </li>
              );
            }
            const winner = b.result.winner === 'draw' ? null : b.result.winner === 'A' ? b.pairing.a : b.pairing.b;
            return (
              <li key={i} className="summary-line">
                <span>
                  {nameOf(b.pairing.a)} vs {nameOf(b.pairing.b)}
                  {b.pairing.ghost ? ' 👻' : ''}
                </span>
                <span className="summary-result">{winner === null ? 'empate' : `${nameOf(winner)} venceu`}</span>
              </li>
            );
          })}
        </ul>
        {round.eliminated.length > 0 && (
          <p className="summary-elim">
            ☠ {round.eliminated.map((id) => `${nameOf(id)} (${placementOf(id)}º)`).join(', ')}
          </p>
        )}
        <p className="online-hint">próxima rodada em instantes…</p>
      </div>
    </div>
  );
}
