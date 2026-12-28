import { faultOf, openCardsOf } from '../game/rules';
import type { Action, PlayerView } from '../game/types';
import type { RoomView, Wish } from '../shared/protocol';

/**
 * Whether the table shows that a wish has not come true yet. When in doubt it has not: the server
 * refuses what comes twice or too late, and says so.
 */
export function isPending(wish: Wish, before: RoomView | null, room: RoomView): boolean {
  // Every round deals the same cards again.
  if (before?.game?.round !== room.game?.round) return false;
  switch (wish.type) {
    case 'sit':
      return room.seats[wish.seat] === null;
    case 'start':
      return room.game === null;
    case 'play':
      return room.game !== null && isUnplayed(wish.action, wish.move, room.game);
    case 'nextRound':
      return room.game?.status.phase === 'over' && !room.ready.includes(room.seat);
    case 'botLevel':
      return room.botLevel !== wish.level;
    case 'standIn': {
      const absent = room.seats[wish.seat];
      return absent?.kind === 'human' && !absent.connected && !absent.standIn;
    }
  }
}

function isUnplayed(action: Action, move: number, game: PlayerView): boolean {
  switch (action.type) {
    case 'play': {
      const own = [...game.hand, ...openCardsOf(game)];
      return action.cards.every((card) => own.some(({ id }) => id === card));
    }
    case 'reveal':
      return game.tables[game.seat]?.blind[action.index] ?? false;
    case 'take':
      return game.move === move;
    case 'swap':
    case 'ready':
      return faultOf(game, action) === null;
  }
}
