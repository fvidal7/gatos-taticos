import { MatchScreen } from './screens/MatchScreen.js';

// Tela inicial e fluxo completo entram na etapa 2b·5;
// por ora, direto para uma partida com seed fixa.
export function App() {
  return <MatchScreen seed={42} />;
}
