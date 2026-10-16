// ── Partida offline: 1 humano + 3 bots. ─────────────────────────────────────
// O servidor de bolso (useLocalMatch) alimenta a MESMA tela do online
// (MatchStage); aqui só entram as ações do pódio.

import { useLocalMatch } from '../state/useLocalMatch.js';
import { MatchStage } from './MatchStage.js';

interface Props {
  seed: number;
  onExit(): void;
}

export function MatchScreen({ seed, onExit }: Props) {
  const feed = useLocalMatch(seed);
  return (
    <MatchStage
      feed={feed}
      onExit={onExit}
      podiumActions={
        <button className="btn btn-battle" onClick={onExit}>
          Jogar de novo
        </button>
      }
    />
  );
}
