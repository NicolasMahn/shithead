import { heightOf, RANKS, type Card, type Rank } from './cards';
import type { BotLevel } from './levels';
import type { TableOptions } from './options';
import { faultOf, isWild, openCardsOf, playableCards, sourceOf, throwInsOf } from './rules';
import type { Action, PlayerView } from './types';

export interface Habits {
  /** Puts the best cards on the table before the first move. */
  swaps: boolean;
  throwsIn: boolean;
  /** How much it plays on a whim instead of keeping its best cards for later. */
  whim: number;
}

/**
 * The strong bot is this simple because nothing cleverer won more often in thousands of rounds: not
 * attacking the next player, not burning for another turn, and not taking small piles on purpose.
 */
const HABITS: Record<BotLevel, Habits> = {
  easy: { swaps: false, throwsIn: false, whim: 16 },
  normal: { swaps: true, throwsIn: false, whim: 8 },
  hard: { swaps: true, throwsIn: true, whim: 0 },
};

/** Decides from what the player can see. Returns null when there is nothing to do. */
export function chooseAction(
  view: PlayerView,
  level: BotLevel,
  random: () => number,
): Action | null {
  return decide(view, HABITS[level], random);
}

export function decide(view: PlayerView, habits: Habits, random: () => number): Action | null {
  const { status, seat, options } = view;
  if (status.phase === 'swap') {
    if (status.ready.includes(seat)) return null;
    return (habits.swaps && betterSwap(view)) || { type: 'ready' };
  }
  if (status.phase !== 'play') return null;
  if (status.turn !== seat) {
    const [cards = []] = habits.throwsIn ? throwInsOf(view) : [];
    return cards.length > 0 ? playing(cards) : null;
  }

  if (sourceOf(view) === 'blind') {
    const blind = view.tables[seat]?.blind ?? [];
    const left = blind.flatMap((isThere, index) => (isThere ? [index] : []));
    return { type: 'reveal', index: left[Math.floor(random() * left.length)] ?? 0 };
  }
  const [best] = plays(view)
    .map((cards) => ({ cards, rating: rate(cards, options) + random() * habits.whim }))
    .toSorted((a, b) => b.rating - a.rating);
  return best ? playing(best.cards) : { type: 'take' };
}

const playing = (cards: readonly Card[]): Action => ({
  type: 'play',
  cards: cards.map(({ id }) => id),
});

/** Keep wild cards for later when one alone is a legal move. */
function plays(view: PlayerView): Card[][] {
  const cards = playableCards(view);
  return RANKS.flatMap((rank) => {
    const same = cards.filter((card) => card.rank === rank);
    if (same.length === 0) return [];
    const one = same.slice(0, 1);
    if (same.length === 1 || faultOf(view, playing(one))) return [same];
    return isWild(rank, view.options) ? [one] : [same, one];
  });
}

/** Low cards first, and as many as possible of them. */
function rate(cards: readonly Card[], options: TableOptions): number {
  const cost = Math.max(...cards.map(({ rank }) => worth(rank, options)));
  return ((cards.length - 1) * (RANKS.length - cost)) / 2 - cost;
}

/** How much a card is worth keeping: the higher the better, and best if it always fits. */
function worth(rank: Rank, options: TableOptions): number {
  if (!isWild(rank, options)) return heightOf(rank);
  return RANKS.length + ['3', '2', '10'].indexOf(rank);
}

/** Exchanges the best card in hand for the worst one on the table. */
function betterSwap(view: PlayerView): Action | null {
  const byWorth = (a: Card, b: Card) => worth(a.rank, view.options) - worth(b.rank, view.options);
  const best = view.hand.toSorted(byWorth).at(-1);
  const [worst] = openCardsOf(view).toSorted(byWorth);
  if (!best || !worst || byWorth(best, worst) <= 0) return null;
  return { type: 'swap', hand: best.id, open: worst.id };
}
