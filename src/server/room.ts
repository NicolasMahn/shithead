import { randomInt } from 'node:crypto';
import { chooseAction } from '../game/bot';
import { isSettling, play, RuleError, settle, startGame, startNextRound } from '../game/engine';
import type { BotLevel } from '../game/levels';
import { seatsOf, type Seat, type TableOptions } from '../game/options';
import { runOf } from '../game/rules';
import type { Action, Game } from '../game/types';
import { viewFor } from '../game/view';
import {
  REACTION_MS,
  type Reaction,
  type RoomFault,
  type RoomInvitation,
  type RoomView,
  type SeatView,
  type ServerMessage,
  type Wish,
} from '../shared/protocol';

interface Human {
  kind: 'human';
  name: string;
  token: string;
  standIn: boolean;
  /** The number of their last wish, once they had one. */
  heard?: number;
}

/** Somebody who left and may come back to their seat, unless another person has taken it. */
interface Leaver {
  seat: Seat;
  token: string;
  /** Kept, so that a wish which arrives late cannot count after they are back. */
  heard: number;
}

type Occupant = Human | { kind: 'bot'; name: string };

/** Everything about a table that must survive a restart. */
export interface RoomState {
  code: string;
  options: TableOptions;
  seats: (Occupant | null)[];
  /** At most one for each seat. */
  leavers: Leaver[];
  botLevel: BotLevel;
  game: Game | null;
  ready: Seat[];
  updatedAt: string;
}

export class RoomError extends Error {
  constructor(readonly fault: RoomFault) {
    super(fault);
    this.name = 'RoomError';
  }
}

export type Send = (message: ServerMessage) => void;

export interface RoomOptions {
  /** How long bots think. Cards that are done with stay on the table almost as long. */
  botDelayMs: number;
  /** How long somebody may be without a connection before the table counts them as gone. */
  absentAfterMs: number;
  onChange: (state: RoomState) => void;
}

type Step = 'settle' | 'swap' | 'move' | 'moveSlowly';

/** How long each step takes, measured in the time a bot thinks. */
const STEP_LENGTH: Record<Step, number> = {
  /** The pile stays long enough to see what burned it, or which card did not fit. */
  settle: 1.3,
  swap: 1,
  move: 1,
  /** Somebody may want to complete four of a kind, and people get to be first. */
  moveSlowly: 2,
};

/** Nobody wants to wait for the bots once all people are out. */
const HURRY = 0.35;

const BOT_NAMES = ['Erna', 'Kurt', 'Hilde', 'Otto', 'Frieda', 'Emil', 'Lotte'];

const random = () => randomInt(2 ** 32) / 2 ** 32;

export function newRoomState(code: string, options: TableOptions): RoomState {
  return {
    code,
    options,
    seats: seatsOf(options.players).map(() => null),
    leavers: [],
    botLevel: 'normal',
    game: null,
    ready: [],
    updatedAt: new Date().toISOString(),
  };
}

/** One table: who sits there, the game they play, and the connections that watch it. */
export class Room {
  readonly #state: RoomState;
  readonly #options: RoomOptions;
  /** Who is here, by token. Somebody who is only just connecting is here without a connection. */
  readonly #connections = new Map<string, Set<Send>>();
  readonly #absences = new Map<string, NodeJS.Timeout>();
  /** When somebody in each seat last reacted. */
  readonly #reactedAt: number[] = [];
  /** What happens on its own next. */
  #next: { step: Step; move: number; timer: NodeJS.Timeout } | null = null;
  #isClosed = false;

  constructor(state: RoomState, options: RoomOptions) {
    this.#state = state;
    this.#options = options;
  }

  get updatedAt(): string {
    return this.#state.updatedAt;
  }

  get isWatched(): boolean {
    return this.#connections.size > 0;
  }

  get invitation(): RoomInvitation {
    const { options, seats } = this.#state;
    return {
      options,
      names: seats.flatMap((occupant) => (occupant?.kind === 'human' ? [occupant.name] : [])),
      canJoin: this.#freeSeat() !== null,
    };
  }

  /** Seats a human, if possible where they sat before. The token is the secret that proves it. */
  join(name: string, token: string): void {
    // They asked again because the first answer never reached them.
    if (this.knows(token)) return;
    const { leavers, seats } = this.#state;
    const leaver = leavers.find((other) => other.token === token);
    const seat = leaver && this.#isFree(leaver.seat) ? leaver.seat : this.#freeSeat();
    if (seat === null) throw new RoomError('roomFull');
    seats[seat] = { kind: 'human', name, token, standIn: false, heard: leaver?.heard ?? 0 };
    this.#state.leavers = leavers.filter((other) => other !== leaver && other.seat !== seat);
    this.#awaitConnection(token);
    this.#changed();
  }

  knows(token: string): boolean {
    return this.#seatOf(token) !== null;
  }

  /** Returns a function that ends the connection, or null for an unknown token. */
  connect(token: string, send: Send): (() => void) | null {
    const human = this.#humanAt(this.#seatOf(token));
    if (!human) return null;

    human.standIn = false;
    clearTimeout(this.#absences.get(token));
    this.#absences.delete(token);
    this.#connections.set(token, (this.#connections.get(token) ?? new Set()).add(send));
    this.#changed();
    return () => {
      const own = this.#connections.get(token);
      if (own?.delete(send) && own.size === 0 && !this.#isClosed) this.#awaitConnection(token);
    };
  }

  /** Gives somebody without a connection a while before they count as gone. */
  #awaitConnection(token: string): void {
    this.#connections.set(token, new Set());
    const giveUp = () => {
      this.#absences.delete(token);
      this.#connections.delete(token);
      this.#continueIfReady();
      this.#changed();
    };
    const timer = setTimeout(() => this.#guarded(giveUp), this.#options.absentAfterMs);
    this.#absences.set(token, timer);
  }

  /** Carries out a wish. Throws a RoomError or RuleError if it is not allowed. */
  handle(token: string, number: number, wish: Wish): void {
    const seat = this.#seatOf(token);
    const human = this.#humanAt(seat);
    if (seat === null || !human) return;
    // It came twice, or was overtaken by the next one. The table as it is answers that.
    if (number <= (human.heard ?? 0)) return this.#showTo(token);
    human.heard = number;
    const round = this.#state.game?.round;
    switch (wish.type) {
      case 'sit':
        this.#sit(seat, wish.seat);
        break;
      case 'start':
        this.#start();
        break;
      case 'play':
        if (wish.round !== round?.number || wish.move !== round.move) {
          throw new RuleError('tooLate');
        }
        this.#play(seat, wish.action);
        break;
      case 'botLevel':
        this.#state.botLevel = wish.level;
        break;
      case 'nextRound':
        // It may arrive when others have gone on. Then it must not count for a later round.
        if (wish.round !== round?.number || !this.#awaitsNextRound()) break;
        if (this.#state.ready.includes(seat)) break;
        this.#state.ready.push(seat);
        this.#continueIfReady();
        break;
      case 'standIn':
        this.#standIn(wish.seat);
        break;
      case 'leave':
        this.#leave(seat, token);
        break;
    }
    this.#changed();
  }

  /** Shows a reaction to everybody who is here now. It leaves no trace in the table's state. */
  react(token: string, from: Send, reaction: Reaction): void {
    const seat = this.#seatOf(token);
    if (seat === null || !this.#state.game) return;
    // What was stuck in a dead connection arrives after the player is back on a newer one.
    if ([...(this.#connections.get(token) ?? [])].at(-1) !== from) return;
    const now = Date.now();
    if (now - (this.#reactedAt[seat] ?? 0) < REACTION_MS) return;
    this.#reactedAt[seat] = now;
    for (const connections of this.#connections.values()) {
      for (const send of connections) send({ type: 'reaction', seat, reaction });
    }
  }

  /** Ends the table's activity. Connections that end later no longer change it. */
  close(): void {
    this.#isClosed = true;
    this.#stopNext();
    for (const absence of this.#absences.values()) clearTimeout(absence);
  }

  #sit(from: Seat, to: Seat): void {
    const { game, seats } = this.#state;
    if (game) throw new RoomError('gameRunning');
    if (seats[to] !== null) throw new RoomError('seatTaken');
    seats[to] = seats[from] ?? null;
    seats[from] = null;
  }

  #start(): void {
    const { game, options, seats } = this.#state;
    if (game) throw new RoomError('gameRunning');
    const taken = new Set(seats.map((occupant) => occupant?.name));
    const names = BOT_NAMES.filter((name) => !taken.has(name));
    this.#state.seats = seats.map(
      (occupant) => occupant ?? { kind: 'bot', name: names.shift() ?? 'Bot' },
    );
    this.#state.game = startGame(options, random);
    this.#state.ready = [];
  }

  #play(seat: Seat, action: Action): void {
    if (!this.#state.game) throw new RoomError('gameNotRunning');
    this.#state.game = play(this.#state.game, seat, action);
  }

  /** The next round starts once every human who is here wants it. */
  #continueIfReady(): void {
    const { game, ready, seats } = this.#state;
    if (!game || !this.#awaitsNextRound() || ready.length === 0) return;
    const isMissing = seats.some(
      (occupant, seat) =>
        occupant?.kind === 'human' && this.#isConnected(occupant) && !ready.includes(seat),
    );
    if (isMissing) return;
    this.#state.game = startNextRound(game, random);
    this.#state.ready = [];
  }

  #awaitsNextRound(): boolean {
    return this.#state.game?.round.status.phase === 'over';
  }

  #standIn(seat: Seat): void {
    const occupant = this.#state.seats[seat];
    if (occupant?.kind !== 'human' || this.#isConnected(occupant)) {
      throw new RoomError('playerIsHere');
    }
    occupant.standIn = true;
  }

  #leave(seat: Seat, token: string): void {
    const { game, leavers, seats } = this.#state;
    const human = this.#humanAt(seat);
    if (!human) return;
    seats[seat] = game ? { kind: 'bot', name: human.name } : null;
    this.#state.leavers = [
      ...leavers.filter((other) => other.seat !== seat),
      { seat, token, heard: human.heard ?? 0 },
    ];
    this.#state.ready = this.#state.ready.filter((other) => other !== seat);
    this.#connections.delete(token);
    this.#continueIfReady();
  }

  /** Before the game any empty seat, afterwards the seat of a bot. */
  #isFree(seat: Seat): boolean {
    const occupant = this.#state.seats[seat];
    return this.#state.game ? occupant?.kind === 'bot' : !occupant;
  }

  /** A seat that somebody may come back to is given away last. */
  #freeSeat(): Seat | null {
    const { leavers, options } = this.#state;
    const free = seatsOf(options.players).filter((seat) => this.#isFree(seat));
    const isLeft = (seat: Seat) => leavers.some((leaver) => leaver.seat === seat);
    return free.find((seat) => !isLeft(seat)) ?? free[0] ?? null;
  }

  #seatOf(token: string): Seat | null {
    const seat = this.#state.seats.findIndex(
      (occupant) => occupant?.kind === 'human' && occupant.token === token,
    );
    return seat < 0 ? null : seat;
  }

  #humanAt(seat: Seat | null): Human | null {
    const occupant = seat === null ? null : this.#state.seats[seat];
    return occupant?.kind === 'human' ? occupant : null;
  }

  #isConnected(occupant: Occupant): boolean {
    return occupant.kind === 'bot' || this.#connections.has(occupant.token);
  }

  #changed(): void {
    if (this.#isClosed) return;
    this.#state.updatedAt = new Date().toISOString();
    this.#options.onChange(this.#state);
    this.#broadcast();
    this.#schedule();
  }

  #broadcast(): void {
    for (const token of this.#connections.keys()) this.#showTo(token);
  }

  #showTo(token: string): void {
    const seat = this.#seatOf(token);
    if (seat === null) return;
    const room = this.#viewFor(seat);
    for (const send of this.#connections.get(token) ?? []) send({ type: 'room', room });
  }

  #viewFor(seat: Seat): RoomView {
    const { code, options, botLevel, game, ready, seats } = this.#state;
    return {
      code,
      options,
      seat,
      botLevel,
      ready,
      heard: this.#humanAt(seat)?.heard ?? 0,
      game: game && viewFor(game, seat),
      seats: seats.map(
        (occupant): SeatView | null =>
          occupant && {
            name: occupant.name,
            kind: occupant.kind,
            connected: this.#isConnected(occupant),
            standIn: occupant.kind === 'human' && occupant.standIn,
          },
      ),
    };
  }

  /** The table moves on its own only while somebody watches, so an abandoned one costs nothing. */
  #schedule(): void {
    const step = this.isWatched ? this.#nextStep() : null;
    const move = this.#state.game?.round.move ?? 0;
    if (step && this.#next?.step === step && this.#next.move === move) return;
    this.#stopNext();
    if (!step) return;
    const pace = this.#options.botDelayMs * (this.#arePeoplePlaying() ? 1 : HURRY);
    const timer = setTimeout(() => {
      this.#next = null;
      if (this.isWatched) this.#guarded(() => this.#moveOn());
    }, pace * STEP_LENGTH[step]);
    this.#next = { step, move, timer };
  }

  /** A mistake at one table must not take the others down with it. */
  #guarded(work: () => void): void {
    try {
      work();
    } catch (error) {
      console.error(`Table ${this.#state.code} failed:`, error);
    }
  }

  #stopNext(): void {
    if (this.#next) clearTimeout(this.#next.timer);
    this.#next = null;
  }

  #nextStep(): Step | null {
    const { game } = this.#state;
    if (!game) return null;
    if (isSettling(game)) return 'settle';
    if (!this.#nextBotMove()) return null;
    if (game.round.status.phase === 'swap') return 'swap';
    return game.options.throwingIn && runOf(game.round.pile) > 1 ? 'moveSlowly' : 'move';
  }

  #moveOn(): void {
    const { game } = this.#state;
    if (!game) return;
    if (isSettling(game)) {
      this.#state.game = settle(game);
    } else {
      let move = this.#nextBotMove();
      if (move) this.#play(move.seat, move.action);
      // All bots exchange their cards at once, because nobody has to follow that.
      while (move && this.#state.game?.round.status.phase === 'swap') {
        move = this.#nextBotMove();
        if (move) this.#play(move.seat, move.action);
      }
    }
    this.#changed();
  }

  /** Whoever can throw in comes before whoever is on turn. */
  #nextBotMove(): { seat: Seat; action: Action } | null {
    const { game, botLevel, seats } = this.#state;
    if (!game) return null;
    const { status } = game.round;
    const moves = seats.flatMap((occupant, seat) => {
      if (occupant?.kind !== 'bot' && !occupant?.standIn) return [];
      const action = chooseAction(viewFor(game, seat), botLevel, random);
      return action ? [{ seat, action }] : [];
    });
    const isOnTurn = (seat: Seat) => status.phase === 'play' && status.turn === seat;
    return moves.find(({ seat }) => !isOnTurn(seat)) ?? moves[0] ?? null;
  }

  #arePeoplePlaying(): boolean {
    const { game, seats } = this.#state;
    return seats.some(
      (occupant, seat) =>
        occupant?.kind === 'human' && !occupant.standIn && !game?.round.finished.includes(seat),
    );
  }
}
