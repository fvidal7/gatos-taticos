import { useEffect, useState } from 'react';
import { MAX_NAME, NOME_PADRAO, getDisplayName, setDisplayName } from '../identity.js';
import { ROOM_CODE_LENGTH, normalizeRoomCode } from '../../../server/protocol.js';
import { pendingSession } from '../net/session.js';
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

/** Código vindo do link de convite (?sala=XXXX), já normalizado. */
function codeFromLink(): string {
  try {
    return normalizeRoomCode(new URLSearchParams(location.search).get('sala') ?? '').slice(0, ROOM_CODE_LENGTH);
  } catch {
    return '';
  }
}

export function HomeScreen({ onPlay, onOnline, onStats }: Props) {
  // Link de convite: abre direto o painel online com o código preenchido — o
  // convidado só confere o apelido e toca Entrar.
  const [code, setCode] = useState(codeFromLink);
  const [online, setOnline] = useState(() => code !== '');
  const [name, setName] = useState(getDisplayName());
  // Partida online que a aba perdeu ao recarregar (o servidor ainda segura o
  // assento por alguns segundos — ver net/session.ts).
  const [pending, setPending] = useState(pendingSession);
  // a oferta some quando o servidor deixa de guardar o assento
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => setPending(null), Math.max(0, pending.expiresAt - Date.now()));
    return () => clearTimeout(t);
  }, [pending]);

  // tira o ?sala= do endereço: recarregar a Home depois não reabre o convite
  useEffect(() => {
    if (location.search.includes('sala=')) history.replaceState(null, '', location.pathname);
  }, []);

  // seed vem do relógio — aleatoriedade só na camada UI (o campo manual saiu da Home)
  const play = () => onPlay(Date.now() % 1_000_000);

  // Grava o apelido (convidado, §10) antes de conectar; o accountId é implícito.
  const commitName = () => setDisplayName(name);
  const createRoom = () => {
    commitName();
    onOnline({ mode: 'create' });
  };
  const codeOk = code.length === ROOM_CODE_LENGTH;
  const joinRoom = () => {
    if (!codeOk) return;
    commitName();
    onOnline({ mode: 'join', code });
  };

  return (
    <div className={`home-screen${online ? ' home-screen--online' : ''}`}>
      <ArenaBackdrop />
      {/* Botão do histórico: sempre à mostra, só sai da frente quando o painel
          de online abre. A faixa fica mesmo vazia, para o logo não pular. */}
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
        {pending && !online && (
          <button className="btn btn-battle home-resume" onClick={() => onOnline({ mode: 'reconnect', token: pending.token })}>
            <PixelIcon name="swords" size={27} />
            Voltar à partida ({pending.code})
          </button>
        )}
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
              {/* O código é case-insensitive para quem digita: o campo normaliza
                  (maiúsculas, só letras válidas) e não deixa o teclado do celular
                  "corrigir" nada. */}
              <input
                className="ol-code-input"
                placeholder="ABCD"
                aria-label="Código da sala"
                value={code}
                autoCapitalize="characters"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                maxLength={ROOM_CODE_LENGTH}
                onChange={(e) => setCode(normalizeRoomCode(e.target.value).slice(0, ROOM_CODE_LENGTH))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') joinRoom();
                }}
              />
              <button
                className="btn ol-join-btn"
                onClick={joinRoom}
                disabled={!codeOk}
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
