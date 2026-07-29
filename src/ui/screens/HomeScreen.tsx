import { useState } from 'react';
import { unitById } from '../../core/data.js';
import { MAX_NAME, NOME_PADRAO, getDisplayName, setDisplayName } from '../identity.js';
import { ProfileChip } from '../components/Profile.js';
import type { ConnectIntent } from '../net/useRemoteMatch.js';

interface Props {
  onPlay(seed: number): void;
  onOnline(intent: ConnectIntent): void;
  onStats(): void;
}

/**
 * Mascote da home. Sai do units.json em vez de um caminho fixo: com o arquivo
 * escrito à mão, trocar a arte da unidade quebrava a home em silêncio.
 * Lido no render, e não no topo do módulo, para não depender de data-init.js ser
 * avaliado antes deste import.
 */
const HERO_UNIT_ID = 'persa';

export function HomeScreen({ onPlay, onOnline, onStats }: Props) {
  const [online, setOnline] = useState(false);
  const [name, setName] = useState(getDisplayName());
  const [code, setCode] = useState('');
  const hero = unitById(HERO_UNIT_ID);

  // seed vem do relógio — aleatoriedade só na camada UI (o campo manual saiu da Home)
  const play = () => onPlay(Date.now() % 1_000_000);

  // Grava o apelido (convidado, §10) antes de conectar; o accountId é implícito.
  const commitName = () => setDisplayName(name);
  const createRoom = () => {
    commitName();
    onOnline({ mode: 'create' });
  };
  const joinRoom = () => {
    if (code.trim() === '') return;
    commitName();
    onOnline({ mode: 'join', code: code.trim() });
  };

  return (
    <div className={`home-screen${online ? ' home-screen--online' : ''}`}>
      <div className="home-header">
        <h1 className="home-title">Gatos Táticos</h1>
        <p className="home-tagline">Autobattler felino · 4 jogadores</p>
      </div>
      {/* Convite para o histórico: some sozinho na 1ª sessão (sem partidas) e
          sai da frente quando o painel de online abre. */}
      {!online && <ProfileChip onOpen={onStats} />}
      {/* herói posicionado sobre o piso vazio do pátio (fundo) — ver .home-hero */}
      <div className="home-hero">
        <img className="home-hero-img" src={`/sprites/${hero.sprite}`} alt="" draggable={false} />
      </div>
      <div className="home-actions">
        {!online ? (
          <>
            <button className="btn btn-battle home-play" onClick={play}>
              Jogar vs bots
            </button>
            <button className="btn home-online" onClick={() => setOnline(true)}>
              Jogar online
            </button>
          </>
        ) : (
          <div className="home-online-card">
            <div className="ol-header">
              <span className="ol-title">Jogar online</span>
              <button className="ol-close" onClick={() => setOnline(false)} aria-label="Voltar">
                ✕
              </button>
            </div>

            <label className="ol-label" htmlFor="ol-name">
              Jogando como
            </label>
            <input
              id="ol-name"
              className="ol-name-input"
              placeholder={NOME_PADRAO}
              maxLength={MAX_NAME}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />

            <button className="btn btn-battle ol-create" onClick={createRoom}>
              Criar sala
            </button>

            <div className="ol-divider">
              <span>ou entre numa sala</span>
            </div>

            <div className="ol-join-row">
              <input
                className="ol-code-input"
                placeholder="código"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') joinRoom();
                }}
              />
              <button
                className="btn ol-join-btn"
                onClick={joinRoom}
                disabled={code.trim() === ''}
              >
                Entrar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
