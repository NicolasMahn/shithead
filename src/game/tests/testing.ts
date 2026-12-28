import { createCards, type Card, type Suit } from '../cards';
import { startGame } from '../engine';
import {
  CARDS_EACH,
  decksFor,
  DEFAULT_OPTIONS,
  type PlayerCount,
  type Seat,
  type TableOptions,
} from '../options';
import type { Action, Game, Status } from '../types';

/** Repeatable random numbers (mulberry32), so a failing game can be played again. */
export function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const SUITS: Record<string, Suit> = { c: 'clubs', d: 'diamonds', s: 'spades', h: 'hearts' };

/** The id of a card written like `6c` or `10h`. */
export function id(code: string): number {
  return find(createCards(1), code).id;
}

export function playing(codes: string): Action {
  return { type: 'play', cards: codes.split(' ').map(id) };
}

/**
 * A table in the middle of a round, with the cards a test needs. Each player is written as
 * `hand | open | blind`. The cards that nobody has are burned, or in the stock if there is one.
 */
export function table(setup: {
  players: string[];
  pile?: string;
  stock?: number;
  status?: Status;
  options?: Partial<TableOptions>;
}): Game {
  const players = setup.players.length as PlayerCount;
  const options = { ...DEFAULT_OPTIONS, ...setup.options, players };
  const deck = createCards(decksFor(players));
  const take = (codes = ''): Card[] =>
    codes
      .split(' ')
      .filter(Boolean)
      .map((code) => {
        const card = find(deck, code);
        deck.splice(deck.indexOf(card), 1);
        return card;
      });
  const slots = (cards: Card[]) =>
    Array.from({ length: CARDS_EACH }, (_, index) => cards[index] ?? null);

  const game = startGame(options, seeded(1));
  const holdings = setup.players.map((player) => {
    const [hand, open, blind] = player.split('|');
    return { hand: take(hand), open: slots(take(open)), blind: slots(take(blind)) };
  });
  Object.assign(game.round, {
    holdings,
    pile: take(setup.pile),
    stock: deck.splice(0, setup.stock ?? 0),
    burned: deck,
    status: setup.status ?? { phase: 'play', turn: 0 },
    finished: holdings.flatMap(({ hand, open, blind }, seat) =>
      [...hand, ...open, ...blind].some(Boolean) ? [] : [seat],
    ),
  });
  return game;
}

/** Cards in the short form. */
export function codesOf(cards: readonly (Card | null)[]): string {
  return cards.flatMap((card) => (card ? [card.rank + card.suit.charAt(0)] : [])).join(' ');
}

export function handOf(game: Game, seat: Seat): string {
  return codesOf(game.round.holdings[seat]?.hand ?? []);
}

function find(cards: readonly Card[], code: string): Card {
  const card = cards.find(
    ({ rank, suit }) => rank === code.slice(0, -1) && suit === SUITS[code.slice(-1)],
  );
  if (!card) throw new Error(`There is no ${code} left.`);
  return card;
}
