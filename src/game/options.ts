export const PLAYER_COUNTS = [2, 3, 4, 5, 6] as const;
export type PlayerCount = (typeof PLAYER_COUNTS)[number];
export type Seat = number;

/** The cards somebody holds, has open on the table, and has face down under those. */
export const CARDS_EACH = 3;

/** What a table agreed on before the cards were dealt. A 2 resets and a 10 burns at every table. */
export interface TableOptions {
  players: PlayerCount;
  /** A 3 goes on everything, and the card underneath still counts. */
  invisibleThree: boolean;
  /** Only a 7 or lower goes on a 7. */
  lowerSeven: boolean;
  /** Every 8 makes one player miss their turn, and so does every invisible 3 on it. */
  skippingEight: boolean;
  /** Every jack turns the direction of play around. */
  turningJack: boolean;
  /** Four of a kind may be thrown, or completed on the pile, when it is not one's turn. */
  throwingIn: boolean;
  /** Whoever is out sees every card. Tables saved before this choice existed play without it. */
  openToWatchers: boolean;
}

export const DEFAULT_OPTIONS: TableOptions = {
  players: 4,
  invisibleThree: true,
  lowerSeven: true,
  skippingEight: true,
  turningJack: false,
  throwingIn: true,
  openToWatchers: true,
};

/** One deck is enough for five. */
export function decksFor(players: PlayerCount): number {
  return players > 5 ? 2 : 1;
}

export function seatsOf(players: PlayerCount): Seat[] {
  return Array.from({ length: players }, (_, seat) => seat);
}

/** All seats in dealing order, beginning with the given one. */
export function seatsFrom(players: PlayerCount, first: Seat): Seat[] {
  return seatsOf(players).map((offset) => (first + offset) % players);
}
