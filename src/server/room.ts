import { randomInt } from 'node:crypto';
import { chooseAction } from '../game/bot';
import { isSettling, play, RuleError, settle, startGame, startNextRound } from '../game/engine';
import type { BotLevel } from '../game/levels';
import { seatsOf, type Seat, type TableOptions } from '../game/options';
import { runOf } from '../game/rules';
import type { Action, Game } from '../game/types';
import { viewFor } from '../game/view';
import type {
  RoomFault,
  RoomInvitation,
  RoomView,
  SeatView,
  ServerMessage,
  Wish,
} from '../shared/protocol';

type Occupant =
  { kind: 'human'; name: string; token: string; standIn: boolean } | { kind: 'bot'; name: string };

/** Everything about a table that must survive a restart. */
export interface RoomState {
  code: string;
  options: TableOptions;
  seats: (Occupant | null)[];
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
  /** The last human left. */
  onEmpty: (code: string) => void;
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
  /** Who is here, by token. Somebody who just lost their connection is still here, without any. */
  readonly #connections = new Map<string, Set<Send>>();
  readonly #absences = new Map<string, NodeJS.Timeout>();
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

  /** Seats a new human. The token is the secret that lets them come back. */
  join(name: string, token: string): void {
    // They asked again because the first answer never reached them.
    if (this.#seatOf(token) !== null) return;
    const seat = this.#freeSeat();
    if (seat === null) throw new RoomError('roomFull');
    this.#state.seats[seat] = { kind: 'human', name, token, standIn: false };
    this.#changed();
  }

  /** Returns a function that ends the connection, or null for an unknown token. */
  connect(token: string, send: Send): (() => void) | null {
    const seat = this.#seatOf(token);
    const occupant = seat === null ? null : this.#state.seats[seat];
    if (occupant?.kind !== 'human') return null;

    occupant.standIn = false;
    clearTimeout(this.#absences.get(token));
    this.#connections.set(token, (this.#connections.get(token) ?? new Set()).add(send));
    this.#changed();
    return () => {
      const own = this.#connections.get(token);
      if (!own?.delete(send) || own.size > 0 || this.#isClosed) return;
      const { absentAfterMs } = this.#options;
      this.#absences.set(
        token,
        setTimeout(() => this.#guarded(() => this.#missOut(token)), absentAfterMs),
      );
    };
  }

  /** Somebody has been without a connection for too long. */
  #missOut(token: string): void {
    this.#absences.delete(token);
    this.#connections.delete(token);
    this.#continueIfReady();
    this.#changed();
  }

  /** Carries out what a player asked for. Throws a RoomError or RuleError if it is not allowed. */
  handle(token: string, message: Wish | { type: 'leave' }): void {
    const seat = this.#seatOf(token);
    if (seat === null) return;
    switch (message.type) {
      case 'sit':
        this.#sit(seat, message.seat);
        break;
      case 'start':
        this.#start();
        break;
      case 'play':
        if (message.move !== this.#state.game?.round.move) throw new RuleError('tooLate');
        this.#play(seat, message.action);
        break;
      case 'botLevel':
        this.#state.botLevel = message.level;
        break;
      case 'nextRound':
        // A second tap may arrive after the next round has started. It must not count for that one.
        if (!this.#awaitsNextRound() || this.#state.ready.includes(seat)) return;
        this.#state.ready.push(seat);
        this.#continueIfReady();
        break;
      case 'standIn':
        this.#standIn(message.seat);
        break;
      case 'leave':
        this.#leave(seat, token);
        break;
    }
    this.#changed();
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
    const { game, seats } = this.#state;
    const occupant = seats[seat];
    seats[seat] = game && occupant ? { kind: 'bot', name: occupant.name } : null;
    this.#state.ready = this.#state.ready.filter((other) => other !== seat);
    this.#connections.delete(token);
    this.#continueIfReady();
  }

  /** Before the game any empty seat, afterwards the seat of a bot. */
  #freeSeat(): Seat | null {
    const { game, seats } = this.#state;
    const free = seats.findIndex((occupant) => (game ? occupant?.kind === 'bot' : !occupant));
    return free < 0 ? null : free;
  }

  #seatOf(token: string): Seat | null {
    const seat = this.#state.seats.findIndex(
      (occupant) => occupant?.kind === 'human' && occupant.token === token,
    );
    return seat < 0 ? null : seat;
  }

  #isConnected(occupant: Occupant): boolean {
    return occupant.kind === 'bot' || this.#connections.has(occupant.token);
  }

  #changed(): void {
    if (this.#isClosed) return;
    if (!this.#state.seats.some((occupant) => occupant?.kind === 'human')) {
      this.close();
      this.#options.onEmpty(this.#state.code);
      return;
    }
    this.#state.updatedAt = new Date().toISOString();
    this.#options.onChange(this.#state);
    this.#broadcast();
    this.#schedule();
  }

  #broadcast(): void {
    for (const [token, sends] of this.#connections) {
      const seat = this.#seatOf(token);
      if (seat === null) continue;
      const room = this.#viewFor(seat);
      for (const send of sends) send({ type: 'room', room });
    }
  }

  #viewFor(seat: Seat): RoomView {
    const { code, options, botLevel, game, ready, seats } = this.#state;
    return {
      code,
      options,
      seat,
      botLevel,
      ready,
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
    const step = this.isWatched ? this.#guarded(() => this.#nextStep()) : null;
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
  #guarded<T>(work: () => T): T | null {
    try {
      return work();
    } catch (error) {
      console.error(`Table ${this.#state.code} failed:`, error);
      return null;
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
