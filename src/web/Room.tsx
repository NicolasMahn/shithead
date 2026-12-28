import { useEffect, useState, useSyncExternalStore } from 'react';
import { RoomConnection } from './connection';
import { Lobby } from './lobby/Lobby';
import { animateCards } from './table/animateCards';
import { Table } from './table/Table';
import styles from './Room.module.css';

interface Props {
  code: string;
  token: string;
  onLeave: () => void;
  onUnknown: () => void;
}

export function Room({ code, token, onLeave, onUnknown }: Props) {
  const [connection] = useState(() => new RoomConnection(code, token, animateCards));
  const state = useSyncExternalStore(connection.subscribe, connection.current);
  const { room, status } = state;
  /** Nothing can be sent now, or the answer to the last move is not here yet. */
  const isWaiting = state.isWaiting || status !== 'open';

  useEffect(() => {
    if (status === 'unknown') onUnknown();
  }, [status, onUnknown]);

  const leave = () => {
    connection.send({ type: 'leave' });
    onLeave();
  };

  return (
    <>
      {status === 'lost' && (
        <p className={styles.lost} role="status">
          Verbindung weg, ich versuche es weiter …
        </p>
      )}
      {room?.game ? (
        <Table
          // Card ids repeat in every round, so nothing chosen may survive into the next one.
          key={room.game.round}
          room={room}
          game={room.game}
          refusal={state.refusal}
          isWaiting={isWaiting}
          send={connection.send}
          onLeave={leave}
        />
      ) : (
        room && <Lobby room={room} isWaiting={isWaiting} send={connection.send} onLeave={leave} />
      )}
    </>
  );
}
