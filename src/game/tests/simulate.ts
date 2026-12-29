import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseAction } from '../bot';
import { isSettling, play, settle, startGame, type Random } from '../engine';
import { BOT_LEVELS, type BotLevel } from '../levels';
import {
  decksFor,
  DEFAULT_OPTIONS,
  seatsOf,
  type PlayerCount,
  type Seat,
  type TableOptions,
} from '../options';
import { choicesOf, faultOf } from '../rules';
import type { Action, Game, PlayerView } from '../types';
import { viewFor } from '../view';
import { seeded } from './testing';

/** Rounds are certain to end, so this only keeps a mistake from running forever. */
const MOVES_LIMIT = 5000;
const ROUNDS_PER_TABLE = 6;

export type Choose = (view: PlayerView, random: Random) => Action | null;

/** Every combination of rules that a table can be opened with. */
function everyTable(players: PlayerCount): TableOptions[] {
  const both = [true, false];
  return both.flatMap((invisibleThree) =>
    both.flatMap((lowerSeven) =>
      both.flatMap((skippingEight) =>
        both.flatMap((turningJack) =>
          both.map((throwingIn) => {
            return {
              players,
              invisibleThree,
              lowerSeven,
              skippingEight,
              turningJack,
              throwingIn,
              openToWatchers: true,
            };
          }),
        ),
      ),
    ),
  );
}

/** Plays rounds with this many players at every kind of table. */
export function simulate(players: PlayerCount) {
  const playAll = (chooseFor: (seed: number) => Choose) => {
    let seed = 0;
    for (const options of everyTable(players)) {
      for (let round = 0; round < ROUNDS_PER_TABLE; round++) {
        const choose = chooseFor(++seed);
        playRound(options, seed, () => choose);
      }
    }
  };
  test(`${players} bots of every level finish their rounds within the rules`, () =>
    playAll((seed) => {
      const level = BOT_LEVELS[seed % BOT_LEVELS.length] ?? 'normal';
      return (view, random) => chooseAction(view, level, random);
    }));
  test(`${players} players with odd ideas finish their rounds within the rules`, () =>
    playAll(() => chooseOddly));
}

/** Plays one round to its end, checks the table after every single move, and returns who lost. */
export function playRound(options: TableOptions, seed: number, chooseFor: (seat: Seat) => Choose) {
  const random = seeded(seed);
  let game = startGame(options, random);
  for (let count = 0; ; count++) {
    const context = () => `move ${count} of round ${seed}, ${JSON.stringify(options)}`;
    const { status } = game.round;
    if (status.phase === 'over') return { shithead: status.shithead, moves: count, game };
    if (count === MOVES_LIMIT) assert.fail(`${context()}: the round does not end`);
    game = isSettling(game) ? settle(game) : move(game, random, chooseFor);
    assertSound(game, context);
  }
}

function move(game: Game, random: Random, chooseFor: (seat: Seat) => Choose): Game {
  const { status } = game.round;
  // Whoever throws in is faster than whoever is on turn.
  const isOnTurn = (seat: Seat) => Number(status.phase === 'play' && status.turn === seat);
  const seats = seatsOf(game.options.players).toSorted((a, b) => isOnTurn(a) - isOnTurn(b));
  for (const seat of seats) {
    const action = chooseFor(seat)(viewFor(game, seat), random);
    if (action) return play(game, seat, action);
  }
  throw new Error(`Everybody waits: ${JSON.stringify(status)}`);
}

/** Half of all moves are odd, as those of people are. The table and the bots must cope with them. */
const chooseOddly: Choose = (view, random) => {
  const { status, seat, tables } = view;
  if (random() < 0.5) return chooseAction(view, 'normal', random);
  if (status.phase === 'play' && status.turn !== seat && random() < 0.9) return null;
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  const card = pick(choicesOf(view));
  const same = choicesOf(view).filter(({ rank }) => rank === card?.rank);
  const attempts: Action[] = [
    { type: 'play', cards: same.slice(0, 1 + Math.floor(random() * 4)).map(({ id }) => id) },
    { type: 'reveal', index: Math.floor(random() * 3) },
    {
      type: 'swap',
      hand: pick(view.hand)?.id ?? -1,
      open: pick(tables[seat]?.open ?? [])?.id ?? -1,
    },
  ];
  // Taking the pile for no reason too often would make a round endless.
  if (random() < 0.05) attempts.unshift({ type: 'take' });
  return (
    attempts.find((action) => faultOf(view, action) === null) ??
    chooseAction(view, 'normal', random)
  );
};

/** How often one of the weaker players loses against as many stronger ones. */
export function lossShare(better: BotLevel, worse: BotLevel, players: 2 | 4, rounds: number) {
  const options = { ...DEFAULT_OPTIONS, players };
  let lost = 0;
  for (let seed = 1; seed <= rounds; seed++) {
    const isWorse = (seat: Seat) => (seat + seed) % 2 === 0;
    const { shithead } = playRound(
      options,
      seed,
      (seat) => (view, random) => chooseAction(view, isWorse(seat) ? worse : better, random),
    );
    if (isWorse(shithead)) lost += 1;
  }
  return lost / rounds;
}

function assertSound({ round, options }: Game, context: () => string) {
  const isTrue = (condition: boolean, problem: string) => {
    if (!condition) assert.fail(`${context()}: ${problem}`);
  };
  const { status, holdings, finished } = round;
  const total = decksFor(options.players) * 52;
  const held = holdings.map(({ hand, open, blind }) =>
    [...hand, ...open, ...blind].filter((card) => card !== null),
  );
  const cards = [round.stock, round.pile, round.burned, ...held].flat();
  isTrue(cards.length === total, 'a card got lost or exists twice');
  isTrue(new Set(cards.map(({ id }) => id)).size === total, 'a card exists twice');
  // Somebody whose last card did not fit has nothing, until they take the pile.
  const taking = status.phase === 'bust' ? status.seat : null;
  held.forEach((own, seat) => {
    const isDone = own.length === 0 && seat !== taking;
    isTrue(finished.includes(seat) === isDone, 'only somebody without cards is finished');
  });
  if (status.phase !== 'play' && status.phase !== 'burn') return;
  const next = status.phase === 'play' ? status.turn : status.seat;
  isTrue(!finished.includes(next), 'somebody without cards is on turn');
  if (round.stock.length > 0) {
    isTrue(
      holdings.every(({ hand }) => hand.length >= 3),
      'a hand was not refilled',
    );
  }
}
