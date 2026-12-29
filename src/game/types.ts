import type { Card } from './cards';
import type { Seat, TableOptions } from './options';

export type Status =
  /** Everybody may exchange cards in hand for their open ones, until they are ready. */
  | { phase: 'swap'; ready: Seat[] }
  | { phase: 'play'; turn: Seat }
  /** The pile is about to go. It stays for a moment, so everybody sees why. `seat` plays next. */
  | { phase: 'burn'; seat: Seat }
  /** The card that `seat` turned over does not fit. It lies on the pile they are about to take. */
  | { phase: 'bust'; seat: Seat }
  | { phase: 'over'; shithead: Seat };

/** A player's cards. On the table, an open card lies on the face-down card with the same index. */
export interface Holding {
  hand: Card[];
  open: (Card | null)[];
  blind: (Card | null)[];
}

/** Where somebody plays from: the hand first, then the open cards, then the face-down ones. */
export type Source = keyof Holding;

/** What everybody at the table saw happen. */
export type TableEvent = { id: number } & (
  | { type: 'began'; seat: Seat; card: Card | null }
  | { type: 'played'; seat: Seat; cards: Card[]; from: Source; isThrownIn: boolean }
  | { type: 'burned'; seat: Seat; count: number }
  | { type: 'skipped'; seat: Seat }
  | { type: 'turned'; seat: Seat }
  | { type: 'took'; seat: Seat; count: number }
  /** The pile burned instead of being taken, because the round has lasted so long. */
  | { type: 'spared'; seat: Seat; count: number }
  | { type: 'finished'; seat: Seat }
);

export interface Round {
  number: number;
  status: Status;
  holdings: Holding[];
  /** Drawn from the end. */
  stock: Card[];
  /** The last card is on top. */
  pile: Card[];
  burned: Card[];
  direction: 1 | -1;
  /** Counts everything that changed the pile, so nobody plays on a pile they have not seen. */
  move: number;
  /** In the order they got rid of their cards. */
  finished: Seat[];
  events: TableEvent[];
}

export interface Game {
  options: TableOptions;
  round: Round;
  /** Who was the shithead in each finished round. */
  results: Seat[];
}

export type Action =
  | { type: 'swap'; hand: number; open: number }
  | { type: 'ready' }
  /** Out of turn, this throws cards in. */
  | { type: 'play'; cards: number[] }
  /** Turns over a face-down card. */
  | { type: 'reveal'; index: number }
  | { type: 'take' };

/** A player's cards as everybody sees them. */
export interface PlayerTable {
  hand: number;
  open: (Card | null)[];
  /** Whether there is still a face-down card. No player knows which one, not even its owner. */
  blind: boolean[];
}

/** The game as one player sees it. It is all that leaves the server, and all a bot gets to know. */
export interface PlayerView {
  options: TableOptions;
  round: number;
  status: Status;
  seat: Seat;
  hand: Card[];
  /** One for each seat. */
  tables: PlayerTable[];
  /** Everybody's cards, for whoever is out and only watches. Null for everybody else. */
  holdings: Holding[] | null;
  stock: number;
  pile: Card[];
  burned: number;
  direction: 1 | -1;
  move: number;
  finished: Seat[];
  events: TableEvent[];
  results: Seat[];
}
