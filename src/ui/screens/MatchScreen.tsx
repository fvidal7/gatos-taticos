import { useEffect, useRef, useState } from 'react';
import { loadConfig, unitById } from '../../core/data.js';
import type { CompUnit, ProfileStats } from '../../core/record.js';
import { recordMatch } from '../profile.js';
import { variedBot } from '../../core/bot.js';
import { boardLimit, isPveRound } from '../../core/match.js';
import { resolveTraits } from '../../core/traits.js';
import type { Cell, LootDrop, PairingBattle, PlayerState, RoundResult, Side } from '../../core/types.js';
import { HUMAN, useMatch } from '../state/useMatch.js';
import { sfx } from '../sfx.js';
import { useDnd, type DragPayload, type DropTarget } from '../dnd.js';
import { PlayersBar, type PlayerHud } from '../components/PlayersBar.js';
import { TraitsPanel } from '../components/TraitsPanel.js';
import { PrepBoard } from '../components/PrepBoard.js';
import { Bench } from '../components/Bench.js';
import { Shop } from '../components/Shop.js';
import { BattleView } from '../components/BattleView.js';
import { RoundSummary } from '../components/RoundSummary.js';
import { UnitChip } from '../components/UnitChip.js';
import { UnitDetails } from '../components/UnitDetails.js';
import { TraitDetails } from '../components/TraitDetails.js';
import { PlayerScout } from '../components/PlayerScout.js';
import { ProfileMilestone } from '../components/Profile.js';

type UiPhase =
  | { kind: 'prep' }
  // hud/roundBefore: a barra superior enquanto a batalha corre. playRound() já
  // resolveu tudo antes do primeiro quadro tocar, então ler o estado mostraria
  // o HP final desde o início e entregaria o resultado da batalha que o jogador
  // ainda está assistindo. `ended` devolve a barra ao estado real no tick final,
  // junto com o "Vitória/Derrota" — o dano cai com o desfecho, não no clique.
  | {
      kind: 'battle';
      round: RoundResult;
      battle: PairingBattle;
      hud: PlayerHud[];
      roundBefore: number;
      ended: boolean;
    }
  | { kind: 'summary'; round: RoundResult }
  | { kind: 'over' };

/** Unidade "carry" do jogador (a que ele constrói em volta): maior estrela,
 *  custo desempata. Vira o avatar no card — scouting num relance. */
const carryOf = (p: PlayerState): string | null => {
  let best: string | null = null;
  let bestScore = -1;
  for (const b of p.board) {
    const score = b.unit.stars * 1000 + unitById(b.unit.unitId).custo;
    if (score > bestScore) {
      bestScore = score;
      best = b.unit.unitId;
    }
  }
  return best;
};

/** Instantâneo da barra superior — ver UiPhase.battle. */
const hudOf = (players: PlayerState[]): PlayerHud[] =>
  players.map((p) => ({
    id: p.id,
    nome: p.nome,
    hp: p.hp,
    alive: p.alive,
    placement: p.placement,
    streak: p.streak,
    carryUnitId: carryOf(p),
  }));

// ── Onboarding: dicas contextuais, uma por rodada, vistas só uma vez. ────────
interface Tip {
  id: string;
  round: number; // rodada MÍNIMA em que pode aparecer
  text: string;
}
const TIPS: Tip[] = [
  { id: 'buy', round: 1, text: 'Toque num gato da loja para comprar. Arraste até o campo para comprar e posicionar num gesto.' },
  { id: 'traits', round: 1, text: 'Traits ativam com gatos distintos. Toque num chip para ver o bônus.' },
  { id: 'scout', round: 2, text: 'Toque num jogador no topo para espiar o tabuleiro dele. O ⚔️ marca seu próximo oponente.' },
  { id: 'merge', round: 3, text: 'A 2ª cópia de um gato funde sozinha (★★). O selo ★↑ na loja te avisa.' },
];
const TIPS_KEY = 'gatos:tips';
function seenTips(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(TIPS_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}
function markTipSeen(id: string): void {
  try {
    const s = seenTips();
    s.add(id);
    localStorage.setItem(TIPS_KEY, JSON.stringify([...s]));
  } catch {
    // sem persistência (modo privado etc.); a dica só não repete nesta sessão
  }
}

interface Props {
  seed: number;
  onExit(): void;
}

export function MatchScreen({ seed, onExit }: Props) {
  const cfg = loadConfig();
  const { match, version, act, toast, dismissToast } = useMatch(seed);
  const me = match.player(HUMAN);
  const [ui, setUi] = useState<UiPhase>({ kind: 'prep' });
  const [secondsLeft, setSecondsLeft] = useState(cfg.prep.seconds);
  // uid da unidade que acabou de subir de estrela (juice de fusão), com nonce
  // para reagendar a limpeza mesmo em fusões repetidas na mesma unidade.
  const [pulse, setPulse] = useState<{ uid: number; nonce: number } | null>(null);
  const [detail, setDetail] = useState<
    | { kind: 'unit'; unitId: string; stars: number }
    | { kind: 'trait'; traitId: string; count: number }
    | { kind: 'player'; playerId: number }
    | null
  >(null);
  const scout = (playerId: number) => setDetail({ kind: 'player', playerId });
  const [muted, setMuted] = useState(sfx.muted);
  const toggleMute = () => {
    const m = !muted;
    sfx.setMuted(m);
    setMuted(m);
  };
  // dano sofrido por jogador na rodada, para o "−N" voar sobre o card no fim
  // da batalha (o momento emocional que só caía na barra de HP).
  const [damageFlash, setDamageFlash] = useState<Record<number, number> | null>(null);
  // novo limite de campo quando ele sobe (rodadas 3/5/7), para o banner
  const [boardUp, setBoardUp] = useState<number | null>(null);
  // prêmio da rodada PvE (v0.17): revelado ao fim do playback como uma caixa de
  // papelão. `delivered` marca quando o gato aterrissa no banco (some do overlay
  // e pulsa o chip); antes disso, o chip 'novo' fica escondido do banco.
  const [loot, setLoot] = useState<{ drop: LootDrop; won: boolean } | null>(null);
  const [lootDelivered, setLootDelivered] = useState(false);
  // modificador da partida (v0.16): revelado no início e re-exibível pelo chip
  const modifier = match.state.modifier;
  const [revealMod, setRevealMod] = useState(modifier.id !== 'padrao');
  // dica de onboarding atual (uma por rodada, some ao tocar)
  const [tip, setTip] = useState<Tip | null>(null);
  // Perfil local: agregado JÁ COM esta partida, preenchido no 'over'.
  const [profileStats, setProfileStats] = useState<ProfileStats | null>(null);
  // Como a partida acabou PARA MIM. Latch na eliminação porque ela devolve as
  // unidades ao pool e zera o board (match.ts), e porque a partida segue sem
  // mim: `match.state.round` no fim é a duração dos bots, não a minha.
  const finalRef = useRef<{ rounds: number; comp: CompUnit[] } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(dismissToast, 2500);
    return () => clearTimeout(t);
  }, [toast, dismissToast]);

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

  useEffect(() => {
    if (boardUp === null) return;
    const t = setTimeout(() => setBoardUp(null), 2600);
    return () => clearTimeout(t);
  }, [boardUp]);

  useEffect(() => {
    if (!revealMod) return;
    const t = setTimeout(() => setRevealMod(false), 3800);
    return () => clearTimeout(t);
  }, [revealMod]);

  // Entrega o prêmio: fecha o overlay da caixa e faz o gato "aterrissar" no
  // banco (para de esconder o chip + pulsa). Toque ou timer chamam.
  const deliverLoot = () => {
    if (!loot || lootDelivered) return;
    setLootDelivered(true);
    if (loot.drop.uid !== null) setPulse({ uid: loot.drop.uid, nonce: Date.now() });
  };

  // Reveal da caixa: aparece quando a batalha PvE termina. Toca o som (na hora
  // em que a caixa abre) e agenda a entrega; um toque adianta.
  const lootRevealing = ui.kind === 'battle' && ui.ended && !!loot && !lootDelivered;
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

  // Ao abrir uma prep: mostra a 1ª dica ainda não vista cuja rodada mínima já
  // passou (uma por rodada — na dispensa some, e a próxima espera a virada).
  useEffect(() => {
    if (ui.kind !== 'prep') return;
    const seen = seenTips();
    setTip(TIPS.find((t) => t.round <= match.state.round && !seen.has(t.id)) ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.kind, match.state.round]);

  const dismissTip = () => {
    if (tip) markTipSeen(tip.id);
    setTip(null);
  };

  // Fim do playback: o HP real volta à barra; aqui computamos o dano da rodada
  // (por jogador) para animá-lo sobre os cards e dar o haptic de quem apanhou.
  const onBattleEnded = () => {
    if (ui.kind !== 'battle') return;
    const dmg: Record<number, number> = {};
    for (const b of ui.round.battles) {
      if (b.damage.a > 0) dmg[b.pairing.a] = (dmg[b.pairing.a] ?? 0) + b.damage.a;
      if (b.damage.b > 0 && !b.pairing.ghost) dmg[b.pairing.b] = (dmg[b.pairing.b] ?? 0) + b.damage.b;
    }
    if (Object.keys(dmg).length > 0) setDamageFlash(dmg);
    if (dmg[HUMAN]) sfx.damage();
    setUi({ ...ui, ended: true });
  };

  // Stinger de fim de partida: fanfarra em 1º, tom de derrota caso contrário.
  // É também o único ponto de gravação do perfil: partida abandonada (fechar a
  // aba antes do fim) não vira um 4º lugar no histórico. A gravação é idempotente
  // pelo matchId — este efeito roda duas vezes em dev (StrictMode).
  useEffect(() => {
    if (ui.kind !== 'over') return;
    me.placement === 1 ? sfx.victory() : sfx.loss();
    if (me.placement === null) return;
    const fim = finalRef.current ?? {
      rounds: match.state.round,
      comp: me.board.map((b) => ({ unitId: b.unit.unitId, stars: b.unit.stars })),
    };
    setProfileStats(
      recordMatch({
        mode: 'bots',
        seed,
        placement: me.placement,
        rounds: fim.rounds,
        modifier: match.state.modifier.id,
        comp: fim.comp,
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.kind]);

  const battle = () => {
    // Antes de resolver: quando o humano é eliminado, o laço abaixo joga o resto
    // da partida de uma vez, então depois do act() nem o HP dos bots nem a
    // rodada dizem mais respeito à batalha que vai tocar.
    const hud = hudOf(match.state.players);
    const roundBefore = match.state.round;
    // Comp com que entro nesta batalha, guardada para o perfil: se eu for
    // eliminado aqui, depois do act() o board já foi devolvido ao pool.
    const compBefore = me.board.map((b) => ({ unitId: b.unit.unitId, stars: b.unit.stars }));
    let round: RoundResult | null = null;
    const ok = act(() => {
      round = match.resolveRound(variedBot); // resolve; a loja da rodada segue comprável no playback
      // humano eliminado: resolve o resto da partida instantaneamente
      // (sem playback) para fechar o pódio dos bots
      let guard = 0;
      while (!match.player(HUMAN).alive && match.state.phase === 'battle' && guard++ < 50) {
        match.beginPrep();
        match.resolveRound(variedBot);
      }
    });
    if (!ok || round === null) return;
    const r: RoundResult = round;
    if (r.eliminated.includes(HUMAN)) finalRef.current = { rounds: r.round, comp: compBefore };
    const mine = r.battles.find(
      (b) => b.pairing.a === HUMAN || (b.pairing.b === HUMAN && !b.pairing.ghost),
    );
    // prêmio da rodada PvE: guarda para revelar ao fim do playback (só em rodada
    // com loot; PvP tem mine.loot === undefined)
    setLootDelivered(false);
    setLoot(mine?.loot ? { drop: mine.loot, won: mine.result.winner === 'A' } : null);
    setUi(
      mine
        ? { kind: 'battle', round: r, battle: mine, hud, roundBefore, ended: false }
        : { kind: 'summary', round: r },
    );
  };

  // Timer da preparação (config.prep.seconds); zera → batalha automática.
  useEffect(() => {
    if (ui.kind !== 'prep' || match.state.phase === 'over') return;
    if (secondsLeft <= 0) {
      battle();
      return;
    }
    const t = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.kind, secondsLeft]);

  const continueFromSummary = () => {
    if (match.state.phase === 'over') {
      setUi({ kind: 'over' });
    } else {
      const beforeLimit = match.boardLimit;
      match.beginPrep(); // battle → prep: é aqui que a renda entra e a loja troca
      if (match.boardLimit > beforeLimit) setBoardUp(match.boardLimit); // rodadas 3/5/7
      setSecondsLeft(cfg.prep.seconds);
      setUi({ kind: 'prep' });
    }
  };

  // Roda uma ação de preparação e, se alguma unidade subiu de estrela (fusão),
  // dispara o "juice" no chip resultante. Compara as estrelas antes/depois —
  // cobre auto-fusão na compra, cascata e fusão manual por igual.
  const actWithMergeJuice = (fn: () => void): boolean => {
    const before = new Map<number, number>();
    for (const u of [...me.bench, ...me.board.map((b) => b.unit)]) before.set(u.uid, u.stars);
    const ok = act(fn);
    if (!ok) return false;
    for (const u of [...me.bench, ...me.board.map((b) => b.unit)]) {
      const prev = before.get(u.uid);
      if (prev !== undefined && u.stars > prev) {
        setPulse({ uid: u.uid, nonce: Date.now() });
        u.stars >= 3 ? sfx.merge3() : sfx.merge();
        break;
      }
    }
    return ok;
  };

  // Compra da loja — compartilhada pelo toque (sem destino) e pelo arrasto (com
  // célula). buy() já auto-funde (estilo TFT); só posiciona se a unidade
  // resultante ficou no banco — se fundiu com uma em campo, já está no lugar.
  // (o som de fusão, quando há, sai de actWithMergeJuice; aqui só o de compra)
  const buyFromShop = (slot: number, cell?: Cell) => {
    if (
      actWithMergeJuice(() => {
        const u = match.buy(HUMAN, slot);
        if (cell && match.player(HUMAN).bench.some((b) => b.uid === u.uid)) {
          match.place(HUMAN, u.uid, cell);
        }
      })
    ) {
      sfx.buy();
    }
  };

  const onDrop = (p: DragPayload, t: DropTarget) => {
    if (p.kind === 'shop') {
      buyFromShop(p.slot, t.kind === 'cell' ? t.cell : undefined);
      return;
    }
    // unidade do banco/campo
    if (t.kind === 'sell') {
      if (act(() => void match.sell(HUMAN, p.uid))) sfx.sell(); // vender vale também durante a batalha
      return;
    }
    // posicionar/fundir/rebancar mexem no tabuleiro — só na preparação, porque
    // durante o playback ele está em combate. (O core também recusa, mas aqui
    // evitamos o toast de erro.)
    if (match.state.phase !== 'prep') return;
    if (t.kind === 'cell') {
      const cur = me.board.find((b) => b.unit.uid === p.uid);
      if (cur && cur.cell.col === t.cell.col && cur.cell.row === t.cell.row) return; // soltou onde já estava
      if (act(() => match.place(HUMAN, p.uid, t.cell))) sfx.place();
    } else if (t.kind === 'bench') {
      if (p.from === 'board') act(() => match.bench(HUMAN, p.uid));
    } else if (t.kind === 'unit') {
      // sobre outra unidade: funde se der, senão troca de lugar
      actWithMergeJuice(() => match.mergeOrSwap(HUMAN, p.uid, t.uid));
    }
  };

  // Toque na loja = comprar (mesma ação do arrasto, sem destino de célula).
  // Toque no banco/campo = abrir os detalhes da unidade. Arrastar da loja segue
  // como a outra forma de comprar (e posicionar num gesto).
  const onTap = (p: DragPayload) => {
    if (p.kind === 'shop') {
      buyFromShop(p.slot);
      return;
    }
    setDetail({ kind: 'unit', unitId: p.unitId, stars: p.stars });
  };

  const openTrait = (traitId: string) => {
    const active = resolveTraits(
      me.board.map((b) => ({ unitId: b.unit.unitId, stars: b.unit.stars, cell: b.cell })),
    ).active;
    const count = active.find((t) => t.traitId === traitId)?.count ?? 0;
    setDetail({ kind: 'trait', traitId, count });
  };

  const { drag, start } = useDnd(onDrop, onTap);

  const dropCell = drag?.target?.kind === 'cell' ? drag.target.cell : null;
  const mergeUid = drag?.target?.kind === 'unit' ? drag.target.uid : null;
  const humanSide: Side = ui.kind === 'battle' && ui.battle.pairing.b === HUMAN ? 'B' : 'A';

  // Oponente da próxima batalha (pareamento determinístico). O humano é
  // participante real quando é o `a` ou o `b` de uma luta não-fantasma.
  const nextOpp = (() => {
    if (ui.kind !== 'prep' || !me.alive) return null;
    if (isPveRound(match.state.round)) return null; // rodada PvE: sem oponente-jogador
    const pr = match.pairings().find((p) => p.a === HUMAN || (p.b === HUMAN && !p.ghost));
    if (!pr) return null;
    return { id: pr.a === HUMAN ? pr.b : pr.a, ghost: pr.ghost };
  })();

  return (
    <div className="match-screen">
      {/* Identidade da arena: cena de telhado noturno atrás de tudo (z-index -1).
          Puramente decorativa — não interage com o jogo. */}
      <div className="arena-backdrop" aria-hidden="true">
        <div className="ab-moon" />
        <div className="ab-vignette" />
      </div>
      {ui.kind === 'battle' && !ui.ended ? (
        <PlayersBar players={ui.hud} round={ui.roundBefore} meId={HUMAN} onSelectPlayer={scout} muted={muted} onToggleMute={toggleMute} maxHp={match.maxHp} />
      ) : (
        <PlayersBar
          players={hudOf(match.state.players)}
          round={match.state.round}
          meId={HUMAN}
          onSelectPlayer={scout}
          muted={muted}
          onToggleMute={toggleMute}
          damage={damageFlash}
          maxHp={match.maxHp}
          nextOppId={nextOpp?.id ?? null}
          nextOppGhost={nextOpp?.ghost ?? false}
        />
      )}
      {modifier.id !== 'padrao' && (
        <button className="modifier-chip" onClick={() => setRevealMod(true)} title={modifier.desc}>
          ⚡ {modifier.nome}
        </button>
      )}
      {ui.kind === 'battle' ? (
        <BattleView
          result={ui.battle.result}
          humanSide={humanSide}
          title={
            ui.battle.pairing.wave
              ? `Você vs ${ui.battle.pairing.wave}` // rodada PvE (creeps)
              : `Você vs ${match.player(humanSide === 'A' ? ui.battle.pairing.b : ui.battle.pairing.a).nome}${
                  ui.battle.pairing.ghost ? ' 👻' : ''
                }`
          }
          onEnded={onBattleEnded}
          onDone={() => setUi({ kind: 'summary', round: ui.round })}
        />
      ) : (
        <>
          <TraitsPanel player={me} version={version} onSelectTrait={openTrait} />
          <PrepBoard
            player={me}
            boardLimit={match.boardLimit}
            onDragStart={start}
            dropCell={dropCell}
            mergeUid={mergeUid}
            draggingUid={drag?.payload.kind === 'unit' ? drag.payload.uid : null}
            pulseUid={pulse?.uid ?? null}
          />
        </>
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
      {(ui.kind === 'prep' || ui.kind === 'battle') && (
        <Shop
          player={me}
          round={match.state.round}
          mode={ui.kind === 'prep' ? 'prep' : 'battle'}
          locked={me.shopLocked}
          onToggleLock={() => act(() => match.setShopLock(HUMAN, !me.shopLocked))}
          onReroll={() => { if (act(() => match.reroll(HUMAN))) sfx.reroll(); }}
          onBattle={battle}
          secondsLeft={secondsLeft}
          onDragStart={start}
          sellDrag={drag?.payload.kind === 'unit' ? drag.payload : null}
          sellHover={drag?.target?.kind === 'sell'}
        />
      )}
      {ui.kind === 'summary' && (
        <RoundSummary round={ui.round} match={match} onContinue={continueFromSummary} />
      )}
      {ui.kind === 'over' && (
        <div className="overlay">
          <div className="overlay-card">
            <h2>{me.placement === 1 ? '🏆 Vitória!' : 'Fim de partida'}</h2>
            <ul className="summary-list">
              {[...match.state.players]
                .sort((a, b) => (a.placement ?? 9) - (b.placement ?? 9))
                .map((p) => (
                  <li
                    key={p.id}
                    className={`summary-line${p.id === HUMAN ? ' summary-me' : ''}`}
                  >
                    <span>
                      {p.placement === 1 ? '👑 ' : ''}
                      {p.placement}º {p.id === HUMAN ? 'Você' : p.nome}
                    </span>
                  </li>
                ))}
            </ul>
            {profileStats && <ProfileMilestone stats={profileStats} placement={me.placement} />}
            <button className="btn btn-battle" onClick={onExit}>
              Jogar de novo
            </button>
          </div>
        </div>
      )}
      {drag && (
        <div className="drag-ghost" style={{ transform: `translate(${drag.x}px, ${drag.y}px)` }}>
          <UnitChip
            unitId={drag.payload.unitId}
            stars={drag.payload.kind === 'unit' ? drag.payload.stars : 1}
            sizePx={56}
          />
        </div>
      )}
      {detail?.kind === 'unit' && (
        <UnitDetails
          unitId={detail.unitId}
          stars={detail.stars}
          poolLeft={match.state.pool[detail.unitId]}
          onClose={() => setDetail(null)}
        />
      )}
      {detail?.kind === 'trait' && (
        <TraitDetails traitId={detail.traitId} count={detail.count} onClose={() => setDetail(null)} />
      )}
      {detail?.kind === 'player' && (() => {
        const p = match.player(detail.playerId);
        return (
          <PlayerScout
            nome={p.nome}
            board={p.board}
            hp={p.hp}
            alive={p.alive}
            placement={p.placement}
            maxHp={match.maxHp}
            isMe={detail.playerId === HUMAN}
            onClose={() => setDetail(null)}
          />
        );
      })()}
      {boardUp !== null && (
        <div className="board-up-banner">⬆ Campo aumentou para {boardUp}!</div>
      )}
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
      {revealMod && modifier.id !== 'padrao' && (
        <div className="modifier-reveal" onClick={() => setRevealMod(false)}>
          <span className="modifier-reveal-tag">Modificador da partida</span>
          <span className="modifier-reveal-name">⚡ {modifier.nome}</span>
          <span className="modifier-reveal-desc">{modifier.desc}</span>
        </div>
      )}
      {ui.kind === 'prep' && tip && (
        <div className="tip-coach" onClick={dismissTip}>
          <span className="tip-icon">💡</span>
          <span className="tip-text">{tip.text}</span>
          <span className="tip-dismiss">Entendi</span>
        </div>
      )}
      {toast && (
        <div className="toast" onClick={dismissToast}>
          {toast}
        </div>
      )}
    </div>
  );
}
