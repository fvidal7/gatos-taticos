// ── Tela de histórico e estatísticas. ───────────────────────────────────────
// Lê o perfil local (src/ui/profile.ts) e não escreve nada. Quando o servidor
// virar a fonte de verdade (Fase 5), só a origem das linhas muda — a tela lê
// MatchResult[] e ProfileStats, que são os mesmos tipos dos dois lados.

import { useState } from 'react';
import { loadConfig, loadUnits } from '../../core/data.js';
import {
  PLAYERS_PER_MATCH,
  avgPlacement,
  topCount,
  topRate,
  unitFrequency,
  wins,
  type MatchMode,
  type MatchResult,
} from '../../core/record.js';
import { MAX_NAME, NOME_PADRAO, getDisplayName, setDisplayName } from '../identity.js';
import { recentResults, statsFor } from '../profile.js';
import type { IconName } from '../icons/pixel.js';
import { ArenaBackdrop } from '../components/ArenaBackdrop.js';
import { PixelIcon } from '../components/PixelIcon.js';
import { UnitFigure } from '../components/UnitFigure.js';
import { dec1, plural } from '../components/Profile.js';

const MODOS: { mode: MatchMode; label: string }[] = [
  { mode: 'bots', label: 'vs bots' },
  { mode: 'online', label: 'online' },
];

/** Nome de exibição do modificador; o registro guarda só o id. */
function modifierNome(id: string): string | null {
  if (id === 'padrao') return null;
  return loadConfig().matchModifiers.find((m) => m.id === id)?.nome ?? id;
}

/**
 * Descarta gatos que não existem mais no units.json.
 *
 * O histórico sobrevive aos dados: este projeto já trocou uma leva inteira de
 * gatos, e `unitById` LANÇA em id desconhecido — uma partida velha derrubaria a
 * tela. Aplicado UMA vez, na origem: filtrar só na lista de partidas deixaria os
 * ids mortos entrarem por "gatos mais jogados", que lê as mesmas comps.
 */
function semGatosMortos(results: MatchResult[]): MatchResult[] {
  const ids = new Set(loadUnits().map((u) => u.id));
  return results.map((r) => ({ ...r, comp: r.comp.filter((c) => ids.has(c.unitId)) }));
}

function Numero({ valor, rotulo, icon }: { valor: string; rotulo: string; icon?: IconName }) {
  return (
    <div className="snum">
      <b className="snum-v">{valor}</b>
      <span className="snum-l">
        {rotulo}
        {icon && <PixelIcon name={icon} size={18} />}
      </span>
    </div>
  );
}

export function StatsScreen({ onExit }: { onExit(): void }) {
  const porModo = { bots: statsFor('bots'), online: statsFor('online') };
  // Abre no modo mais jogado — quem só joga offline não deve cair numa aba vazia.
  const [mode, setMode] = useState<MatchMode>(
    porModo.online.matches > porModo.bots.matches ? 'online' : 'bots',
  );
  const stats = porModo[mode];
  // Apelido: este é o lugar onde o jogador pensa em si mesmo, e até aqui só o
  // painel de online o pedia — quem joga só contra bots ficava "Convidado" sem
  // ter onde trocar. O valor exibido é o estado local (o setter faz trim, e
  // reler o gravado comeria o espaço no meio de "Gato Preto").
  const [nome, setNome] = useState(getDisplayName());
  const partidas = semGatosMortos(recentResults(mode));
  const freq = unitFrequency(partidas).slice(0, 6);
  const avg = avgPlacement(stats);
  const rate = topRate(stats);

  return (
    <div className="stats-screen">
      <ArenaBackdrop />
      <header className="stats-header">
        <button className="btn btn-icon stats-back" onClick={onExit} aria-label="Voltar">
          <PixelIcon name="back" size={27} />
        </button>
        <h1 className="stats-title">
          <span className="overlay-ribbon">Histórico</span>
        </h1>
      </header>

      {/* o painel do HUD por cima do quintal; só o miolo rola */}
      <div className="stats-panel">
        <div className="stats-ident">
          <label className="stats-ident-l" htmlFor="stats-nome">
            Jogando como
          </label>
          <input
            id="stats-nome"
            className="stats-ident-input"
            placeholder={NOME_PADRAO}
            maxLength={MAX_NAME}
            value={nome}
            // Grava a cada tecla: é uma string minúscula no localStorage, e salvar
            // no blur perderia a edição de quem toca "voltar" direto.
            onChange={(e) => {
              setNome(e.target.value);
              setDisplayName(e.target.value);
            }}
          />
        </div>

        <div className="stats-tabs">
          {MODOS.map((m) => (
            <button
              key={m.mode}
              className={`stats-tab${m.mode === mode ? ' stats-tab-on' : ''}`}
              onClick={() => setMode(m.mode)}
            >
              {m.label}
              <span className="stats-tab-n">{porModo[m.mode].matches}</span>
            </button>
          ))}
        </div>

        {stats.matches === 0 ? (
          // o botão da Home abre esta tela desde a 1ª sessão: o vazio diz o que fazer
          <p className="stats-vazio">
            Nenhuma partida {MODOS.find((m) => m.mode === mode)!.label} ainda.
            <br />
            Termine uma e ela aparece aqui.
          </p>
        ) : (
          <div className="stats-body">
            <section className="stats-nums">
              <Numero valor={String(stats.matches)} rotulo="partidas" />
              <Numero valor={avg === null ? '–' : dec1(avg)} rotulo="coloc. média" />
              <Numero valor={rate === null ? '–' : `${Math.round(rate * 100)}%`} rotulo="top 2" />
              <Numero valor={String(stats.bestStreak)} rotulo="melhor" icon="flame" />
            </section>

            <section className="stats-sec">
              <h2 className="stats-sec-t">Colocações</h2>
              {/* A média sozinha esconde o jogador: 2,5 tanto pode ser "sempre 2º e
                  3º" quanto "metade 1º, metade 4º" — em autobattler, dois jogadores
                  opostos. A distribuição é o que separa os dois. */}
              <div className="pdist">
                {Array.from({ length: PLAYERS_PER_MATCH }, (_, i) => {
                  const n = stats.byPlacement[i] ?? 0;
                  return (
                    <div className="pdist-row" key={i}>
                      <span className={`medal medal-${i + 1} pdist-pos`}>{i + 1}º</span>
                      <div className="pdist-track">
                        <div
                          className={`pdist-bar pdist-bar-${i + 1}`}
                          style={{ width: `${(n / stats.matches) * 100}%` }}
                        />
                      </div>
                      <span className="pdist-n">{n}</span>
                    </div>
                  );
                })}
              </div>
              <p className="stats-nota">
                {plural(wins(stats), 'vitória', 'vitórias')} ·{' '}
                {plural(topCount(stats), 'vez', 'vezes')} no top 2
              </p>
            </section>

            {freq.length > 0 && (
              <section className="stats-sec">
                <h2 className="stats-sec-t">Gatos mais jogados</h2>
                <div className="sfreq">
                  {freq.map((f) => (
                    <div className="sfreq-item" key={f.unitId}>
                      {/* o ranking agrega partidas: estrela aqui não significa nada */}
                      <UnitFigure unitId={f.unitId} stars={1} sizePx={34} hideStars />
                      <span className="sfreq-n">{f.count}×</span>
                    </div>
                  ))}
                </div>
                <p className="stats-nota">
                  {partidas.length === 1
                    ? 'Na única partida registrada.'
                    : `Nas últimas ${partidas.length} partidas registradas.`}
                </p>
              </section>
            )}

            <section className="stats-sec">
              <h2 className="stats-sec-t">Partidas</h2>
              <ul className="smatches">
                {partidas.map((r) => {
                  const mod = modifierNome(r.modifier);
                  return (
                    <li className="smatch" key={r.matchId}>
                      <span className={`medal medal-${r.placement} smatch-pos`}>{r.placement}º</span>
                      <div className="smatch-body">
                        <div className="smatch-meta">
                          <span>
                            {r.placement === 1 ? 'venceu' : 'caiu'} na rodada {r.rounds}
                          </span>
                          {mod && (
                            <span className="smatch-mod">
                              <PixelIcon name="bolt" size={18} />
                              {mod}
                            </span>
                          )}
                        </div>
                        <div className="smatch-comp">
                          {r.comp.length === 0 ? (
                            <span className="smatch-sem">sem gatos em campo</span>
                          ) : (
                            r.comp.map((c, i) => (
                              <UnitFigure key={i} unitId={c.unitId} stars={c.stars} sizePx={26} still />
                            ))
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
