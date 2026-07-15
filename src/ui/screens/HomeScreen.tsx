import { useState } from 'react';

interface Props {
  onPlay(seed: number): void;
}

export function HomeScreen({ onPlay }: Props) {
  const [seedText, setSeedText] = useState('');

  const play = () => {
    const parsed = Number(seedText);
    // seed vem do relógio quando não informada — aleatoriedade só na camada UI
    const seed = seedText.trim() !== '' && Number.isFinite(parsed) ? parsed : Date.now() % 1_000_000;
    onPlay(seed);
  };

  return (
    <div className="home-screen">
      <div className="home-hero">
        <img className="home-hero-img" src="/sprites/persa_burgues.png" alt="" draggable={false} />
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
