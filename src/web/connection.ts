import type { Seat } from '../game/options';
import {
  CLOSE_UNKNOWN,
  REACTION_MS,
  type ClientMessage,
  type Reaction,
  type RoomView,
  type ServerMessage,
  type Wish,
} from '../shared/protocol';

export interface ConnectionState {
  status: 'connecting' | 'open' | 'unknown';
  room: RoomView | null;
  /** The server's answer to the last wish, if it refused it. */
  refusal: Extract<ServerMessage, { type: 'refused' }>['reason'] | null;
  /** What the player asked for, until the server has dealt with it. */
  wish: Wish | null;
  reactions: Reactions;
}

/** What the players show right now, by seat. */
export type Reactions = ReadonlyMap<Seat, Reaction>;

/** Runs the screen update for a new table state. The table uses it to animate the cards. */
export type Present = (before: RoomView | null, after: RoomView, update: () => void) => void;

const RETRY_MS = [300, 1000, 2000, 4000];
/** Connecting takes several trips to the server and back, which is slow on a bad network. */
const CONNECT_MS = 10_000;
/** A dead connection looks just like a quiet one. So a quiet one is asked whether it still lives. */
const QUIET_MS = 5000;
const ANSWER_MS = 5000;

/** The server did not understand the last message, and would not do so later. */
const CLOSE_NONSENSE = 1008;

/**
 * Keeps one seat connected to the server and reconnects on its own. A wish survives that: it is
 * sent again until the server has heard it.
 */
export class RoomConnection {
  readonly #url: string;
  readonly #token: string;
  readonly #present: Present;
  readonly #listeners = new Set<() => void>();
  #state: ConnectionState = {
    status: 'connecting',
    room: null,
    refusal: null,
    wish: null,
    reactions: new Map(),
  };
  readonly #reactionTimers = new Map<Seat, number>();
  /** Of the last wish. */
  #number = 0;
  #socket: WebSocket | null = null;
  #retries = 0;
  #timer: number | undefined;

  constructor(code: string, token: string, present: Present) {
    const { protocol, host } = window.location;
    this.#url = `${protocol === 'https:' ? 'wss' : 'ws'}://${host}/api/rooms/${code}/live`;
    this.#token = token;
    this.#present = present;
  }

  /** Connects for as long as somebody listens. */
  readonly subscribe = (listener: () => void): (() => void) => {
    if (this.#listeners.size === 0) this.#open();
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
      if (this.#listeners.size === 0) this.#close();
    };
  };

  readonly current = (): ConnectionState => this.#state;

  /** One wish at a time. Without a connection it waits for the next one. */
  readonly send = (wish: Wish): void => {
    if (this.#state.wish) return;
    // The time, so that a page that was loaded again never repeats a number that is still on its way.
    this.#number = Math.max(this.#number + 1, Date.now());
    this.#update({ wish, refusal: null });
    if (this.#state.status === 'open') this.#ask(wish);
  };

  /** Without a connection it is gone, because nobody wants to see it later. */
  readonly react = (reaction: Reaction): void => {
    if (this.#state.status !== 'open') return;
    const message: ClientMessage = { type: 'react', reaction };
    // The server may ignore it, so there is no answer to wait for.
    this.#socket?.send(JSON.stringify(message));
  };

  #open(): void {
    document.addEventListener('visibilitychange', this.#onVisible);
    window.addEventListener('online', this.#reconnect);
    this.#connect();
  }

  #close(): void {
    document.removeEventListener('visibilitychange', this.#onVisible);
    window.removeEventListener('online', this.#reconnect);
    window.clearTimeout(this.#timer);
    this.#drop();
  }

  /** A phone that slept may hold a dead connection that still looks open. */
  readonly #onVisible = () => {
    if (document.visibilityState === 'visible') this.#reconnect();
  };

  readonly #reconnect = () => {
    if (this.#state.status === 'unknown') return;
    this.#drop();
    this.#connect();
  };

  #drop(): void {
    const socket = this.#socket;
    this.#socket = null;
    socket?.close();
  }

  #connect(): void {
    const socket = new WebSocket(this.#url);
    this.#socket = socket;
    // A phone that slept also stopped the clock that hides reactions.
    this.#update({ status: 'connecting', reactions: new Map() });
    this.#next(CONNECT_MS, this.#reconnect);
    socket.onopen = () => {
      if (this.#socket === socket) this.#transmit({ type: 'hello', token: this.#token });
    };
    socket.onmessage = ({ data }: MessageEvent<string>) => {
      if (this.#socket === socket) this.#receive(JSON.parse(data) as ServerMessage);
    };
    socket.onclose = ({ code }) => {
      if (this.#socket !== socket) return;
      this.#socket = null;
      if (code === CLOSE_UNKNOWN) {
        window.clearTimeout(this.#timer);
        this.#update({ status: 'unknown' });
        return;
      }
      if (code === CLOSE_NONSENSE) this.#update({ wish: null });
      this.#update({ status: 'connecting' });
      const delay = RETRY_MS[Math.min(this.#retries++, RETRY_MS.length - 1)] ?? 0;
      this.#next(delay, () => this.#connect());
    };
  }

  #ask(wish: Wish): void {
    this.#transmit({ type: 'wish', number: this.#number, wish });
  }

  #transmit(message: ClientMessage): void {
    this.#socket?.send(JSON.stringify(message));
    this.#next(ANSWER_MS, this.#reconnect);
  }

  #receive(message: ServerMessage): void {
    // It says nothing about a wish, so it must not put off asking again.
    if (message.type === 'reaction') return this.#showReaction(message.seat, message.reaction);
    this.#retries = 0;
    this.#next(QUIET_MS, () => this.#transmit({ type: 'ping' }));
    switch (message.type) {
      case 'pong':
        return;
      case 'refused':
        return this.#update({ refusal: message.reason, wish: null });
      case 'room':
        return this.#show(message.room);
    }
  }

  #showReaction(seat: Seat, reaction: Reaction): void {
    // A phone that wakes up first gets what it slept through.
    if (document.hidden) return;
    this.#update({ reactions: new Map(this.#state.reactions).set(seat, reaction) });
    window.clearTimeout(this.#reactionTimers.get(seat));
    const hide = () => {
      const reactions = new Map(this.#state.reactions);
      reactions.delete(seat);
      this.#update({ reactions });
    };
    this.#reactionTimers.set(seat, window.setTimeout(hide, REACTION_MS));
  }

  #show(room: RoomView): void {
    const { room: before, status } = this.#state;
    const wish = room.heard < this.#number ? this.#state.wish : null;
    this.#number = Math.max(this.#number, room.heard);
    if (wish && status !== 'open') this.#ask(wish);
    this.#present(before, room, () => this.#update({ status: 'open', room, refusal: null, wish }));
  }

  /** What to do if nothing happens until then. There is only ever one such thing. */
  #next(delay: number, act: () => void): void {
    window.clearTimeout(this.#timer);
    this.#timer = window.setTimeout(act, delay);
  }

  #update(change: Partial<ConnectionState>): void {
    this.#state = { ...this.#state, ...change };
    for (const listener of this.#listeners) listener();
  }
}
