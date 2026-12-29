import { heightOf, type Card, type Rank, type Suit } from '../../game/cards';
import type { Seat, TableOptions } from '../../game/options';
import { isWild } from '../../game/rules';
import type { PlayerView } from '../../game/types';
import type { SeatView } from '../../shared/protocol';

const SUIT_NAMES: Record<Suit, string> = {
  clubs: 'Kreuz',
  diamonds: 'Karo',
  spades: 'Pik',
  hearts: 'Herz',
};

const COURT: Partial<Record<Rank, { short: string; name: string }>> = {
  J: { short: 'B', name: 'Bube' },
  Q: { short: 'D', name: 'Dame' },
  K: { short: 'K', name: 'König' },
  A: { short: 'A', name: 'Ass' },
};

export function rankLabel(rank: Rank): string {
  return COURT[rank]?.short ?? rank;
}

export function rankName(rank: Rank): string {
  return COURT[rank]?.name ?? rank;
}

export function cardName({ suit, rank }: Card): string {
  return `${SUIT_NAMES[suit]} ${rankName(rank)}`;
}

export function suitTone(suit: Suit): string {
  return suit === 'hearts' || suit === 'diamonds' ? 'var(--red)' : 'var(--ink)';
}

/** From low to high, with the cards that go on everything at the end. */
export function sortedHand(hand: readonly Card[], options: TableOptions): Card[] {
  const isLast = ({ rank }: Card) => Number(isWild(rank, options));
  return hand.toSorted(
    (a, b) =>
      isLast(a) - isLast(b) ||
      heightOf(a.rank) - heightOf(b.rank) ||
      a.suit.localeCompare(b.suit) ||
      a.id - b.id,
  );
}

export function nameOf(seats: readonly (SeatView | null)[], seat: Seat): string {
  return seats[seat]?.name ?? '';
}

/** Whoever lost the last round, until the next one is lost. Nobody in the first round. */
export function isShithead({ results }: PlayerView, seat: Seat): boolean {
  return results.at(-1) === seat;
}

export function listNames(names: readonly string[]): string {
  return new Intl.ListFormat('de').format(names);
}
