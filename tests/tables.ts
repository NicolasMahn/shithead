import type { Game } from '../src/game/types';
import { table } from '../src/game/tests/testing';
import { newRoomState } from '../src/server/room';
import { RoomStore } from '../src/server/store';

const NAMES = ['Nicolas', 'Erna', 'Ben', 'Otto', 'Cleo', 'Hilde'];

/** Each browser gets its own tables, because the tests play on them. The code starts with it. */
export const BROWSERS = { chromium: 'C', webkit: 'W' } as const;

export const TABLES = {
  swap: 'BBBB',
  turn: 'CCCC',
  turnAgain: 'LLLL',
  reconnect: 'MMMM',
  lostMove: 'QQQQ',
  lostAnswer: 'RRRR',
  lostLeave: 'SSSS',
  reactions: 'TTTT',
  sixReactions: 'VVVV',
  stuck: 'DDDD',
  burn: 'FFFF',
  throwIn: 'GGGG',
  open: 'HHHH',
  blind: 'JJJJ',
  lastCard: 'KKKK',
} as const;

const turn = () =>
  table({
    players: ['8c Jd Js 3h|5s 10d Qh|6c 6d 6h', '5c 8h Jh|Kd 2s Ah|7c 7d 7h', '7s 8s|Ks 2d As'],
    pile: '4h 6s 9c',
    stock: 20,
  });

/** Seat 0 is the person in the browser, the others are bots. */
const GAMES: Record<keyof typeof TABLES, () => Game> = {
  swap: () =>
    table({
      players: ['4c 9h Ad|5s 10d Qh|6c 6d 6h', '5c 8h Jd|Kd 2s Ah|7c 7d 7h', '7s 8c Js|Ks 2d As'],
      status: { phase: 'swap', ready: [1, 2] },
      stock: 20,
    }),
  turn,
  turnAgain: turn,
  reconnect: turn,
  lostMove: turn,
  lostAnswer: turn,
  lostLeave: turn,
  reactions: turn,
  sixReactions: () =>
    table({
      players: [
        '8c Jd Js|5s 10d Qh|6c 6d 6h',
        '5c 8h Jh|Kd 2s Ah|7c 7d 7h',
        '7s 8s 9s|Ks 2d As|3c 3d 3h',
        '7s 8s 9s|Ks 2d As|3c 3d 3h',
        '9c 9d 9h|4c 4d 4s|Qc Qd Qs',
        '9c 9d 9h|4c 4d 4s|Qc Qd Qs',
      ],
      pile: '4h',
      status: { phase: 'play', turn: 1 },
      stock: 12,
    }),
  stuck: () =>
    table({
      players: ['5d 6s 8c|5s 10d Qh|6c 6d 6h', '5c 8h Jh|Kd 2s Ah|7c 7d 7h', '7s 8s|Ks 2d As'],
      pile: 'Qc Kc 3h',
      stock: 12,
    }),
  burn: () =>
    table({
      players: ['5d 10c Kc|5s 10d Qh|6c 6d 6h', '5c 8h Jh|Kd 2s Ah|7c 7d 7h'],
      pile: '9c Jc Qc Ac',
      stock: 12,
    }),
  throwIn: () =>
    table({
      players: ['5d 9c 9h|5s 10d Qh|6c 6d 6h', '5c 8h Jh|Kd 2s Ah|7c 7d 7h', '7s 8s|Ks 2d As'],
      pile: '4c 9d 9s',
      status: { phase: 'play', turn: 1 },
      stock: 12,
    }),
  open: () =>
    table({
      players: ['|5s Kc Qh|6c 6d 6h', '5c 8h Jh|Kd 2s Ah|7c 7d 7h'],
      pile: '9c Jc Qc',
    }),
  blind: () => table({ players: ['||6c', '5c 8h Jh|Kd 2s Ah|7c 7d 7h'], pile: '9c Qc' }),
  lastCard: () => table({ players: ['Kc', '5c 8h Jh'], pile: '9c Qc' }),
};

/** Saves a table the way the server does. The person's token is the table's code. */
export function saveTable(directory: string, code: string, game: Game, absent?: number): void {
  new RoomStore(directory).save({
    ...newRoomState(code, game.options),
    game,
    seats: game.round.holdings.map((_, seat) => {
      const name = NAMES[seat] ?? 'Bot';
      const isHuman = seat === 0 || seat === absent;
      const token = seat === 0 ? code : 'somebody else';
      return isHuman ? { kind: 'human', name, token, standIn: false } : { kind: 'bot', name };
    }),
  });
}

export function prepareTables(directory: string): void {
  for (const prefix of Object.values(BROWSERS)) {
    for (const [name, code] of Object.entries(TABLES)) {
      // A bot would not wait until the test is done.
      const absent = name === 'throwIn' || name === 'sixReactions' ? 1 : undefined;
      saveTable(directory, prefix + code, GAMES[name as keyof typeof TABLES](), absent);
    }
  }
}
