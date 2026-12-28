import type { Card } from '../../game/cards';
import { CardFace } from '../table/CardFace';
import styles from './CardFan.module.css';

const FAN: Card[] = [
  { id: 1, rank: '2', suit: 'spades' },
  { id: 2, rank: '3', suit: 'hearts' },
  { id: 3, rank: '7', suit: 'clubs' },
  { id: 4, rank: '8', suit: 'diamonds' },
  { id: 5, rank: '10', suit: 'spades' },
];

export function CardFan() {
  return (
    <div className={styles.fan} aria-hidden="true">
      {FAN.map((card) => (
        <div key={card.id} className={styles.card}>
          <CardFace card={card} />
        </div>
      ))}
    </div>
  );
}
