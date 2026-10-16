import { useEffect, useRef, useState, type ReactNode } from 'react';
import { iconUrl, type IconName } from '../icons/pixel.js';
import { PixelIcon } from './PixelIcon.js';
import {
  markTipShown,
  markTipUnderstood,
  nextTip,
  setTipsEnabled,
  subscribeTips,
  tipsEnabled,
  tipsPending,
  type Tip,
} from '../tips.js';

interface Props {
  /** rodada atual — piso das dicas (ver tips.ts) */
  round: number;
  /** só na preparação: na batalha a tela já tem os overlays dela */
  active: boolean;
}

/**
 * Coach de onboarding: uma dica por preparação. "Entendi" a aposenta; um toque
 * no resto da caixa só a tira da frente nesta rodada (ela volta na próxima
 * partida, até 3 aparições — ver tips.ts).
 *
 * Componente único para as duas telas — offline e online mostram a MESMA fila e
 * compartilham o localStorage, então quem aprendeu jogando contra bots não
 * reaprende no online.
 */
export function TipCoach({ round, active }: Props) {
  const [tip, setTip] = useState<Tip | null>(null);
  const [enabled, setEnabled] = useState(tipsEnabled);
  // dicas que já apareceram NESTA partida. O componente remonta a cada partida
  // (a offline com a tela, a online pela key={matchNonce}), então este ref é o
  // que dá sentido a "uma aparição por partida" no contador.
  const jaNestaPartida = useRef<Set<string>>(new Set());
  // Dica escolhida para a rodada. Guardada para a decisão não ser refeita a cada
  // re-render: sem isso, o StrictMode (que roda o efeito duas vezes) e o próprio
  // 💡 (desligar e religar) consumiriam duas dicas na mesma rodada.
  const daRodada = useRef<{ round: number; tip: Tip | null } | null>(null);

  useEffect(() => subscribeTips(() => setEnabled(tipsEnabled())), []);

  useEffect(() => {
    if (!active || !enabled) {
      setTip(null);
      return;
    }
    if (daRodada.current?.round !== round) {
      const t = nextTip(round, jaNestaPartida.current);
      if (t) {
        jaNestaPartida.current.add(t.id);
        markTipShown(t.id);
      }
      daRodada.current = { round, tip: t };
    }
    setTip(daRodada.current.tip);
  }, [active, round, enabled]);

  if (!active || !enabled || !tip) return null;

  // Esconde nesta rodada sem aposentar (o contador da partida já foi somado).
  const hide = () => {
    daRodada.current = { round, tip: null };
    setTip(null);
  };
  const understood = () => {
    markTipUnderstood(tip.id);
    hide();
  };
  return (
    <div className="tip-coach" onClick={hide}>
      <PixelIcon name="bulb" size={27} className="tip-icon" />
      <span className="tip-text">{withIcons(tip.text)}</span>
      <button
        type="button"
        className="tip-dismiss"
        onClick={(e) => {
          e.stopPropagation();
          understood();
        }}
      >
        Entendi
      </button>
    </div>
  );
}

/** `{nome}` no texto da dica → o ícone pixel de mesmo nome, na linha do texto. */
function withIcons(text: string): ReactNode[] {
  return text.split(/\{(\w+)\}/).map((part, i) => {
    if (i % 2 === 0) return part;
    // nome desconhecido fica como texto: melhor que um ícone quebrado
    try {
      iconUrl(part as IconName);
    } catch {
      return `{${part}}`;
    }
    return <PixelIcon key={i} name={part as IconName} size={18} className="tip-inline-icon" />;
  });
}

/**
 * Liga/desliga as dicas, ao lado do mudo no HUD. Autossuficiente de propósito:
 * as duas telas montam a PlayersBar e nenhuma precisa carregar este estado.
 *
 * Some quando não há mais dica pendente E elas estão ligadas — aí o botão não
 * faria nada, e a barra superior é justamente onde falta espaço. Com as dicas
 * desligadas ele fica, senão desligar seria irreversível.
 */
export function TipsToggle() {
  const [on, setOn] = useState(tipsEnabled);
  const [pending, setPending] = useState(tipsPending);
  useEffect(
    () =>
      subscribeTips(() => {
        setOn(tipsEnabled());
        setPending(tipsPending());
      }),
    [],
  );
  if (on && !pending) return null;
  return (
    <button
      type="button"
      className={`tips-toggle${on ? '' : ' tips-off'}`}
      onClick={() => setTipsEnabled(!on)}
      aria-label={on ? 'Desligar dicas' : 'Ligar dicas'}
      title={on ? 'Dicas ligadas — toque para desligar' : 'Dicas desligadas — toque para ligar'}
    >
      <PixelIcon name="bulb" size={18} />
    </button>
  );
}
