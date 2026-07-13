import { useEffect } from 'react';
import { greedyBot } from '../../core/bot.js';
import { HUMAN, useMatch } from '../state/useMatch.js';
import { PlayersBar } from '../components/PlayersBar.js';
import { TraitsPanel } from '../components/TraitsPanel.js';
import { PrepBoard } from '../components/PrepBoard.js';
import { Bench } from '../components/Bench.js';
import { Shop } from '../components/Shop.js';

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

  // Etapa 2b·4 substitui por timer + playback da batalha.
  const battle = () => act(() => match.playRound(greedyBot));

  return (
    <div className="match-screen">
      <PlayersBar players={match.state.players} round={match.state.round} />
      <TraitsPanel player={me} version={version} />
      <PrepBoard player={me} boardLimit={match.boardLimit} />
      <Bench player={me} />
      <Shop
        player={me}
        onReroll={() => act(() => match.reroll(HUMAN))}
        onBattle={battle}
        secondsLeft={null}
      />
      {toast && (
        <div className="toast" onClick={dismissToast}>
          {toast}
        </div>
      )}
    </div>
  );
}
