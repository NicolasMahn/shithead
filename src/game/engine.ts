import { createCards, heightOf, type Card } from './cards';
import { CARDS_EACH, decksFor, seatsFrom, type Seat, type TableOptions } from './options';
import { cardToBeat, faultOf, fits, isBurning, isWild, type Fault } from './rules';
import type { Action, Game, Holding, Round, Source, TableEvent } from './types';
import { viewFor } from './view';

export class RuleError extends Error {
  constructor(readonly fault: Fault) {
    super(fault);
    this.name = 'RuleError';
  }
}

/** Returns a number in [0, 1), like Math.random. */
export type Random = () => number;

const EVENTS_KEPT = 12;

/**
 * After so many moves per player, piles burn instead of being taken. The rules alone allow rounds
 * without an end, where nobody has a choice and the same two cards go around the table forever.
 * Other rounds are nearly always over long before.
 */
export const LONG_ROUND = 100;

export function startGame(options: TableOptions, random: Random): Game {
  return { options, round: deal(options, 1, random), results: [] };
}

export function startNextRound(game: Game, random: Random): Game {
  const { status, number } = game.round;
  if (status.phase !== 'over') throw new Error('The next round starts only after a finished one.');
  return { ...game, round: deal(game.options, number + 1, random) };
}

/** Plays one move and returns the game after it. Throws a RuleError if the rules forbid it. */
export function play(before: Game, seat: Seat, action: Action): Game {
  const view = viewFor(before, seat);
  const fault = faultOf(view, action);
  if (fault) throw new RuleError(fault);

  const game = copyOf(before);
  const { round } = game;
  const holding = holdingOf(round, seat);
  switch (action.type) {
    case 'swap': {
      const inHand = holding.hand.findIndex(({ id }) => id === action.hand);
      const onTable = holding.open.findIndex((card) => card?.id === action.open);
      const [given] = holding.hand.splice(inHand, 1, must(holding.open[onTable]));
      holding.open[onTable] = must(given);
      break;
    }
    case 'ready': {
      if (round.status.phase !== 'swap') break;
      const ready = [...round.status.ready, seat];
      round.status = { phase: 'swap', ready };
      if (ready.length === game.options.players) begin(game);
      break;
    }
    case 'play': {
      const cards = takeFrom(holding, action.cards);
      const from = cards.some((card) => view.hand.includes(card)) ? 'hand' : 'open';
      layDown(game, seat, cards, from);
      break;
    }
    case 'reveal': {
      const card = must(holding.blind[action.index]);
      holding.blind[action.index] = null;
      if (fits(card.rank, round.pile, game.options)) {
        layDown(game, seat, [card], 'blind');
        break;
      }
      round.pile.push(card);
      round.move += 1;
      round.status = { phase: 'bust', seat };
      record(round, { type: 'played', seat, cards: [card], from: 'blind', isThrownIn: false });
      break;
    }
    case 'take':
      takePile(game, seat);
      break;
  }
  return game;
}

/** Whether the pile is about to go or to be taken. Nobody can do anything until `settle`. */
export function isSettling({ round }: Game): boolean {
  return round.status.phase === 'burn' || round.status.phase === 'bust';
}

export function settle(before: Game): Game {
  const game = copyOf(before);
  const { round } = game;
  const { status } = round;
  if (status.phase === 'bust') {
    takePile(game, status.seat);
  } else if (status.phase === 'burn') {
    round.burned.push(...round.pile);
    round.pile = [];
    round.move += 1;
    round.status = { phase: 'play', turn: status.seat };
  } else {
    throw new Error('There is nothing to settle.');
  }
  return game;
}

/** Copies every list a move can change. Cards are never modified, only moved. */
function copyOf(game: Game): Game {
  const { round } = game;
  return {
    ...game,
    results: [...game.results],
    round: {
      ...round,
      holdings: round.holdings.map(({ hand, open, blind }) => ({
        hand: [...hand],
        open: [...open],
        blind: [...blind],
      })),
      stock: [...round.stock],
      pile: [...round.pile],
      burned: [...round.burned],
      finished: [...round.finished],
    },
  };
}

/**
 * The lowest card in a hand begins. Wild cards do not count, because everybody wants to keep them.
 * The card is named on purpose: at a real table, too, somebody has to show that theirs is the lowest.
 */
function begin({ round, options }: Game): void {
  const [lowest] = seatsFrom(options.players, round.number % options.players)
    .flatMap((seat) => holdingOf(round, seat).hand.map((card) => ({ seat, card })))
    .filter(({ card }) => !isWild(card.rank, options))
    .toSorted((a, b) => heightOf(a.card.rank) - heightOf(b.card.rank));
  const seat = lowest?.seat ?? round.number % options.players;
  round.status = { phase: 'play', turn: seat };
  record(round, { type: 'began', seat, card: lowest?.card ?? null });
}

/** Puts cards on the pile, refills the hand, and passes the turn on. */
function layDown(game: Game, seat: Seat, cards: Card[], from: Source): void {
  const { round, options } = game;
  const isThrownIn = round.status.phase === 'play' && round.status.turn !== seat;
  round.pile.push(...cards);
  round.move += 1;
  record(round, { type: 'played', seat, cards, from, isThrownIn });

  const holding = holdingOf(round, seat);
  while (holding.hand.length < CARDS_EACH && round.stock.length > 0) {
    holding.hand.push(must(round.stock.pop()));
  }
  if (cardsLeft(holding) === 0) finish(round, seat);
  if (endIfDecided(game)) return;

  if (isBurning(round.pile)) {
    const next = round.finished.includes(seat) ? must(seatsAfter(round, seat)[0]) : seat;
    round.status = { phase: 'burn', seat: next };
    record(round, { type: 'burned', seat, count: round.pile.length });
    return;
  }
  const [{ rank }] = cards as [Card];
  if (rank === 'J' && options.turningJack && cards.length % 2 === 1) {
    round.direction = round.direction === 1 ? -1 : 1;
    record(round, { type: 'turned', seat });
  }
  // An invisible 3 passes the 8 underneath on, so the card that counts decides, not the one played.
  const isEight = cardToBeat(round.pile, options)?.rank === '8';
  const skips = isEight && options.skippingEight ? cards.length : 0;
  const order = seatsAfter(round, seat);
  for (let skip = 0; skip < skips; skip++) {
    record(round, { type: 'skipped', seat: must(order[skip % order.length]) });
  }
  round.status = { phase: 'play', turn: must(order[skips % order.length]) };
}

function takePile(game: Game, seat: Seat): void {
  const { round, options } = game;
  const isSpared = round.move >= LONG_ROUND * options.players;
  const holding = holdingOf(round, seat);
  (isSpared ? round.burned : holding.hand).push(...round.pile);
  record(round, { type: isSpared ? 'spared' : 'took', seat, count: round.pile.length });
  round.pile = [];
  round.move += 1;
  if (cardsLeft(holding) === 0) finish(round, seat);
  if (endIfDecided(game)) return;
  round.status = { phase: 'play', turn: must(seatsAfter(round, seat)[0]) };
}

function finish(round: Round, seat: Seat): void {
  round.finished.push(seat);
  record(round, { type: 'finished', seat });
}

/** The last one with cards has lost. */
function endIfDecided({ round, results }: Game): boolean {
  const [last, ...others] = playersLeft(round);
  if (last === undefined || others.length > 0) return false;
  round.status = { phase: 'over', shithead: last };
  results.push(last);
  return true;
}

/** Everybody who still plays, in the order their turns come, the given seat last. */
function seatsAfter({ holdings, direction, finished }: Round, seat: Seat): Seat[] {
  const { length } = holdings;
  return holdings
    .map((_, offset) => (seat + direction * (offset + 1) + 2 * length) % length)
    .filter((other) => !finished.includes(other));
}

function playersLeft({ holdings, finished }: Round): Seat[] {
  return holdings.map((_, seat) => seat).filter((seat) => !finished.includes(seat));
}

function cardsLeft({ hand, open, blind }: Holding): number {
  return hand.length + [...open, ...blind].filter(Boolean).length;
}

function deal(options: TableOptions, number: number, random: Random): Round {
  const stock = shuffle(createCards(decksFor(options.players)), random);
  const three = () => stock.splice(-CARDS_EACH);
  return {
    number,
    status: { phase: 'swap', ready: [] },
    holdings: Array.from({ length: options.players }, () => ({
      blind: three(),
      open: three(),
      hand: three(),
    })),
    stock,
    pile: [],
    burned: [],
    direction: 1,
    move: 0,
    finished: [],
    events: [],
  };
}

function shuffle(cards: Card[], random: Random): Card[] {
  for (let last = cards.length - 1; last > 0; last--) {
    const other = Math.floor(random() * (last + 1));
    [cards[last], cards[other]] = [must(cards[other]), must(cards[last])];
  }
  return cards;
}

function holdingOf(round: Round, seat: Seat): Holding {
  return must(round.holdings[seat]);
}

/** Removes cards from the hand and from the open ones, in the order they were chosen. */
function takeFrom(holding: Holding, ids: readonly number[]): Card[] {
  const cards = ids.map((id) =>
    must([...holding.hand, ...holding.open].find((card) => card?.id === id)),
  );
  holding.hand = holding.hand.filter((card) => !cards.includes(card));
  holding.open = holding.open.map((card) => (card && cards.includes(card) ? null : card));
  return cards;
}

/** Leaves out the id, which `record` adds. */
type NewEvent = TableEvent extends infer Event
  ? Event extends TableEvent
    ? Omit<Event, 'id'>
    : never
  : never;

function record(round: Round, event: NewEvent): void {
  const id = (round.events.at(-1)?.id ?? round.number * 1000) + 1;
  round.events = [...round.events, { ...event, id } as TableEvent].slice(-EVENTS_KEPT);
}

function must<T>(value: T | null | undefined): T {
  if (value === undefined || value === null)
    throw new Error('Broken game state: a value that must exist is missing.');
  return value;
}
