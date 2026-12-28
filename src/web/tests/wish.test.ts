import assert from 'node:assert/strict';
import { test } from 'node:test';
import { play, startNextRound } from '../../game/engine';
import { id, playing, seeded, table } from '../../game/tests/testing';
import type { Action, Game } from '../../game/types';
import { viewFor } from '../../game/view';
import type { RoomView, Wish } from '../../shared/protocol';
import { isPending } from '../wish';

/** What the first player sees. */
function roomWith(game: Game | null, change: Partial<RoomView> = {}): RoomView {
  const person = { name: 'Anna', kind: 'human' as const, connected: true, standIn: false };
  return {
    code: 'BBBBB',
    options: table({ players: ['', ''] }).options,
    seat: 0,
    seats: [person, null],
    game: game && viewFor(game, 0),
    botLevel: 'normal',
    ready: [],
    ...change,
  };
}

function assertSentOnce(before: Game, action: Action) {
  const wish: Wish = { type: 'play', move: before.round.move, action };
  const room = roomWith(before);
  assert.equal(isPending(wish, room, room), true, `${action.type} was lost`);
  const after = roomWith(play(before, 0, action));
  assert.equal(isPending(wish, room, after), false, `${action.type} came true`);
}

test('a move is to be sent again only if the table does not show it', () => {
  const swapping = table({
    players: ['4c 9h|5s', '5c|Kd', '7s|Ks'],
    status: { phase: 'swap', ready: [] },
  });
  const swap: Action = { type: 'swap', hand: id('9h'), open: id('5s') };
  assertSentOnce(swapping, swap);
  assertSentOnce(swapping, { type: 'ready' });

  const playingNow = table({ players: ['9c 5c|Jd', 'Kc 4h', '6c'], pile: '6d 7d' });
  assertSentOnce(playingNow, playing('5c'));
  assertSentOnce(playingNow, { type: 'take' });

  const blind = table({ players: ['||6c Kd', 'Kc 4h', '6s'], pile: '9d' });
  assertSentOnce(blind, { type: 'reveal', index: 0 });
});

test('cards that somebody else was faster than are sent again, so the server can say so', () => {
  const game = table({
    players: ['9c 9h Kc', '9d 4c', '6c'],
    pile: '8c 9s',
    status: { phase: 'play', turn: 1 },
  });
  const wish: Wish = { type: 'play', move: game.round.move, action: playing('9c 9h') };
  const after = play(game, 1, playing('9d'));
  assert.equal(isPending(wish, roomWith(game), roomWith(after)), true);
});

test('nothing is carried over into the next round', () => {
  const over = table({ players: ['', 'Kc'], status: { phase: 'over', shithead: 1 } });
  const wish: Wish = { type: 'nextRound' };
  assert.equal(isPending(wish, roomWith(over), roomWith(over)), true);
  assert.equal(isPending(wish, roomWith(over), roomWith(over, { ready: [0] })), false);
  const next = startNextRound(over, seeded(1));
  assert.equal(isPending(wish, roomWith(over), roomWith(next)), false);
});
