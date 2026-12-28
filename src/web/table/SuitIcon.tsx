import type { Suit } from '../../game/cards';
import { suitTone } from './presentation';

/* Drawn here because phones replace the ♥ and ♠ characters with emoji. */
const SHAPES: Record<Suit, string> = {
  hearts:
    'M12 21.2C5 15.7 2 12.2 2 8.3 2 5.2 4.3 3 7 3c2 0 3.9 1.1 5 3 1.1-1.9 3-3 5-3 2.7 0 5 2.2 5 5.3 0 3.9-3 7.4-10 12.9z',
  diamonds: 'M12 1.5 20.5 12 12 22.5 3.5 12z',
  spades:
    'M12 1.8C7 7.4 3 10.5 3 14.5 3 17.3 5 19 7.2 19c1.5 0 2.9-.7 3.8-1.9-.2 2-1 3.7-2.5 5.1h7c-1.5-1.4-2.3-3.1-2.5-5.1.9 1.2 2.3 1.9 3.8 1.9 2.2 0 4.2-1.7 4.2-4.5 0-4-4-7.1-9-12.7z',
  clubs:
    'M12 1.8a4.7 4.7 0 0 0-3.6 7.7A4.8 4.8 0 1 0 11 17c-.2 2-1 3.8-2.5 5.2h7C14 20.8 13.2 19 13 17a4.8 4.8 0 1 0 2.6-7.500A4.7 4.7 0 0 0 12 1.800z',
};

export function SuitIcon({ suit }: { suit: Suit }) {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true">
      <path d={SHAPES[suit]} fill={suitTone(suit)} />
    </svg>
  );
}
