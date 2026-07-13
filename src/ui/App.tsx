import { useState } from 'react';
import { HomeScreen } from './screens/HomeScreen.js';
import { MatchScreen } from './screens/MatchScreen.js';

type Screen = { kind: 'home' } | { kind: 'match'; seed: number };

export function App() {
  const [screen, setScreen] = useState<Screen>({ kind: 'home' });

  if (screen.kind === 'home') {
    return <HomeScreen onPlay={(seed) => setScreen({ kind: 'match', seed })} />;
  }
  return (
    <MatchScreen key={screen.seed} seed={screen.seed} onExit={() => setScreen({ kind: 'home' })} />
  );
}
