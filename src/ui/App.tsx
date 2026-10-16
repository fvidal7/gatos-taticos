import { Suspense, lazy, useState } from 'react';
import { HomeScreen } from './screens/HomeScreen.js';
import { MatchScreen } from './screens/MatchScreen.js';
import { StatsScreen } from './screens/StatsScreen.js';
import type { ConnectIntent } from './net/useRemoteMatch.js';

// O cliente de rede (colyseus.js + schema + msgpackr, ~120 KB minificados — um
// quarto do JS) só carrega quando alguém vai jogar online. O PWA já guarda o
// pedaço no cache, então offline ele continua disponível.
const OnlineScreen = lazy(() => import('./screens/OnlineScreen.js').then((m) => ({ default: m.OnlineScreen })));

type Screen =
  | { kind: 'home' }
  | { kind: 'stats' }
  | { kind: 'match'; seed: number }
  | { kind: 'online'; intent: ConnectIntent; nonce: number };

export function App() {
  const [screen, setScreen] = useState<Screen>({ kind: 'home' });

  if (screen.kind === 'home') {
    return (
      <HomeScreen
        onPlay={(seed) => setScreen({ kind: 'match', seed })}
        onOnline={(intent) => setScreen({ kind: 'online', intent, nonce: Date.now() })}
        onStats={() => setScreen({ kind: 'stats' })}
      />
    );
  }
  if (screen.kind === 'stats') {
    return <StatsScreen onExit={() => setScreen({ kind: 'home' })} />;
  }
  if (screen.kind === 'online') {
    // nonce na key: "Sair" e reconectar montam um cliente novo do zero.
    return (
      <Suspense fallback={<div className="app-loading" />}>
        <OnlineScreen
          key={screen.nonce}
          intent={screen.intent}
          onExit={() => setScreen({ kind: 'home' })}
        />
      </Suspense>
    );
  }
  return (
    <MatchScreen key={screen.seed} seed={screen.seed} onExit={() => setScreen({ kind: 'home' })} />
  );
}
