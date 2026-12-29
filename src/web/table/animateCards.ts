import { flushSync } from 'react-dom';
import type { PlayerView } from '../../game/types';
import type { Present } from '../connection';

const DURATION_MS = 300;
const STAGGER_MS = 25;
const MAX_ANIMATED = 14;

/**
 * Lets cards travel to where they went. It measures them before the update, lets React redraw, and
 * plays each moved card from its old place to its new one.
 *
 * Elements take part through `data-card` (a card's id) and `data-place` (`stock`, `pile`,
 * `burned`, `seat-2`), which is where cards come from and go to that are not visible themselves.
 */
export const animateCards: Present = (before, after, update) => {
  const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Another round deals the same cards again. They did not come from where they were in the last one.
  const isSameRound = before?.game?.round === after.game?.round;
  if (!before?.game || !after.game || !isSameRound || document.hidden || isStill) {
    update();
    return;
  }
  const cards = measure('data-card');
  const places = measure('data-place');
  const copies = copiesOfPile();
  flushSync(update);
  moveCards(cards, places, before.game, after.game);
  clearPile(copies, after.game);
};

function moveCards(
  cards: Map<string, DOMRect>,
  places: Map<string, DOMRect>,
  before: PlayerView,
  after: PlayerView,
) {
  let moved = 0;
  for (const element of document.querySelectorAll<HTMLElement>('[data-card]')) {
    const origin = originOf(element, before, after);
    const from = cards.get(element.dataset.card ?? '') ?? (origin && places.get(origin));
    const to = element.getBoundingClientRect();
    if (!from || to.width === 0 || moved >= MAX_ANIMATED) continue;
    const x = from.left + from.width / 2 - (to.left + to.width / 2);
    const y = from.top + from.height / 2 - (to.top + to.height / 2);
    // Cards that only shift a little inside the hand need no journey.
    if (Math.hypot(x, y) < to.width) continue;
    // A fanned hand is as tall as a card but much wider, so only the height tells the size.
    const scale = from.height / to.height;
    element.animate(
      [
        { transform: `translate(${x}px, ${y}px) scale(${scale})`, zIndex: 5 },
        { transform: 'none', zIndex: 5 },
      ],
      {
        duration: DURATION_MS,
        delay: STAGGER_MS * moved++,
        easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)',
        fill: 'backwards',
      },
    );
  }
}

/** Where a card was that nobody could see before. Null if it only turned its face up. */
function originOf(element: HTMLElement, before: PlayerView, after: PlayerView): string | null {
  if (!element.closest('[data-pile]')) {
    if (!before.holdings && after.holdings) return null;
    return before.pile.length > 0 && after.pile.length === 0 ? 'pile' : 'stock';
  }
  const played = after.events.findLast(({ type }) => type === 'played');
  return played ? `seat-${played.seat}` : 'stock';
}

interface Copy {
  node: HTMLElement;
  from: DOMRect;
}

function copiesOfPile(): Map<string, Copy> {
  const elements = document.querySelectorAll<HTMLElement>('[data-pile] [data-card]');
  return new Map(
    [...elements].map((element) => {
      const node = element.firstElementChild?.cloneNode(true) as HTMLElement;
      node.style.setProperty('--card', `${element.offsetWidth}px`);
      const from = element.getBoundingClientRect();
      return [element.dataset.card ?? '', { node, from }];
    }),
  );
}

/** Shows where the pile went. Cards that are only covered by others stay where they are. */
function clearPile(copies: Map<string, Copy>, after: PlayerView) {
  if (after.pile.length > 0) return;
  const took = after.events.findLast(({ type }) => ['took', 'burned', 'spared'].includes(type));
  const place = took?.type === 'took' ? `seat-${took.seat}` : 'burned';
  for (const [card, copy] of copies) {
    if (!document.querySelector(`[data-card="${card}"]`)) fly(copy, place);
  }
}

function fly({ node, from }: Copy, place: string) {
  const to = document.querySelector(`[data-place="${place}"]`)?.getBoundingClientRect();
  if (!to) return;
  const x = to.left + to.width / 2 - (from.left + from.width / 2);
  const y = to.top + to.height / 2 - (from.top + from.height / 2);
  Object.assign(node.style, {
    position: 'fixed',
    left: `${from.left}px`,
    top: `${from.top}px`,
    zIndex: '8',
    pointerEvents: 'none',
  });
  document.body.append(node);
  node
    .animate(
      [
        { transform: 'none', opacity: 1 },
        { opacity: 1, offset: 0.75 },
        { transform: `translate(${x}px, ${y}px) scale(0.4)`, opacity: 0 },
      ],
      { duration: DURATION_MS, easing: 'ease-in-out', fill: 'forwards' },
    )
    .addEventListener('finish', () => node.remove());
}

function measure(attribute: 'data-card' | 'data-place'): Map<string, DOMRect> {
  const elements = document.querySelectorAll<HTMLElement>(`[${attribute}]`);
  return new Map(
    [...elements].map((element) => [
      element.getAttribute(attribute) ?? '',
      element.getBoundingClientRect(),
    ]),
  );
}
