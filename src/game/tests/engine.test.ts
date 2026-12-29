import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseAction } from '../bot';
import {
  isSettling,
  LONG_ROUND,
  play,
  RuleError,
  settle,
  startGame,
  startNextRound,
} from '../engine';
import { DEFAULT_OPTIONS } from '../options';
import { playableCards, type Fault } from '../rules';
import type { Action, Game, Status } from '../types';
import { viewFor } from '../view';
import { codesOf, handOf, id, playing, seeded, table } from './testing';

const turnOf = ({ round }: Game) => (round.status.phase === 'play' ? round.status.turn : null);
const pileOf = ({ round }: Game) => codesOf(round.pile);
const swapping: Status = { phase: 'swap', ready: [] };

function refuses(game: Game, seat: number, action: Action, fault: Fault) {
  assert.throws(
    () => play(game, seat, action),
    (error) => error instanceof RuleError && error.fault === fault,
    `expected ${fault}`,
  );
}

test('everybody starts with three cards face down, three open and three in hand', () => {
  for (const [players, stock] of [
    [2, 34],
    [5, 7],
    [6, 50],
  ] as const) {
    const { round } = startGame({ ...DEFAULT_OPTIONS, players }, seeded(1));
    assert.equal(round.stock.length, stock);
    for (const { hand, open, blind } of round.holdings) {
      assert.deepEqual([hand.length, open.length, blind.length], [3, 3, 3]);
    }
  }
});

test('cards are exchanged until everybody is ready, then the lowest normal card begins', () => {
  let game = table({ players: ['3c 9c Kc|4d 10d Ad', '2h 6h Qh|5s 7s 8s'], status: swapping });
  refuses(game, 0, playing('9c'), 'stillSwapping');
  game = play(game, 0, { type: 'swap', hand: id('9c'), open: id('4d') });
  assert.equal(handOf(game, 0), '3c 4d Kc');
  assert.equal(codesOf(game.round.holdings[0]?.open ?? []), '9c 10d Ad');
  game = play(game, 0, { type: 'ready' });
  refuses(game, 0, { type: 'swap', hand: id('4d'), open: id('9c') }, 'swappingIsOver');
  game = play(game, 1, { type: 'ready' });
  // The 3 and the 2 are lower than the 4, but they are wild.
  assert.equal(turnOf(game), 0);
});

test('a card has to be at least as high as the one it goes on', () => {
  const game = table({ players: ['8c 9d Jc', '5h'], pile: '9c' });
  refuses(game, 0, playing('8c'), 'tooLow');
  refuses(game, 1, playing('5h'), 'notYourTurn');
  refuses(game, 0, playing('9d Jc'), 'cardsDiffer');
  assert.equal(pileOf(play(game, 0, playing('9d'))), '9c 9d');
});

test('the hand is refilled to three while there is a stock', () => {
  const game = table({ players: ['9c 9d 9h 9s Jc', '5h'], stock: 5 });
  const after = play(game, 0, playing('9c 9d 9h'));
  assert.equal(after.round.holdings[0]?.hand.length, 3);
  assert.equal(after.round.stock.length, 4);
});

test('a 2 goes on everything, and everything goes on a 2', () => {
  const game = play(table({ players: ['2c 5c', '4h 9h'], pile: 'Ac' }), 0, playing('2c'));
  assert.equal(pileOf(play(game, 1, playing('4h'))), 'Ac 2c 4h');
});

test('a 3 is invisible: the card underneath still counts', () => {
  const game = play(table({ players: ['3c 5c', 'Qh Kh'], pile: 'Kc' }), 0, playing('3c'));
  refuses(game, 1, playing('Qh'), 'tooLow');
  assert.equal(pileOf(play(game, 1, playing('Kh'))), 'Kc 3c Kh');
  const ordinary = { players: ['3c 5c', 'Qh'], pile: 'Kc', options: { invisibleThree: false } };
  refuses(table(ordinary), 0, playing('3c'), 'tooLow');
});

test('only a 7 or lower goes on a 7, apart from the wild cards', () => {
  const setup = { players: ['5c 7d 8c 10c', 'Qh'], pile: '7c 3h' };
  refuses(table(setup), 0, playing('8c'), 'tooHigh');
  for (const card of ['5c', '7d', '10c']) play(table(setup), 0, playing(card));
  const ordinary = table({ ...setup, options: { lowerSeven: false } });
  refuses(ordinary, 0, playing('5c'), 'tooLow');
  play(ordinary, 0, playing('8c'));
});

test('every 8 skips a player', () => {
  const setup = { players: ['8c 8d 5c', '9h', 'Jh', 'Qh'], pile: '6c' };
  assert.equal(turnOf(play(table(setup), 0, playing('8c'))), 2);
  assert.equal(turnOf(play(table(setup), 0, playing('8c 8d'))), 3);
  assert.equal(turnOf(play(table({ players: ['8c 5c', '9h'] }), 0, playing('8c'))), 0);
  const ordinary = table({ ...setup, options: { skippingEight: false } });
  assert.equal(turnOf(play(ordinary, 0, playing('8c'))), 1);
});

test('an invisible 3 passes an 8 on', () => {
  const setup = { players: ['3c 3d 5c', '9h', 'Jh', 'Qh'], pile: '8c' };
  assert.equal(turnOf(play(table(setup), 0, playing('3c'))), 2);
  assert.equal(turnOf(play(table(setup), 0, playing('3c 3d'))), 3);
  assert.equal(turnOf(play(table({ ...setup, pile: '8c 3h' }), 0, playing('3c'))), 2);
  assert.equal(turnOf(play(table({ ...setup, pile: '8c 9c' }), 0, playing('3c'))), 1);
  const ordinary = table({ ...setup, options: { skippingEight: false } });
  assert.equal(turnOf(play(ordinary, 0, playing('3c'))), 1);
});

test('a jack turns the direction around if the table wants that, and two of them do not', () => {
  const setup = { players: ['Jc Jd 5c', '9h', 'Kh', 'Qh'], options: { turningJack: true } };
  const turned = play(table(setup), 0, playing('Jc'));
  assert.equal(turnOf(turned), 3);
  assert.equal(turnOf(play(turned, 3, playing('Qh'))), 2);
  assert.equal(turnOf(play(table(setup), 0, playing('Jc Jd'))), 1);
  assert.equal(turnOf(play(table({ players: ['Jc 5c', '9h', 'Kh'] }), 0, playing('Jc'))), 1);
});

test('a 10 burns the pile, and whoever played it goes on', () => {
  const burning = play(table({ players: ['10c 5c', '9h'], pile: 'Kc Ac' }), 0, playing('10c'));
  assert.ok(isSettling(burning));
  assert.equal(pileOf(burning), 'Kc Ac 10c', 'it stays for everybody to see');
  refuses(burning, 0, playing('5c'), 'waitAMoment');
  const after = settle(burning);
  assert.equal(pileOf(after), '');
  assert.equal(turnOf(after), 0);
});

test('four of a kind burn the pile, also when several players put them there', () => {
  const game = table({ players: ['9c 5c', '9h Kh', '4s'], pile: 'Qc 9d 9s' });
  const three = play(game, 0, playing('9c'));
  assert.ok(!isSettling(three));
  const four = play(three, 1, playing('9h'));
  assert.ok(isSettling(four));
  assert.equal(turnOf(settle(four)), 1);
});

test('whoever completes four of a kind may do so out of turn and plays next', () => {
  const setup = { players: ['4c 6c', 'Kh', '9c 9h 5h'], pile: '9d 9s' };
  const game = table(setup);
  assert.equal(codesOf(playableCards(viewFor(game, 2))), '9c 9h');
  refuses(game, 2, playing('9c'), 'fourNeeded');
  refuses(game, 2, playing('5h'), 'notYourTurn');
  const after = settle(play(game, 2, playing('9c 9h')));
  assert.equal(turnOf(after), 2);
  const without = table({ ...setup, options: { throwingIn: false } });
  assert.deepEqual(playableCards(viewFor(without, 2)), []);
  refuses(without, 2, playing('9c 9h'), 'notYourTurn');
});

test('a bomb of four from the hand goes on everything, for those who wait only if the table wants it', () => {
  const setup = { players: ['5c 5d 5h 5s 9c', '6c 6d 6h 6s Jc', '4c'], pile: 'Kd' };
  const game = table(setup);
  refuses(game, 0, playing('5c 5d 5h'), 'bombNeeded');
  const own = play(game, 0, playing('5c 5d 5h 5s'));
  assert.ok(isSettling(own));
  assert.equal(turnOf(settle(own)), 0);

  assert.equal(codesOf(playableCards(viewFor(game, 1))), '6c 6d 6h 6s');
  refuses(game, 1, playing('6c 6d 6h'), 'bombNeeded');
  assert.equal(turnOf(settle(play(game, 1, playing('6c 6d 6h 6s')))), 1);
  const without = table({ ...setup, options: { throwingIn: false } });
  refuses(without, 1, playing('6c 6d 6h 6s'), 'notYourTurn');
  assert.ok(isSettling(play(without, 0, playing('5c 5d 5h 5s'))));

  // Somebody who can burn the pile in two ways may choose.
  const twice = table({ players: ['4c', '5c 5d 5h 5s 9c Jc'], pile: '9d 9h 9s' });
  assert.equal(codesOf(playableCards(viewFor(twice, 1))), '5c 5d 5h 5s 9c');
});

test('an open card can be thrown onto three equal cards while the hand and stock are full', () => {
  const setup = { players: ['Kh', '4c 5c 6c|Kc 9h 10c|7c 7d 7h'], pile: '9c 9d 9s', stock: 12 };
  const game = table(setup);
  const view = viewFor(game, 1);
  assert.equal(codesOf(playableCards(view)), '9h');
  assert.deepEqual(chooseAction(view, 'hard', seeded(1)), playing('9h'));
  const burning = play(game, 1, playing('9h'));
  const played = burning.round.events.find((event) => event.type === 'played');
  assert.equal(played?.from, 'open');
  assert.equal(played?.isThrownIn, true);
  const after = settle(burning);
  assert.equal(turnOf(after), 1);
  assert.equal(handOf(after, 1), '4c 5c 6c');
  assert.equal(after.round.stock.length, 12);
  assert.equal(after.round.holdings[1]?.open[1], null);
  assert.equal(after.round.holdings[1]?.blind[1]?.id, id('7d'));
  refuses(after, 1, { type: 'reveal', index: 1 }, 'openCardsFirst');

  const without = table({ ...setup, options: { throwingIn: false } });
  assert.deepEqual(playableCards(viewFor(without, 1)), []);
  refuses(without, 1, playing('9h'), 'notYourTurn');
});

test('only a complete bomb can use open cards early, even on your own turn', () => {
  const game = table({
    players: ['4c 5c 9c|9h 10c Kc|7c 7d 7h', 'Kh'],
    pile: '9d 9s',
    stock: 12,
    options: { throwingIn: false },
  });
  assert.equal(codesOf(playableCards(viewFor(game, 0))), '9c 9h');
  refuses(game, 0, playing('9h'), 'bombNeeded');
  refuses(game, 0, playing('10c'), 'handFirst');
  refuses(game, 0, playing('9h 9h'), 'cardIsGone');
  refuses(game, 0, playing('9c 10c'), 'cardsDiffer');
  assert.equal(pileOf(play(game, 0, playing('9c'))), '9d 9s 9c');
  const after = settle(play(game, 0, playing('9h 9c')));
  assert.equal(turnOf(after), 0);
  assert.equal(after.round.stock.length, 11);
  assert.equal(after.round.holdings[0]?.hand.length, 3);
  assert.equal(codesOf(after.round.holdings[0]?.open ?? []), '10c Kc');
});

test('a bomb made from hand and open cards goes on a higher card', () => {
  const game = table({ players: ['5c 5d 6d|5h 5s Kc', 'Jh'], pile: 'Ac' });
  const view = viewFor(game, 0);
  assert.equal(codesOf(playableCards(view)), '5c 5d 5h 5s');
  const bomb = playing('5c 5d 5h 5s');
  assert.deepEqual(chooseAction(view, 'hard', seeded(1)), bomb);
  const after = settle(play(game, 0, bomb));
  assert.equal(handOf(after, 0), '6d');
  assert.equal(codesOf(after.round.holdings[0]?.open ?? []), 'Kc');
});

test('only consecutive cards on top count, even when a 3 is invisible', () => {
  const game = table({ players: ['5c|9h 9s|7c', 'Jh'], pile: '9c 9d 3h' });
  assert.deepEqual(playableCards(viewFor(game, 0)), []);
  refuses(game, 0, playing('9h 9s'), 'handFirst');
});

test('a bot can play two open wild cards together when neither can go alone', () => {
  const game = table({ players: ['5c 6d|3c 3d Kc', 'Jh'], pile: 'Ac 3h 3s' });
  assert.deepEqual(chooseAction(viewFor(game, 0), 'hard', seeded(1)), playing('3c 3d'));
});

test('the last cards in hand go together with the same ones that lie open', () => {
  const game = table({ players: ['9c 9d|9h Kc 9s|4c 4d 4h', 'Jh'], pile: '6d' });
  refuses(game, 0, playing('9c 9h'), 'handFirst');
  refuses(game, 0, playing('9h'), 'handFirst');
  refuses(game, 0, playing('Kc'), 'handFirst');
  assert.equal(pileOf(play(game, 0, playing('9c 9d 9h'))), '6d 9c 9d 9h');
  assert.ok(isSettling(play(game, 0, playing('9c 9d 9h 9s'))));
  const more = table({ players: ['9c 5d|9h Kc', 'Jh'], pile: '6d' });
  refuses(more, 0, playing('9c 9h'), 'handFirst');
  const full = table({ players: ['9c 9d 9s|9h Kc 4d', 'Jh 5s 8h'], pile: '6d', stock: 1 });
  refuses(full, 0, playing('9c 9d 9h'), 'bombNeeded');
});

test('taking the pile ends the turn, and there has to be one', () => {
  const game = table({ players: ['5c', '9h Kh', '4s'], pile: 'Qc 9d' });
  const after = play(game, 0, { type: 'take' });
  assert.equal(handOf(after, 0), '5c Qc 9d');
  assert.equal(turnOf(after), 1);
  refuses(after, 1, { type: 'take' }, 'nothingToTake');
});

test('the open cards come after the hand, and the face-down ones after those', () => {
  const game = table({ players: ['5c|6c Kc|8d Ad', '9h Kh'] });
  refuses(game, 0, playing('6c'), 'handFirst');
  refuses(game, 0, { type: 'reveal', index: 0 }, 'openCardsFirst');
  const open = table({ players: ['|6c Kc|8d Ad', '9h Kh'], pile: 'Qc' });
  refuses(open, 0, playing('6c'), 'tooLow');
  assert.equal(pileOf(play(open, 0, playing('Kc'))), 'Qc Kc');
  refuses(open, 0, { type: 'reveal', index: 0 }, 'openCardsFirst');
});

test('a face-down card that does not fit is shown and then taken with the pile', () => {
  const game = table({ players: ['||8d Ad', '9h Kh'], pile: 'Qc' });
  refuses(game, 0, { type: 'reveal', index: 2 }, 'cardIsGone');
  assert.equal(turnOf(play(game, 0, { type: 'reveal', index: 1 })), 1);
  const bust = play(game, 0, { type: 'reveal', index: 0 });
  assert.equal(pileOf(bust), 'Qc 8d');
  refuses(bust, 1, playing('Kh'), 'waitAMoment');
  const after = settle(bust);
  assert.equal(handOf(after, 0), 'Qc 8d');
  assert.equal(turnOf(after), 1);
});

test('the last card on the table does not have to be known to win with it', () => {
  const game = play(table({ players: ['||Kd', '9h Kh', '4s'] }), 0, { type: 'reveal', index: 0 });
  assert.deepEqual(game.round.finished, [0]);
  assert.equal(turnOf(game), 1);
});

test('when somebody burns the pile with their last card, the next player begins', () => {
  const game = settle(
    play(table({ players: ['10c', '9h Kh', '4s'], pile: '5c' }), 0, playing('10c')),
  );
  assert.equal(turnOf(game), 1);
});

test('the last one with cards is the shithead, and the next round starts from there', () => {
  const over = play(table({ players: ['Kd', '9h Kh', ''], pile: '5c' }), 0, playing('Kd'));
  assert.deepEqual(over.round.status, { phase: 'over', shithead: 1 });
  assert.deepEqual(over.results, [1]);
  refuses(over, 1, playing('9h'), 'roundIsOver');
  const next = startNextRound(over, seeded(2));
  assert.equal(next.round.number, 2);
  assert.deepEqual(next.results, [1]);
});

test('a round that lasts forever starts to burn piles instead of handing them out', () => {
  const game = table({ players: ['5c', '9h Kh', '4s'], pile: 'Qc 9d' });
  game.round.move = LONG_ROUND * 3;
  const after = play(game, 0, { type: 'take' });
  assert.equal(handOf(after, 0), '5c');
  assert.equal(pileOf(after), '');
  assert.equal(turnOf(after), 1);

  // Their last card is on the pile that burns, so they are out.
  const last = table({ players: ['||4d', '9h Kh', '4s'], pile: 'Qc' });
  last.round.move = LONG_ROUND * 3;
  const out = settle(play(last, 0, { type: 'reveal', index: 0 }));
  assert.deepEqual(out.round.finished, [0]);
});

test('nobody learns more than they could see at a real table', () => {
  const game = startGame({ ...DEFAULT_OPTIONS, players: 3 }, seeded(3));
  const view = JSON.stringify(viewFor(game, 0));
  const { holdings, stock } = game.round;
  const secret = [
    ...stock,
    ...holdings.flatMap(({ blind }) => blind),
    ...(holdings[1]?.hand ?? []),
  ];
  for (const card of secret) {
    assert.ok(!view.includes(`"id":${card?.id},`), `card ${card?.id} leaked`);
  }
});

test('whoever is out sees all cards, if the table wants that', () => {
  const setup = { players: ['', '5c|9h|Kh', '4s||6d'] };
  const game = table(setup);
  assert.deepEqual(viewFor(game, 0).holdings, game.round.holdings);
  assert.equal(viewFor(game, 1).holdings, null);

  const closed = table({ ...setup, options: { openToWatchers: false } });
  assert.equal(viewFor(closed, 0).holdings, null);
});

test('a move never changes the game it started from', () => {
  const freeze = (value: unknown) => {
    if (typeof value !== 'object' || value === null) return;
    Object.freeze(value);
    Object.values(value).forEach(freeze);
  };
  const game = table({ players: ['9c 9h|6c|Ad', 'Kh', '4s'], pile: '9d 9s' });
  freeze(game);
  const burning = play(game, 0, playing('9c 9h'));
  freeze(burning);
  freeze(play(settle(burning), 0, playing('6c')));
});
