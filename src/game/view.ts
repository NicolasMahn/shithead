import type { Seat } from './options';
import type { Game, PlayerView } from './types';

export function viewFor({ options, round, results }: Game, seat: Seat): PlayerView {
  const { number, status, holdings, stock, pile, burned, direction, move, finished, events } =
    round;
  return {
    options,
    round: number,
    status,
    seat,
    hand: holdings[seat]?.hand ?? [],
    tables: holdings.map(({ hand, open, blind }) => ({
      hand: hand.length,
      open,
      blind: blind.map((card) => card !== null),
    })),
    holdings: options.openToWatchers && finished.includes(seat) ? holdings : null,
    stock: stock.length,
    pile,
    burned: burned.length,
    direction,
    move,
    finished,
    events,
    results,
  };
}
