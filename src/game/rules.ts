import { heightOf, type Card, type Rank } from './cards';
import type { TableOptions } from './options';
import type { Action, PlayerView, Source } from './types';

/** Why a move is not allowed. */
export type Fault =
  | 'roundIsOver'
  | 'stillSwapping'
  | 'swappingIsOver'
  | 'waitAMoment'
  | 'notYourTurn'
  | 'cardIsGone'
  | 'nothingChosen'
  | 'cardsDiffer'
  | 'handFirst'
  | 'openCardsFirst'
  | 'tooLow'
  | 'tooHigh'
  | 'fourNeeded'
  | 'bombNeeded'
  | 'nothingToTake'
  | 'tooLate';

/** So many of the same rank are a bomb: they burn the pile. */
export const FOUR = 4;

/** Goes on every other card. */
export function isWild(rank: Rank, { invisibleThree }: TableOptions): boolean {
  return rank === '2' || rank === '10' || (rank === '3' && invisibleThree);
}

/** The card that the next one has to go on, or null when everything goes. */
export function cardToBeat(pile: readonly Card[], { invisibleThree }: TableOptions): Card | null {
  return pile.findLast(({ rank }) => !(invisibleThree && rank === '3')) ?? null;
}

export function fits(rank: Rank, pile: readonly Card[], options: TableOptions): boolean {
  const target = cardToBeat(pile, options);
  if (!target || isWild(rank, options)) return true;
  if (target.rank === '7' && options.lowerSeven) return heightOf(rank) <= heightOf('7');
  return heightOf(rank) >= heightOf(target.rank);
}

/** How many cards on top of the pile share their rank. */
export function runOf(pile: readonly Card[]): number {
  const top = pile.at(-1);
  if (!top) return 0;
  return pile.length - 1 - pile.findLastIndex(({ rank }) => rank !== top.rank);
}

export function isBurning(pile: readonly Card[]): boolean {
  return pile.at(-1)?.rank === '10' || runOf(pile) >= FOUR;
}

/** Whether these cards, all of one rank, are a bomb on their own. That goes on everything. */
export function isBomb(cards: readonly Card[]): boolean {
  return cards.length >= FOUR;
}

function completesFour(pile: readonly Card[], cards: readonly Card[]): boolean {
  return pile.at(-1)?.rank === cards[0]?.rank && runOf(pile) + cards.length >= FOUR;
}

/** Null once somebody has no cards left. */
export function sourceOf({ tables, seat }: PlayerView): Source | null {
  const own = tables[seat];
  if (!own) return null;
  if (own.hand > 0) return 'hand';
  if (own.open.some(Boolean)) return 'open';
  return own.blind.some(Boolean) ? 'blind' : null;
}

/** The own cards on the table that everybody can see. */
export function openCardsOf({ tables, seat }: PlayerView): Card[] {
  return tables[seat]?.open.filter((card) => card !== null) ?? [];
}

/**
 * The cards that a player can choose from now. Those face down cannot be chosen by what they are.
 * Open cards may go along with the last ones in hand if they are the same.
 */
export function choicesOf(view: PlayerView): Card[] {
  const { hand, stock } = view;
  const open = openCardsOf(view);
  const [first] = hand;
  if (!first) return open;
  const isLast = stock === 0 && hand.every(({ rank }) => rank === first.rank);
  return isLast ? [...hand, ...ofRank(open, first.rank)] : hand;
}

function ofRank(cards: readonly Card[], rank: Rank): Card[] {
  return cards.filter((card) => card.rank === rank);
}

/** The sets of equal cards that burn the pile although it is somebody else's turn. */
export function throwInsOf(view: PlayerView): Card[][] {
  const { options, pile, seat, status } = view;
  if (!options.throwingIn || status.phase !== 'play' || status.turn === seat) return [];
  const choices = choicesOf(view);
  return [...new Set(choices.map(({ rank }) => rank))]
    .map((rank) => ofRank(choices, rank))
    .filter((cards) => isBomb(cards) || completesFour(pile, cards));
}

/** The cards that can be part of a move now. Some of them only together. */
export function playableCards(view: PlayerView): Card[] {
  const { options, pile } = view;
  if (!isOnTurn(view)) return throwInsOf(view).flat();
  const choices = choicesOf(view);
  return choices.filter(({ rank }) => fits(rank, pile, options) || isBomb(ofRank(choices, rank)));
}

export function faultOf(view: PlayerView, action: Action): Fault | null {
  switch (action.type) {
    case 'swap':
      return (
        swapFault(view) ??
        (view.hand.some(({ id }) => id === action.hand) &&
        openCardsOf(view).some(({ id }) => id === action.open)
          ? null
          : 'cardIsGone')
      );
    case 'ready':
      return swapFault(view);
    case 'play':
      return playFault(view, action.cards);
    case 'reveal':
      if (sourceOf(view) !== 'blind') return turnFault(view) ?? 'openCardsFirst';
      return turnFault(view) ?? (view.tables[view.seat]?.blind[action.index] ? null : 'cardIsGone');
    case 'take':
      return turnFault(view) ?? (view.pile.length > 0 ? null : 'nothingToTake');
  }
}

function swapFault({ status, seat }: PlayerView): Fault | null {
  return status.phase === 'swap' && !status.ready.includes(seat) ? null : 'swappingIsOver';
}

function phaseFault({ status }: PlayerView): Fault | null {
  if (status.phase === 'swap') return 'stillSwapping';
  if (status.phase === 'over') return 'roundIsOver';
  return status.phase === 'play' ? null : 'waitAMoment';
}

function isOnTurn({ status, seat }: PlayerView): boolean {
  return status.phase === 'play' && status.turn === seat;
}

function turnFault(view: PlayerView): Fault | null {
  return phaseFault(view) ?? (isOnTurn(view) ? null : 'notYourTurn');
}

function playFault(view: PlayerView, ids: readonly number[]): Fault | null {
  const { hand, pile, options } = view;
  const phase = phaseFault(view);
  if (phase) return phase;
  const cards = [...hand, ...openCardsOf(view)].filter(({ id }) => ids.includes(id));
  const [first] = cards;
  if (!first) return ids.length > 0 ? 'cardIsGone' : 'nothingChosen';
  if (cards.length !== ids.length) return 'cardIsGone';
  const choices = choicesOf(view);
  const isHandLeft = hand.some((card) => !cards.includes(card));
  const isFromHand = cards.every((card) => hand.includes(card));
  if (!cards.every((card) => choices.includes(card)) || (isHandLeft && !isFromHand)) {
    return 'handFirst';
  }
  if (cards.some(({ rank }) => rank !== first.rank)) return 'cardsDiffer';

  const hasBomb = isBomb(ofRank(choices, first.rank));
  if (!isOnTurn(view)) {
    if (!options.throwingIn) return 'notYourTurn';
    if (isBomb(cards) || completesFour(pile, cards)) return null;
    if (pile.at(-1)?.rank === first.rank) return 'fourNeeded';
    return hasBomb ? 'bombNeeded' : 'notYourTurn';
  }
  if (isBomb(cards) || fits(first.rank, pile, options)) return null;
  if (hasBomb) return 'bombNeeded';
  return cardToBeat(pile, options)?.rank === '7' && options.lowerSeven ? 'tooHigh' : 'tooLow';
}
