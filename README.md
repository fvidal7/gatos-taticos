# Merge Arena — Fase 1: motor de simulação headless

Implementação do `/core` e `/data` do GDD v0.2. TypeScript puro, zero dependências de runtime, batalhas 100% determinísticas.

## Comandos

```bash
npm run battle        # roda uma batalha de demonstração no console (2 comps do GDD)
npm test              # 16 testes das regras do GDD (traits, grid, estrelas, dano...)
npm run determinism   # critério de aceite da Fase 1: 1000 batalhas idênticas
```

Requer Node 20+ com `tsx` disponível (`npm i -g tsx` ou `npm i -D tsx` + ajustar scripts).

> **Nota offline:** o projeto foi criado sem acesso ao registro npm, então
> `src/types/node-shim.d.ts` substitui o `@types/node`. Com rede, rode
> `npm i -D typescript tsx @types/node` e **delete o shim**.

## Estrutura

```
data/
  config.json     ← TODO número de balanceamento (renda, juros, odds, HP, grid, banco...)
  traits.json     ← 6 traits com thresholds 2/4 e efeitos declarativos
  units.json      ← as 12 unidades do MVP
src/core/         ← motor puro, sem UI
  grid.ts         ← hex odd-r por trás da interface Grid { neighbors, distance }
  rng.ts          ← mulberry32 seedado (nenhum Math.random no core)
  data.ts         ← carregamento + validação dos JSONs
  traits.ts       ← contagem de unidades distintas, thresholds, efeitos por portador
  battle.ts       ← simulação em ticks de 100ms → lista de BattleEvent + resultado
  types.ts        ← contratos compartilhados
src/cli/
  run-battle.ts   ← demo com tabuleiro ASCII e linha do tempo
  tests.ts        ← suíte de testes (node:assert)
  determinism.ts  ← harness do critério de aceite
  gen.ts          ← gerador seedado de times aleatórios (base da simulação em massa da Fase 3)
```

## Contrato da simulação

```ts
simulateBattle({ boardA, boardB }) → {
  winner: 'A' | 'B' | 'draw',
  ticks, seconds,
  survivors: { A: [...], B: [...] },
  activeTraits: { A: [...], B: [...] },
  events: BattleEvent[]   // spawn | move | attack | heal | death
}
```

A UI da Fase 2 **só consome eventos** — nunca calcula regra. Coordenadas de
entrada são locais ao jogador (row 0 = linha de frente); o motor converte e
espelha o lado B.

## Garantias de determinismo

- Unidades processadas em ordem fixa de índice.
- Alvo: menor distância hexagonal, desempate por menor índice.
- Movimento: vizinhos avaliados em ordem fixa; só move se **melhora** a distância.
- Frenesi (últimos 10s): velocidade de ataque ×2, conforme GDD.
- Nenhum `Math.random()` — verificado por 1000 execuções com hash SHA-256 idêntico.

Performance atual: **~0,6ms por batalha** — a simulação em massa da Fase 3
consegue rodar na casa de 100 mil batalhas por minuto num laptop.

## Próximos passos (Fase 2)

UI React por cima deste motor: tabuleiro hexagonal, loja, banco, drag-and-drop
e o loop de partida completo (rodadas, economia com juros leves, pareamento,
bots) — o loop de partida também entra no `/core`, a UI continua só renderizando.
