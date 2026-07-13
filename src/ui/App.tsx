import { loadConfig, loadUnits } from '../core/data.js';

// Placeholder do scaffolding — substituído pela tela de partida na etapa 2b·2.
export function App() {
  const units = loadUnits();
  const cfg = loadConfig();
  return (
    <main style={{ padding: 16 }}>
      <h1>Merge Arena</h1>
      <p>
        Core carregado no browser: {units.length} unidades, grid {cfg.grid.cols}×{cfg.grid.rows}.
      </p>
    </main>
  );
}
