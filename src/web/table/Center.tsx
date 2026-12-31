import { Bomb, Flame } from 'lucide-react';
import type { CSSProperties } from 'react';
import { cardToBeat, FOUR, isBomb, runOf } from '../../game/rules';
import type { PlayerView, TableEvent } from '../../game/types';
import type { SeatView } from '../../shared/protocol';
import { CardBack, CardChip, CardFace } from './CardFace';
import styles from './Center.module.css';
import { cardName, nameOf } from './presentation';

interface Props {
  view: PlayerView;
  seats: readonly (SeatView | null)[];
  /** Plays the chosen cards, or null when there is nothing to play. */
  onPile: (() => void) | null;
}

const EVENTS_SHOWN = 3;
const CARDS_SHOWN = 4;

/** The stock, the pile, what is burned, and what just happened. */
export function Center({ view, seats, onPile }: Props) {
  const { stock, burned, events } = view;
  return (
    <div className={styles.center}>
      <div className={styles.side} role="img" aria-label={`Noch ${stock} Karten im Nachziehstapel`}>
        <span className={styles.deck} data-place="stock">
          {stock > 0 && <CardBack />}
        </span>
        {stock > 0 && <span className={styles.count}>{stock}</span>}
      </div>

      <Pile view={view} onPile={onPile} />

      <div className={styles.side} role="img" aria-label={`${burned} Karten sind verbrannt`}>
        <span className={styles.deck} data-place="burned">
          {burned > 0 && <Flame size={34} strokeWidth={1.6} />}
        </span>
        {burned > 0 && <span className={styles.count}>{burned}</span>}
      </div>

      <ol className={styles.events} aria-live="polite">
        {events.slice(-EVENTS_SHOWN).map((event, index, shown) => (
          <li key={event.id} data-latest={index === shown.length - 1}>
            <EventText event={event} me={view.seat} seats={seats} />
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The last cards side by side, back to the one that counts when a 3 hides it. */
function Pile({ view, onPile }: Pick<Props, 'view' | 'onPile'>) {
  const { pile, options, status } = view;
  const target = cardToBeat(pile, options);
  const isHidden = target !== null && target !== pile.at(-1);
  const first = Math.min(pile.length - CARDS_SHOWN, isHidden ? pile.indexOf(target) : pile.length);
  const shown = pile.slice(Math.max(first, 0));
  return (
    <button
      type="button"
      className={styles.pile}
      disabled={!onPile}
      onClick={onPile ?? undefined}
      aria-label={
        pile.length === 0
          ? 'Der Stapel ist leer'
          : `Stapel mit ${pile.length} Karten, oben liegt ${pile.slice(-1).map(cardName).join('')}`
      }
      data-place="pile"
      data-status={status.phase}
      data-pile
    >
      {shown.map((card) => (
        <span
          key={card.id}
          className={styles.card}
          data-card={card.id}
          data-counts={isHidden && card === target}
          style={{ '--tilt': `${((card.id * 37) % 11) - 5}deg` } as CSSProperties}
        >
          <CardFace card={card} />
        </span>
      ))}
      {pile.length > 1 && <span className={styles.count}>{pile.length}</span>}
      {status.phase === 'burn' && (
        <span className={styles.flame}>
          {runOf(pile) >= FOUR ? <Bomb className={styles.bomb} size={84} /> : <Flame size={64} />}
        </span>
      )}
    </button>
  );
}

// eslint-disable-next-line complexity
function EventText({
  event,
  me,
  seats,
}: {
  event: TableEvent;
  me: number;
  seats: readonly (SeatView | null)[];
}) {
  const isMe = event.seat === me;
  const who = isMe ? 'Du' : nameOf(seats, event.seat);
  switch (event.type) {
    case 'began':
      return (
        <>
          {who} {isMe ? 'fängst' : 'fängt'} an
          {event.card && (
            <>
              {' '}
              mit der niedrigsten Karte <CardChip card={event.card} />
            </>
          )}
        </>
      );
    case 'played': {
      const cards = event.cards.map((card) => <CardChip key={card.id} card={card} />);
      if (isBomb(event.cards)) {
        return (
          <>
            {who} {isMe ? 'wirfst' : 'wirft'} eine Bombe {cards}
          </>
        );
      }
      if (event.isThrownIn) {
        return (
          <>
            {who} {isMe ? 'wirfst' : 'wirft'} {cards} rein
          </>
        );
      }
      if (event.from === 'blind') {
        return (
          <>
            {who} {isMe ? 'deckst' : 'deckt'} {cards} auf
          </>
        );
      }
      return (
        <>
          {who} {isMe ? 'legst' : 'legt'} {cards}
        </>
      );
    }
    case 'burned':
      return `${event.count} ${event.count === 1 ? 'Karte verbrennt' : 'Karten verbrennen'}`;
    case 'skipped':
      return `${who} setzt aus`;
    case 'turned':
      return `${who} ${isMe ? 'drehst' : 'dreht'} die Richtung um`;
    case 'took':
      return `${who} ${isMe ? 'nimmst' : 'nimmt'} ${event.count} ${event.count === 1 ? 'Karte' : 'Karten'}`;
    case 'spared':
      return 'Die Runde dauert schon so lange, dass der Stapel verbrennt';
    case 'finished':
      return `${who} ${isMe ? 'bist' : 'ist'} raus`;
  }
}
