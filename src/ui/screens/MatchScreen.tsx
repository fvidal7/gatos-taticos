import { useEffect } from 'react';
import { greedyBot } from '../../core/bot.js';
import { HUMAN, useMatch } from '../state/useMatch.js';
import { useDnd, type DragPayload, type DropTarget } from '../dnd.js';
import { PlayersBar } from '../components/PlayersBar.js';
import { TraitsPanel } from '../components/TraitsPanel.js';
import { PrepBoard } from '../components/PrepBoard.js';
import { Bench } from '../components/Bench.js';
import { Shop } from '../components/Shop.js';
import { UnitChip } from '../components/UnitChip.js';

interface Props {
  seed: number;
}

export function MatchScreen({ seed }: Props) {
  const { match, version, act, toast, dismissToast } = useMatch(seed);
  const me = match.player(HUMAN);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(dismissToast, 2500);
    return () => clearTimeout(t);
  }, [toast, dismissToast]);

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

  const { drag, start } = useDnd(onDrop);

  // Etapa 2b·4 substitui por timer + playback da batalha.
  const battle = () => act(() => void match.playRound(greedyBot));

  const dropCell = drag?.target?.kind === 'cell' ? drag.target.cell : null;
  const mergeUid = drag?.target?.kind === 'unit' ? drag.target.uid : null;

  return (
    <div className="match-screen">
      <PlayersBar players={match.state.players} round={match.state.round} />
      <TraitsPanel player={me} version={version} />
      <PrepBoard
        player={me}
        boardLimit={match.boardLimit}
        onDragStart={start}
        dropCell={dropCell}
        mergeUid={mergeUid}
        draggingUid={drag?.payload.kind === 'unit' ? drag.payload.uid : null}
      />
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
        secondsLeft={null}
        onDragStart={start}
        sellDrag={drag?.payload.kind === 'unit' ? drag.payload : null}
        sellHover={drag?.target?.kind === 'sell'}
      />
      {drag && (
        <div className="drag-ghost" style={{ transform: `translate(${drag.x}px, ${drag.y}px)` }}>
          <UnitChip
            unitId={drag.payload.unitId}
            stars={drag.payload.kind === 'unit' ? drag.payload.stars : 1}
            sizePx={56}
          />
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
