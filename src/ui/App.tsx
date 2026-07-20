import { useState } from 'react';
import { HomeScreen } from './screens/HomeScreen.js';
import { MatchScreen } from './screens/MatchScreen.js';
import { OnlineScreen } from './screens/OnlineScreen.js';
import type { ConnectIntent } from './net/useRemoteMatch.js';

type Screen =
  | { kind: 'home' }
  | { kind: 'match'; seed: number }
  | { kind: 'online'; intent: ConnectIntent; nonce: number };

export function App() {
  const [screen, setScreen] = useState<Screen>({ kind: 'home' });

  if (screen.kind === 'home') {
    return (
      <HomeScreen
        onPlay={(seed) => setScreen({ kind: 'match', seed })}
        onOnline={(intent) => setScreen({ kind: 'online', intent, nonce: Date.now() })}
      />
    );
  }
  if (screen.kind === 'online') {
    // nonce na key: "Sair" e reconectar montam um cliente novo do zero.
    return (
      <OnlineScreen
        key={screen.nonce}
        intent={screen.intent}
        onExit={() => setScreen({ kind: 'home' })}
      />
    );
  }
  return (
    <MatchScreen key={screen.seed} seed={screen.seed} onExit={() => setScreen({ kind: 'home' })} />
  );
}
