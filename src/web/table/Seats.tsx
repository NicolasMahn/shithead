import { Bot, Check, WifiOff } from 'lucide-react';
import type { CSSProperties } from 'react';
import { seatsFrom } from '../../game/options';
import type { Card } from '../../game/cards';
import type { PlayerView } from '../../game/types';
import type { SeatView } from '../../shared/protocol';
import type { Reactions } from '../connection';
import { CardBack, SmallCardFace } from './CardFace';
import { cardName, isShithead, sortedHand } from './presentation';
import { ReactionBubble } from './Reactions';
import styles from './Seats.module.css';
import { TableCards } from './TableCards';
import { Turd } from './Turd';

interface Props {
  view: PlayerView;
  seats: readonly (SeatView | null)[];
  reactions: Reactions;
}

/** The other players in playing order, starting with whoever comes after you. */
export function Seats({ view, seats, reactions }: Props) {
  const { options, seat: me, status, tables, holdings, finished, results } = view;
  const [, ...others] = seatsFrom(options.players, me);
  // The badge waits for the next round. Until then the result says who lost.
  const lastShithead = results.at(status.phase === 'over' ? -2 : -1);
  return (
    <ul className={styles.seats}>
      {/* eslint-disable-next-line complexity */}
      {others.map((seat) => {
        const occupant = seats[seat];
        const table = tables[seat];
        const reaction = reactions.get(seat);
        const holding = holdings?.[seat];
        if (!occupant || !table) return null;
        const isActive =
          (status.phase === 'play' && status.turn === seat) ||
          (status.phase === 'bust' && status.seat === seat);
        const isAway = !occupant.connected && !occupant.standIn;
        const isBot = occupant.kind === 'bot' || occupant.standIn;
        const isDone =
          finished.includes(seat) || (status.phase === 'swap' && status.ready.includes(seat));
        return (
          <li
            key={seat}
            className={styles.seat}
            aria-label={occupant.name}
            data-active={isActive}
            data-away={isAway || finished.includes(seat)}
          >
            {holding ? (
              <ShownHand hand={sortedHand(holding.hand, options)} place={`seat-${seat}`} />
            ) : (
              <HeldCards
                count={table.hand}
                widest={others.length > 3 ? NARROW_ANGLE : WIDE_ANGLE}
                place={`seat-${seat}`}
              />
            )}
            <TableCards table={table} blind={holding?.blind ?? null} />
            <span className={styles.name}>
              {isAway ? (
                <WifiOff size={14} aria-label="nicht verbunden" />
              ) : (
                isBot && <Bot size={14} className={styles.bot} aria-label="Bot" />
              )}
              <span>{occupant.name}</span>
              {isDone && (
                <Check
                  size={14}
                  strokeWidth={3}
                  aria-label={finished.includes(seat) ? 'ist raus' : 'ist bereit'}
                />
              )}
              {seat === lastShithead && <Turd size={18} label="Shithead der letzten Runde" />}
            </span>
            {reaction && (
              <span className={styles.reaction}>
                <ReactionBubble
                  name={occupant.name}
                  isShithead={isShithead(view, seat)}
                  reaction={reaction}
                />
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const WIDE_ANGLE = 32;
/** More neighbours have less room each. */
const NARROW_ANGLE = 20;
/** Keeps two cards apart enough to be told from one. A full fan moves the cards closer together. */
const ANGLE_PER_CARD = 8;

/** A hand as the others at the table see it: one back for every card, and how many they are. */
function HeldCards({ count, widest, place }: { count: number; widest: number; place: string }) {
  const reach = Math.min(widest, (count - 1) * ANGLE_PER_CARD);
  return (
    <span className={styles.held} data-place={place}>
      {Array.from({ length: count }, (_, index) => {
        const angle = count > 1 ? reach * ((2 * index) / (count - 1) - 1) : 0;
        return (
          <span
            key={index}
            className={styles.back}
            style={{ '--angle': `${angle}deg` } as CSSProperties}
          >
            <CardBack />
          </span>
        );
      })}
      {count > 0 && (
        <span key={`count-${count}`} className={styles.count} aria-label={`${count} Handkarten`}>
          {count}
        </span>
      )}
    </span>
  );
}

/** A hand as those see it who are out. Its rows overlap, so that a big one stays short. */
function ShownHand({ hand, place }: { hand: readonly Card[]; place: string }) {
  return (
    <span className={styles.shown} data-place={place}>
      {hand.map((card) => (
        <span
          key={card.id}
          className={styles.strip}
          role="img"
          aria-label={cardName(card)}
          data-card={card.id}
        >
          <SmallCardFace card={card} isCovered />
        </span>
      ))}
    </span>
  );
}
