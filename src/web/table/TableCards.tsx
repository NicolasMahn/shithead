import type { Card } from '../../game/cards';
import type { Holding, PlayerTable } from '../../game/types';
import { CardBack, CardFace, SmallCardFace } from './CardFace';
import { cardName } from './presentation';
import styles from './TableCards.module.css';

interface Props {
  table: PlayerTable;
  /** What lies face down, or null for those who may not know. */
  blind: Holding['blind'] | null;
}

/** Somebody else's cards on the table, each open one on top of a face-down one. */
export function TableCards({ table, blind }: Props) {
  return (
    <span className={styles.row} data-shown={blind !== null}>
      {table.open.map((card, index) => (
        <span key={index} className={styles.slot}>
          {table.blind[index] && <BlindCard card={blind?.[index] ?? null} isCovered={!!card} />}
          {card && (
            <span
              key={card.id}
              className={styles.open}
              role="img"
              aria-label={cardName(card)}
              data-card={card.id}
            >
              <SmallCardFace card={card} />
            </span>
          )}
        </span>
      ))}
    </span>
  );
}

function BlindCard({ card, isCovered }: { card: Card | null; isCovered: boolean }) {
  return (
    <span
      className={styles.blind}
      role="img"
      aria-label={card ? `Verdeckt: ${cardName(card)}` : 'Verdeckte Karte'}
      data-card={card?.id}
    >
      {card ? <SmallCardFace card={card} isCovered={isCovered} /> : <CardBack />}
    </span>
  );
}

interface OwnProps {
  table: PlayerTable;
  selected: ReadonlySet<number>;
  /** The cards that can be played now. Null when that does not matter. */
  fitting: ReadonlySet<number> | null;
  selectable: readonly Card[];
  onOpen: (card: Card) => void;
  onBlind: ((index: number) => void) | null;
}

/** The player's own cards on the table, which can be chosen once it is their time. */
export function OwnTableCards({ table, selected, fitting, selectable, onOpen, onBlind }: OwnProps) {
  return (
    <div className={styles.row}>
      {table.open.map((card, index) => (
        <span key={index} className={styles.slot}>
          {table.blind[index] && (
            <button
              type="button"
              className={styles.blind}
              disabled={!onBlind}
              aria-label={`Verdeckte Karte ${index + 1}`}
              onClick={() => onBlind?.(index)}
            >
              <CardBack />
            </button>
          )}
          {card && (
            <button
              key={card.id}
              type="button"
              className={styles.open}
              disabled={!selectable.includes(card) && !selected.has(card.id)}
              aria-label={cardName(card)}
              aria-pressed={selected.has(card.id)}
              data-card={card.id}
              data-fits={fitting === null || fitting.has(card.id)}
              onClick={() => onOpen(card)}
            >
              <CardFace card={card} />
            </button>
          )}
        </span>
      ))}
    </div>
  );
}
