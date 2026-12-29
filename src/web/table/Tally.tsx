import type { PlayerView } from '../../game/types';
import type { SeatView } from '../../shared/protocol';
import type { Reactions } from '../connection';
import { isShithead } from './presentation';
import { ReactionBubble } from './Reactions';
import styles from './sheets.module.css';
import { Turd } from './Turd';

interface Props {
  view: PlayerView;
  seats: readonly (SeatView | null)[];
  reactions: Reactions;
}

const MOST_SHOWN = 5;

/** How often everybody was the shithead so far. */
export function Tally({ view, seats, reactions }: Props) {
  return (
    <ul className={styles.tally}>
      {seats.map((occupant, seat) => {
        const losses = view.results.filter((shithead) => shithead === seat).length;
        const reaction = reactions.get(seat);
        return (
          <li key={seat} data-me={seat === view.seat}>
            <span>{occupant?.name}</span>
            {occupant && reaction && (
              <span className={styles.tallied}>
                <ReactionBubble
                  name={occupant.name}
                  isShithead={isShithead(view, seat)}
                  reaction={reaction}
                />
              </span>
            )}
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
