import { useEffect, useState, useSyncExternalStore } from 'react';
import { RoomConnection } from './connection';
import { Lobby } from './lobby/Lobby';
import { animateCards } from './table/animateCards';
import { Table } from './table/Table';
import { BadConnection } from './ui/BadConnection';

interface Props {
  code: string;
  token: string;
  onLeave: () => void;
  onUnknown: () => void;
}

export function Room({ code, token, onLeave, onUnknown }: Props) {
  const [connection] = useState(() => new RoomConnection(code, token, animateCards));
  const state = useSyncExternalStore(connection.subscribe, connection.current);
  const { room, status, wish } = state;
  const isConnected = status === 'open';

  useEffect(() => {
    if (status === 'unknown') onUnknown();
  }, [status, onUnknown]);

  const leave = () => {
    connection.leave();
    onLeave();
  };

  return (
    <>
      {(!isConnected || wish) && !room?.game && <BadConnection />}
      {room?.game ? (
        <Table
          // Card ids repeat in every round, so nothing chosen may survive into the next one.
          key={room.game.round}
          room={room}
          game={room.game}
          refusal={state.refusal}
          wish={wish}
          send={connection.send}
          isConnected={isConnected}
          onLeave={leave}
        />
      ) : (
        room && (
          <Lobby
            room={room}
            isWaiting={wish !== null}
            send={connection.send}
            isConnected={isConnected}
            onLeave={leave}
          />
        )
      )}
    </>
  );
}
