import type { Card } from '../../game/cards';
import styles from './CardFace.module.css';
import { rankLabel, suitTone } from './presentation';
import { SuitIcon } from './SuitIcon';

/** The front of a card. Its size comes from `--card`, the width set by whoever shows it. */
export function CardFace({ card }: { card: Card }) {
  return (
    <span className={styles.card} style={{ color: suitTone(card.suit) }}>
      <span className={styles.corner}>
        {rankLabel(card.rank)}
        <SuitIcon suit={card.suit} />
      </span>
      <span className={styles.center}>
        <SuitIcon suit={card.suit} />
      </span>
    </span>
  );
}

interface SmallProps {
  card: Card;
  /** Another card lies on its lower part, so the rank moves up. */
  isCovered?: boolean;
}

/** A card too small for more than its rank, which is all that counts in this game. */
export function SmallCardFace({ card, isCovered = false }: SmallProps) {
  return (
    <span
      className={`${styles.card} ${styles.small}`}
      data-covered={isCovered}
      style={{ color: suitTone(card.suit) }}
    >
      {rankLabel(card.rank)}
    </span>
  );
}

export function CardBack() {
  return <span className={styles.back} />;
}

/** A card in the middle of a sentence. */
export function CardChip({ card }: { card: Card }) {
  return (
    <span className={styles.chip} style={{ color: suitTone(card.suit) }}>
      {rankLabel(card.rank)}
      <SuitIcon suit={card.suit} />
    </span>
  );
}
