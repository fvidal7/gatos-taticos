import { useState } from 'react';
import { unitById } from '../../core/data.js';
import { getDisplayName, setDisplayName } from '../identity.js';
import type { ConnectIntent } from '../net/useRemoteMatch.js';

interface Props {
  onPlay(seed: number): void;
  onOnline(intent: ConnectIntent): void;
}

/**
 * Mascote da home. Sai do units.json em vez de um caminho fixo: com o arquivo
 * escrito à mão, trocar a arte da unidade quebrava a home em silêncio.
 * Lido no render, e não no topo do módulo, para não depender de data-init.js ser
 * avaliado antes deste import.
 */
const HERO_UNIT_ID = 'persa';

export function HomeScreen({ onPlay, onOnline }: Props) {
  const [seedText, setSeedText] = useState('');
  const [online, setOnline] = useState(false);
  const [name, setName] = useState(getDisplayName());
  const [code, setCode] = useState('');
  const hero = unitById(HERO_UNIT_ID);

  const play = () => {
    const parsed = Number(seedText);
    // seed vem do relógio quando não informada — aleatoriedade só na camada UI
    const seed = seedText.trim() !== '' && Number.isFinite(parsed) ? parsed : Date.now() % 1_000_000;
    onPlay(seed);
  };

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
    <div className="home-screen">
      <div className="home-header">
        <h1 className="home-title">Gatos Táticos</h1>
      </div>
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
            <input
              className="home-seed"
              inputMode="numeric"
              placeholder="seed (opcional)"
              value={seedText}
              onChange={(e) => setSeedText(e.target.value)}
            />
          </>
        ) : (
          <div className="home-online-panel">
            <input
              className="home-name"
              placeholder="seu apelido"
              maxLength={16}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button className="btn btn-battle" onClick={createRoom}>
              Criar sala
            </button>
            <div className="home-join-row">
              <input
                className="home-code"
                placeholder="código da sala"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
              <button className="btn" onClick={joinRoom}>
                Entrar
              </button>
            </div>
            <button className="btn home-back" onClick={() => setOnline(false)}>
              Voltar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
