import type { PlayerView } from '../../game/types';
import type { SeatView } from '../../shared/protocol';
import styles from './sheets.module.css';
import { Turd } from './Turd';

interface Props {
  view: PlayerView;
  seats: readonly (SeatView | null)[];
}

const MOST_SHOWN = 5;

/** How often everybody was the shithead so far. */
export function Tally({ view, seats }: Props) {
  return (
    <ul className={styles.tally}>
      {seats.map((occupant, seat) => {
        const losses = view.results.filter((shithead) => shithead === seat).length;
        return (
          <li key={seat} data-me={seat === view.seat}>
            <span>{occupant?.name}</span>
            <span className={styles.losses} role="img" aria-label={`${losses} mal Shithead`}>
              {Array.from({ length: Math.min(losses, MOST_SHOWN) }, (_, index) => (
                <Turd key={index} size={22} />
              ))}
              {losses > MOST_SHOWN && losses}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
