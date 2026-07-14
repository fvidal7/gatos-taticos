import { useEffect, useState } from 'react';
import { loadConfig } from '../../core/data.js';
import { variedBot } from '../../core/bot.js';
import { resolveTraits } from '../../core/traits.js';
import type { PairingBattle, RoundResult, Side } from '../../core/types.js';
import { HUMAN, useMatch } from '../state/useMatch.js';
import { useDnd, type DragPayload, type DropTarget } from '../dnd.js';
import { PlayersBar } from '../components/PlayersBar.js';
import { TraitsPanel } from '../components/TraitsPanel.js';
import { PrepBoard } from '../components/PrepBoard.js';
import { Bench } from '../components/Bench.js';
import { Shop } from '../components/Shop.js';
import { BattleView } from '../components/BattleView.js';
import { RoundSummary } from '../components/RoundSummary.js';
import { UnitChip } from '../components/UnitChip.js';
import { UnitDetails } from '../components/UnitDetails.js';
import { TraitDetails } from '../components/TraitDetails.js';

type UiPhase =
  | { kind: 'prep' }
  | { kind: 'battle'; round: RoundResult; battle: PairingBattle }
  | { kind: 'summary'; round: RoundResult }
  | { kind: 'over' };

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
  const [detail, setDetail] = useState<
    | { kind: 'unit'; unitId: string; stars: number }
    | { kind: 'trait'; traitId: string; count: number }
    | null
  >(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(dismissToast, 2500);
    return () => clearTimeout(t);
  }, [toast, dismissToast]);

  const battle = () => {
    let round: RoundResult | null = null;
    const ok = act(() => {
      round = match.playRound(variedBot);
      // humano eliminado: resolve o resto da partida instantaneamente
      // (sem playback) para fechar o pódio dos bots
      let guard = 0;
      while (!match.player(HUMAN).alive && match.state.phase === 'prep' && guard++ < 50) {
        match.playRound(variedBot);
      }
    });
    if (!ok || round === null) return;
    const r: RoundResult = round;
    const mine = r.battles.find(
      (b) => b.pairing.a === HUMAN || (b.pairing.b === HUMAN && !b.pairing.ghost),
    );
    setUi(mine ? { kind: 'battle', round: r, battle: mine } : { kind: 'summary', round: r });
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
      setSecondsLeft(cfg.prep.seconds);
      setUi({ kind: 'prep' });
    }
  };

  const onDrop = (p: DragPayload, t: DropTarget) => {
    if (p.kind === 'shop') {
      // loja → banco/campo compra; sobre cópia idêntica compra e funde
      if (t.kind === 'bench') act(() => void match.buy(HUMAN, p.slot));
      else if (t.kind === 'cell')
        act(() => {
          const u = match.buy(HUMAN, p.slot);
          match.place(HUMAN, u.uid, t.cell);
        });
      else if (t.kind === 'unit')
        act(() => {
          const u = match.buy(HUMAN, p.slot);
          match.merge(HUMAN, u.uid, t.uid);
        });
      return;
    }
    // unidade do banco/campo
    if (t.kind === 'cell') {
      const cur = me.board.find((b) => b.unit.uid === p.uid);
      if (cur && cur.cell.col === t.cell.col && cur.cell.row === t.cell.row) return; // soltou onde já estava
      act(() => match.place(HUMAN, p.uid, t.cell));
    } else if (t.kind === 'bench') {
      if (p.from === 'board') act(() => match.bench(HUMAN, p.uid));
    } else if (t.kind === 'unit') {
      act(() => void match.merge(HUMAN, p.uid, t.uid));
    } else if (t.kind === 'sell') {
      act(() => void match.sell(HUMAN, p.uid));
    }
  };

  const onTap = (p: DragPayload) => {
    setDetail({ kind: 'unit', unitId: p.unitId, stars: p.kind === 'unit' ? p.stars : 1 });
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

  return (
    <div className="match-screen">
      <PlayersBar players={match.state.players} round={match.state.round} />
      {ui.kind === 'battle' ? (
        <BattleView
          result={ui.battle.result}
          humanSide={humanSide}
          title={`Você vs ${match.player(humanSide === 'A' ? ui.battle.pairing.b : ui.battle.pairing.a).nome}${
            ui.battle.pairing.ghost ? ' 👻' : ''
          }`}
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
          />
        </>
      )}
      <Bench
        player={me}
        onDragStart={start}
        highlight={drag !== null && (drag.payload.kind === 'shop' || drag.payload.from === 'board')}
        mergeUid={mergeUid}
        draggingUid={drag?.payload.kind === 'unit' ? drag.payload.uid : null}
      />
      <Shop
        player={me}
        onReroll={() => act(() => match.reroll(HUMAN))}
        onBattle={battle}
        secondsLeft={ui.kind === 'prep' ? secondsLeft : null}
        battleDisabled={ui.kind !== 'prep'}
        onDragStart={start}
        sellDrag={drag?.payload.kind === 'unit' ? drag.payload : null}
        sellHover={drag?.target?.kind === 'sell'}
      />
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
        <UnitDetails unitId={detail.unitId} stars={detail.stars} onClose={() => setDetail(null)} />
      )}
      {detail?.kind === 'trait' && (
        <TraitDetails traitId={detail.traitId} count={detail.count} onClose={() => setDetail(null)} />
      )}
      {toast && (
        <div className="toast" onClick={dismissToast}>
          {toast}
        </div>
      )}
    </div>
  );
}
