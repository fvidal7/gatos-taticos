import { useState } from 'react';
import { MAX_NAME, NOME_PADRAO, getDisplayName, setDisplayName } from '../identity.js';
import { ProfileChip } from '../components/Profile.js';
import { ArenaBackdrop } from '../components/ArenaBackdrop.js';
import { Logo } from '../components/Logo.js';
import { PixelIcon } from '../components/PixelIcon.js';
import { UnitFigure } from '../components/UnitFigure.js';
import type { ConnectIntent } from '../net/useRemoteMatch.js';

interface Props {
  onPlay(seed: number): void;
  onOnline(intent: ConnectIntent): void;
  onStats(): void;
}

/**
 * Mascote da home, em pé no canteiro. É um id do units.json, não um caminho de
 * arquivo: com o caminho escrito à mão, trocar a arte da unidade quebrava a
 * home em silêncio.
 */
const HERO_UNIT_ID = 'persa';

export function HomeScreen({ onPlay, onOnline, onStats }: Props) {
  const [online, setOnline] = useState(false);
  const [name, setName] = useState(getDisplayName());
  const [code, setCode] = useState('');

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
      <ArenaBackdrop />
      {/* Convite para o histórico: some sozinho na 1ª sessão (sem partidas) e
          sai da frente quando o painel de online abre. A faixa existe mesmo
          vazia, para o logo não mudar de lugar entre a 1ª sessão e as outras. */}
      <div className="home-topbar">{!online && <ProfileChip onOpen={onStats} />}</div>
      <header className="home-header">
        <h1 className="home-h1">
          <Logo />
        </h1>
        <p className="home-tagline">Autobattler felino · 4 jogadores</p>
      </header>
      {/* o mascote num canteiro do tabuleiro, em pé no gramado do quintal */}
      <div className="home-hero" aria-hidden="true">
        <div className="home-stage">
          {/* o filtro do contorno fica num invólucro: no próprio hex, o
              clip-path cortaria a sombra junto com a peça */}
          <div className="home-islet">
            <div className="tile25" />
          </div>
          <UnitFigure unitId={HERO_UNIT_ID} stars={1} sizePx={120} hideStars />
        </div>
      </div>
      <div className="home-actions">
        {!online ? (
          <>
            <button className="btn btn-battle home-play" onClick={play}>
              <PixelIcon name="paw" size={27} />
              Jogar vs bots
            </button>
            <button className="btn home-online" onClick={() => setOnline(true)}>
              <PixelIcon name="globe" size={27} />
              Jogar online
            </button>
          </>
        ) : (
          <div className="home-online-card">
            <div className="ol-header">
              <span className="ol-title">Jogar online</span>
              <button className="btn btn-close" onClick={() => setOnline(false)} aria-label="Voltar">
                <PixelIcon name="close" size={18} />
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
