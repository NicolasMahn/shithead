import { heightOf } from '../../game/cards';
import {
  cardsToThrowIn,
  cardToBeat,
  choicesOf,
  fits,
  sourceOf,
  type Fault,
} from '../../game/rules';
import type { PlayerView } from '../../game/types';
import type { SeatView } from '../../shared/protocol';
import { FAULT_TEXTS } from './faults';
import { listNames, nameOf, rankName } from './presentation';

/** One sentence that says what the player can do now, or whom the table waits for. */
export function hintFor(
  view: PlayerView,
  seats: readonly (SeatView | null)[],
  /** What is wrong with the chosen cards, or null if nothing is. */
  fault: Fault | null,
): string {
  const { status, seat, finished } = view;
  switch (status.phase) {
    case 'over':
      return '';
    case 'swap': {
      if (!status.ready.includes(seat)) return 'Tausche Handkarten gegen deine offenen Karten.';
      const missing = seats.flatMap((other, index) =>
        other && !status.ready.includes(index) ? [other.name] : [],
      );
      return `${listNames(missing)} ${missing.length > 1 ? 'tauschen' : 'tauscht'} noch.`;
    }
    case 'burn':
      return 'Der Stapel verbrennt!';
    case 'bust':
      return status.seat === seat
        ? 'Passt nicht. Du nimmst den Stapel.'
        : `Passt nicht. ${nameOf(seats, status.seat)} nimmt den Stapel.`;
    case 'play':
      if (finished.includes(seat)) return 'Du bist raus und damit kein Shithead!';
      if (status.turn === seat) return fault ? FAULT_TEXTS[fault] : turnHint(view);
      if (fault === 'fourNeeded') return FAULT_TEXTS[fault];
      return cardsToThrowIn(view).length > 0
        ? 'Du kannst reinwerfen!'
        : `${nameOf(seats, status.turn)} ist dran.`;
  }
}

function turnHint(view: PlayerView): string {
  const { pile, options } = view;
  if (sourceOf(view) === 'blind') return 'Du bist dran. Decke eine Karte auf.';
  if (!choicesOf(view).some(({ rank }) => fits(rank, pile, options))) {
    return `${demand(view)}, und du hast nichts davon.`;
  }
  return `Du bist dran. ${demand(view)}.`;
}

/** What the pile asks for. */
function demand({ pile, options }: PlayerView): string {
  const target = cardToBeat(pile, options);
  if (!target || heightOf(target.rank) === 0) return 'Alles passt';
  if (target.rank === '7' && options.lowerSeven) return '7 oder niedriger';
  return target.rank === 'A' ? 'Nur ein Ass ist hoch genug' : `${rankName(target.rank)} oder höher`;
}
