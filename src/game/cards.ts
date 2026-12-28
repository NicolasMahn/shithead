export const SUITS = ['clubs', 'diamonds', 'spades', 'hearts'] as const;
export type Suit = (typeof SUITS)[number];

/** From lowest to highest. */
export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'] as const;
export type Rank = (typeof RANKS)[number];

export interface Card {
  readonly id: number;
  readonly rank: Rank;
  readonly suit: Suit;
}

export function createCards(decks: number): Card[] {
  return Array.from({ length: decks }, () => SUITS)
    .flat()
    .flatMap((suit) => RANKS.map((rank) => ({ suit, rank })))
    .map((card, id) => ({ id, ...card }));
}

export function heightOf(rank: Rank): number {
  return RANKS.indexOf(rank);
}
