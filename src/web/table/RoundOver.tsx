import type { Seat } from '../../game/options';
import type { PlayerView } from '../../game/types';
import type { RoomView, Wish } from '../../shared/protocol';
import { BadConnection } from '../ui/BadConnection';
import { Button } from '../ui/Button';
import { Sheet } from '../ui/Sheet';
import { listNames, nameOf } from './presentation';
import styles from './sheets.module.css';
import { Tally } from './Tally';
import { Turd } from './Turd';

interface Props {
  room: RoomView;
  game: PlayerView;
  shithead: Seat;
  isWaiting: boolean;
  send: (wish: Wish) => void;
  isConnected: boolean;
  onLeave: () => void;
}

export function RoundOver({ room, game, shithead, isWaiting, isConnected, send, onLeave }: Props) {
  const isReady = room.ready.includes(room.seat);
  const missing = room.seats.flatMap((seat, index) =>
    seat?.kind === 'human' && seat.connected && !room.ready.includes(index) ? [seat.name] : [],
  );
  return (
    <Sheet label="Ergebnis der Runde">
      <div className={styles.result}>
        {(!isConnected || isWaiting) && <BadConnection />}
        <span className={styles.trophy}>
          <Turd size={92} />
        </span>
        <p className={styles.headline}>
          {shithead === game.seat
            ? 'Du bist der Shithead!'
            : `${nameOf(room.seats, shithead)} ist der Shithead!`}
        </p>
        <Tally view={game} seats={room.seats} />
        <Button
          tone="primary"
          disabled={isReady || isWaiting}
          onClick={() => send({ type: 'nextRound' })}
        >
          {isReady && missing.length > 0 ? `Warten auf ${listNames(missing)} …` : 'Noch eine Runde'}
        </Button>
        <Button disabled={!isConnected} onClick={onLeave}>
          Tisch verlassen
        </Button>
      </div>
    </Sheet>
  );
}
