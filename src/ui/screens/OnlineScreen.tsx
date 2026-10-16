// ── Tela de partida ONLINE (Fase 4c). ───────────────────────────────────────
// A casca da conexão e do lobby. A partida em si é a MESMA tela do offline
// (MatchStage): o useRemoteMatch vira um MatchFeed — visão, rodada e fase vêm
// do servidor autoritativo, e as ações vão pelo fio (rm.send). O avanço de
// rodada é dirigido pelas mensagens 'round'/'phase' do servidor.

import { useEffect, useState } from 'react';
import type { MatchFeed } from '../state/feed.js';
import { useRemoteMatch, type ConnectIntent } from '../net/useRemoteMatch.js';
import { ERR_VERSION } from '../../../server/protocol.js';
import { ArenaBackdrop } from '../components/ArenaBackdrop.js';
import { PixelIcon } from '../components/PixelIcon.js';
import { MatchStage } from './MatchStage.js';

interface Props {
  intent: ConnectIntent;
  onExit(): void;
}

/**
 * Casca: conexão, lobby e a decisão de qual dos dois está no ar.
 *
 * A partida vive num filho com `key={matchNonce}` de propósito. Ela guarda uma
 * dúzia de pedaços de estado (playback, loot, dano, comp da última prep) e, ao
 * jogar de novo NA MESMA SALA, o componente seria reaproveitado com tudo isso
 * dentro. Zerar campo a campo é a solução que esquece um: o guard `profileStats`
 * do registro de perfil, por exemplo, faria a 2ª partida não entrar no histórico.
 * Remontar não tem campo para esquecer.
 */
export function OnlineScreen({ intent, onExit }: Props) {
  const rm = useRemoteMatch(intent);
  const matchNonce = rm.lobby?.matchNonce ?? 0;
  // O servidor devolve a sala ao lobby no PRIMEIRO pedido de revanche, mas quem
  // ainda está lendo o pódio não pode ser arrancado dele: só vou para o lobby
  // quando eu mesmo peço. Zera a cada partida nova.
  const [noLobby, setNoLobby] = useState(false);
  useEffect(() => {
    setNoLobby(false);
  }, [matchNonce]);

  if (rm.status === 'error') {
    // Versão diferente: recarregar costuma resolver (PWA preso no cache); se o
    // atrasado for o servidor, a mensagem já diz.
    const versao = rm.errorCode === ERR_VERSION;
    return (
      <div className="online-screen online-message">
        <ArenaBackdrop />
        <div className="online-card online-msg-card">
          <p className="online-msg-title">{versao ? 'Versão diferente do servidor.' : 'Não deu para conectar.'}</p>
          <p className="online-error">{rm.error}</p>
          {versao && (
            <button className="btn btn-battle" onClick={() => location.reload()}>
              Recarregar
            </button>
          )}
          <button className={`btn${versao ? '' : ' btn-battle'}`} onClick={onExit}>
            Voltar
          </button>
        </div>
      </div>
    );
  }
  if (rm.status === 'connecting' || !rm.lobby) return <OnlineWait text="Conectando…" />;

  // Já joguei alguma e ainda não pedi revanche = pódio, mesmo com a sala já
  // devolvida ao lobby por outro jogador.
  const emPartida = rm.lobby.started || (matchNonce > 0 && !noLobby);
  const tela = !emPartida ? (
    <Lobby rm={rm} onExit={onExit} />
  ) : (
    <RemoteMatch
      key={matchNonce}
      rm={rm}
      onExit={onExit}
      onRematch={() => {
        rm.rematch();
        setNoLobby(true);
      }}
    />
  );
  // Caiu: a tela fica (com o estado de antes) e um aviso por cima, enquanto o
  // cliente tenta voltar ao mesmo assento. A tela NÃO pode mudar de lugar na
  // árvore — embrulhá-la num componente só durante a queda fazia o React
  // remontar a partida inteira, e o replay recomeçava do zero ao reconectar.
  return (
    <>
      {tela}
      {rm.status === 'reconnecting' && <Reconectando onExit={onExit} />}
    </>
  );
}

/** Aviso de queda por cima da tela, com saída para quem não quer esperar. */
function Reconectando({ onExit }: { onExit(): void }) {
  return (
    <div className="reconnect-overlay" role="status">
      <div className="online-card online-msg-card">
        <PixelIcon name="paw" size={36} className="online-wait-paw" />
        <p className="online-msg-title">Reconectando…</p>
        <p className="online-hint">Seu lugar fica guardado por alguns segundos.</p>
        <button className="btn" onClick={onExit}>
          Sair
        </button>
      </div>
    </div>
  );
}

function RemoteMatch({
  rm,
  onExit,
  onRematch,
}: {
  rm: ReturnType<typeof useRemoteMatch>;
  onExit(): void;
  onRematch(): void;
}) {
  const feed: MatchFeed = {
    mode: 'online',
    meId: rm.seatId,
    view: rm.view,
    phase: rm.phase,
    round: rm.round,
    roundNonce: rm.roundNonce,
    notice: rm.reject,
    noticeNonce: rm.rejectNonce,
    readyUp: rm.readyUp,
    // otimista: a recusa, se vier, chega depois como `reject`
    send: (action) => {
      rm.send(action);
      return true;
    },
    ready: rm.ready,
  };
  // Quem já pediu revanche, entre os que continuam na sala. Some quando estou
  // sozinho: "1 de 1 quer jogar de novo" não informa nada.
  const naSala = rm.lobby?.seats.filter((s) => s.connected) ?? [];
  const querem = naSala.filter((s) => s.readyForNext).length;
  return (
    <MatchStage
      feed={feed}
      onExit={onExit}
      className="online-screen"
      waiting={<OnlineWait text="Entrando na partida…" />}
      podiumActions={
        <>
          {naSala.length > 1 && querem > 0 && (
            <p className="rematch-count">
              {querem} de {naSala.length} querem jogar de novo
            </p>
          )}
          <button className="btn btn-battle" onClick={onRematch}>
            Jogar de novo
          </button>
          <button className="btn" onClick={onExit}>
            Sair
          </button>
        </>
      }
    />
  );
}

// ── Lobby (sala por código) ──────────────────────────────────────────────────
function Lobby({ rm, onExit }: { rm: ReturnType<typeof useRemoteMatch>; onExit(): void }) {
  const lobby = rm.lobby!;
  const conectados = lobby.seats.filter((s) => s.connected);
  const humans = conectados.length;
  // Host = menor assento conectado (mesma regra do servidor, em lobby.ts): quem
  // criou a sala pode ter saído, e a sala não pode ficar sem quem inicie.
  const isHost = conectados.length > 0 && rm.seatId === conectados[0].seatId;
  // Revanche: a sala já jogou. O lobby volta a ser o ponto de partida; o visto
  // ou a ampulheta por assento mostra quem já voltou do resultado, mas nada começa sozinho —
  // quem inicia é o anfitrião (ou a sala enche com 4 humanos).
  const revanche = lobby.matchNonce > 0;
  return (
    <div className="online-screen online-lobby">
      <ArenaBackdrop />
      <div className="online-card">
        <div className="ol-header">
          <span className="ol-title">{revanche ? 'Próxima partida' : 'Sala'}</span>
          <span className="lobby-count">{humans}/4</span>
        </div>

        <div className="online-code">
          <span className="online-code-label">Código</span>
          <span className="online-code-value">{lobby.code}</span>
          <ShareCode code={lobby.code} />
        </div>

        <ul className="online-seats">
          {lobby.seats.map((s) => (
            <li
              key={s.seatId}
              className={`online-seat${s.seatId === rm.seatId ? ' online-seat-me' : ''}${s.connected ? '' : ' online-seat-empty'}`}
            >
              <span className="online-seat-n">{s.seatId + 1}</span>
              <span className="online-seat-name">
                {s.seatId === rm.seatId ? 'Você' : s.connected ? s.displayName : 'aguardando…'}
              </span>
              {revanche && s.connected && (
                <span className="online-seat-ready" title={s.readyForNext ? 'voltou para a sala' : 'ainda no resultado'}>
                  <PixelIcon name={s.readyForNext ? 'check' : 'hourglass'} size={18} />
                </span>
              )}
            </li>
          ))}
        </ul>

        <p className="online-hint">
          {revanche
            ? isHost
              ? 'Toque em Iniciar para a próxima. Mesmo código — chame mais gente ou espere quem caiu voltar; assentos vazios viram bots.'
              : 'Aguardando o anfitrião iniciar a próxima. O código é o mesmo.'
            : humans < 4
              ? 'Compartilhe o código. Assentos vazios viram bots ao iniciar.'
              : 'Sala cheia — vai começar!'}
        </p>

        <div className="online-actions">
          {isHost && (
            <button className="btn btn-battle" onClick={() => rm.start()}>Iniciar</button>
          )}
          <button className="btn" onClick={onExit}>Sair</button>
        </div>
      </div>
    </div>
  );
}

/**
 * Compartilhar a sala: o link já entra com o código preenchido (?sala=XXXX). No
 * celular abre a folha de compartilhamento do sistema (WhatsApp etc.); sem ela,
 * copia o link. O código também segue grande na tela, para ler em voz alta.
 */
function ShareCode({ code }: { code: string }) {
  const [feito, setFeito] = useState<string | null>(null);
  useEffect(() => {
    if (!feito) return;
    const t = setTimeout(() => setFeito(null), 2000);
    return () => clearTimeout(t);
  }, [feito]);
  const url = `${location.origin}/?sala=${code}`;
  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Gatos Táticos', text: `Bora? Sala ${code}`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setFeito('Link copiado');
    } catch (e) {
      // cancelar a folha de compartilhamento não é erro
      if ((e as Error).name !== 'AbortError') setFeito('Não deu para copiar');
    }
  };
  return (
    <button className="btn btn-mini online-share" onClick={share}>
      {feito ?? 'Compartilhar'}
    </button>
  );
}

/** Espera de rede (conectando, entrando na partida): o quintal com um aviso
 *  e a pata pulando, em vez de uma tela vazia. */
function OnlineWait({ text }: { text: string }) {
  return (
    <div className="online-screen online-message">
      <ArenaBackdrop />
      <div className="online-card online-msg-card online-wait">
        <PixelIcon name="paw" size={36} className="online-wait-paw" />
        <p className="online-msg-title">{text}</p>
      </div>
    </div>
  );
}
