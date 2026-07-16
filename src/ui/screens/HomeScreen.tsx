import { useState } from 'react';
import { unitById } from '../../core/data.js';

interface Props {
  onPlay(seed: number): void;
}

/**
 * Mascote da home. Sai do units.json em vez de um caminho fixo: com o arquivo
 * escrito à mão, trocar a arte da unidade quebrava a home em silêncio.
 * Lido no render, e não no topo do módulo, para não depender de data-init.js ser
 * avaliado antes deste import.
 */
const HERO_UNIT_ID = 'persa';

export function HomeScreen({ onPlay }: Props) {
  const [seedText, setSeedText] = useState('');
  const hero = unitById(HERO_UNIT_ID);

  const play = () => {
    const parsed = Number(seedText);
    // seed vem do relógio quando não informada — aleatoriedade só na camada UI
    const seed = seedText.trim() !== '' && Number.isFinite(parsed) ? parsed : Date.now() % 1_000_000;
    onPlay(seed);
  };

  return (
    <div className="home-screen">
      <div className="home-hero">
        <img className="home-hero-img" src={`/sprites/${hero.sprite}`} alt="" draggable={false} />
      </div>
      <h1 className="home-title">Gatos Táticos</h1>
      <p className="home-sub">4 jogadores · compre, posicione, funda — a batalha é automática</p>
      <button className="btn btn-battle home-play" onClick={play}>
        Jogar
      </button>
      <input
        className="home-seed"
        inputMode="numeric"
        placeholder="seed (opcional)"
        value={seedText}
        onChange={(e) => setSeedText(e.target.value)}
      />
    </div>
  );
}
