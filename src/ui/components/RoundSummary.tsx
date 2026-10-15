import { unitById } from '../../core/data.js';
import type { RoundResult } from '../../core/types.js';
import { PixelIcon } from './PixelIcon.js';

interface Props {
  round: RoundResult;
  /** o jogador desta tela (assento humano offline, meu assento online) */
  meId: number;
  /** nome de exibição — "Você" para `meId` */
  nameOf(id: number): string;
  placementOf(id: number): number | null;
  /** offline: o jogador fecha. Ausente (online) = passivo, quem avança é o servidor */
  onContinue?(): void;
}

/**
 * Resumo da rodada: as batalhas dos 4 jogadores, o dano de cada um, o prêmio
 * PvE e as eliminações. Um componente para as duas telas de partida — o
 * resumo online era uma cópia que tinha perdido o dano e o prêmio no caminho.
 */
export function RoundSummary({ round, meId, nameOf, placementOf, onContinue }: Props) {
  // Prêmio da rodada PvE do jogador (v0.17): fecha a atribuição para quem pulou
  // a animação do reveal.
  const meuLoot = round.battles.find((b) => b.pairing.a === meId && b.loot)?.loot ?? null;
  return (
    <div className={`overlay${onContinue ? '' : ' overlay-passive'}`}>
      <div className="overlay-card">
        <h2 className="overlay-title">
          <span className="overlay-ribbon">Rodada {round.round}</span>
        </h2>
        <ul className="sum-list">
          {round.battles.map((b, i) => {
            const mine = b.pairing.a === meId || b.pairing.b === meId;
            // Rodada PvE (creeps): o oponente é a leva, não um jogador.
            if (b.pairing.wave) {
              const won = b.result.winner === 'A';
              return (
                <li key={i} className={`sum-row${mine ? ' sum-me' : ''}`}>
                  <Side name={nameOf(b.pairing.a)} win={won} />
                  <span className="sum-vs">
                    <PixelIcon name="mouse" size={18} title="rodada contra creeps" />
                  </span>
                  <Side name={b.pairing.wave} win={!won} />
                </li>
              );
            }
            const w = b.result.winner;
            return (
              <li key={i} className={`sum-row${mine ? ' sum-me' : ''}`}>
                <Side name={nameOf(b.pairing.a)} win={w === 'A'} dmg={b.damage.a} />
                <span className="sum-vs">
                  {w === 'draw' ? <span className="sum-draw">empate</span> : <PixelIcon name="swords" size={18} />}
                </span>
                <Side name={nameOf(b.pairing.b)} win={w === 'B'} dmg={b.damage.b} ghost={b.pairing.ghost} />
              </li>
            );
          })}
        </ul>
        {meuLoot && (
          <p className="sum-note">
            <PixelIcon name="box" size={18} />
            {meuLoot.kind === 'perdido'
              ? `${unitById(meuLoot.unitId).nome} escapou (banco cheio)`
              : `Prêmio: ${unitById(meuLoot.unitId).nome}${meuLoot.kind === 'fusao' ? ` ★${meuLoot.stars}` : ''}`}
          </p>
        )}
        {round.eliminated.length > 0 && (
          <p className="sum-note sum-elim">
            <PixelIcon name="skull" size={18} />
            {round.eliminated.map((id) => `${nameOf(id)} (${placementOf(id)}º)`).join(', ')}
          </p>
        )}
        {onContinue ? (
          <button className="btn btn-battle" onClick={onContinue}>
            Continuar
          </button>
        ) : (
          <p className="online-hint">próxima rodada em instantes…</p>
        )}
      </div>
    </div>
  );
}

/** Um lado da batalha: o nome (ouro se venceu) e o dano que levou. */
function Side({ name, win, dmg = 0, ghost }: { name: string; win: boolean; dmg?: number; ghost?: boolean }) {
  return (
    <span className={`sum-side${win ? ' sum-win' : ''}`}>
      <span className="sum-name">{name}</span>
      {ghost && <PixelIcon name="ghost" size={18} title="fantasma: não leva dano" />}
      {dmg > 0 && (
        <span className="sum-dmg" title={`perdeu ${dmg} de vida`}>
          −{dmg}
          <PixelIcon name="heart" size={18} />
        </span>
      )}
    </span>
  );
}
