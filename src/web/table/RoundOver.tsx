import { useEffect, useState } from 'react';
import type { Seat } from '../../game/options';
import type { PlayerView } from '../../game/types';
import type { Reaction, RoomView, Wish } from '../../shared/protocol';
import type { Reactions } from '../connection';
import { BadConnection } from '../ui/BadConnection';
import { Button } from '../ui/Button';
import { Sheet } from '../ui/Sheet';
import { listNames, nameOf } from './presentation';
import { ReactionPicker } from './Reactions';
import styles from './sheets.module.css';
import { Tally } from './Tally';
import { Turd } from './Turd';

interface Props {
  room: RoomView;
  game: PlayerView;
  shithead: Seat;
  isWaiting: boolean;
  send: (wish: Wish) => void;
  isStruggling: boolean;
  reactions: Reactions;
  onReact: ((reaction: Reaction) => void) | null;
}

/** The result covers the pile. Everybody wants to see the card that ended the round first. */
const LAST_LOOK_MS = 2000;

export function RoundOver({
  room,
  game,
  shithead,
  isWaiting,
  isStruggling,
  reactions,
  send,
  onReact,
}: Props) {
  const [isShown, setIsShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsShown(true), LAST_LOOK_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!isShown) return null;

  const isReady = room.ready.includes(room.seat);
  const missing = room.seats.flatMap((seat, index) =>
    seat?.kind === 'human' && seat.connected && !room.ready.includes(index) ? [seat.name] : [],
  );
  return (
    <Sheet label="Ergebnis der Runde">
      <div className={styles.result}>
        {isStruggling && <BadConnection />}
        <span className={styles.trophy}>
          <Turd size={92} />
        </span>
        <p className={styles.headline}>
          {shithead === game.seat
            ? 'Du bist der Shithead!'
            : `${nameOf(room.seats, shithead)} ist der Shithead!`}
        </p>
        <Tally view={game} seats={room.seats} reactions={reactions} />
        <Button
          tone="primary"
          disabled={isReady || isWaiting}
          onClick={() => send({ type: 'nextRound', round: game.round })}
        >
          {isReady && missing.length > 0 ? `Warten auf ${listNames(missing)} …` : 'Noch eine Runde'}
        </Button>
        <Button disabled={isWaiting} onClick={() => send({ type: 'leave' })}>
          Tisch verlassen
        </Button>
        {/* Last, because a sheet puts the focus on its first button. */}
        <div className={styles.react}>
          {/* The tally already shows the player's own reaction. */}
          <ReactionPicker
            isShithead={shithead === game.seat}
            onPick={reactions.has(room.seat) ? null : onReact}
            opensDown
          />
        </div>
      </div>
    </Sheet>
  );
}
