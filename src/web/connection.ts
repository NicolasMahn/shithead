import {
  CLOSE_UNKNOWN,
  type ClientMessage,
  type RoomView,
  type ServerMessage,
  type Wish,
} from '../shared/protocol';
import { isPending } from './wish';

export interface ConnectionState {
  status: 'connecting' | 'open' | 'unknown';
  room: RoomView | null;
  /** The server's answer to the last wish, if it refused it. */
  refusal: Extract<ServerMessage, { type: 'refused' }>['reason'] | null;
  /** What the player asked for, until the table shows it or the server refuses it. */
  wish: Wish | null;
}

/** Runs the screen update for a new table state. The table uses it to animate the cards. */
export type Present = (before: RoomView | null, after: RoomView, update: () => void) => void;

const RETRY_MS = [300, 1000, 2000, 4000];
/** Connecting takes several trips to the server and back, which is slow on a bad network. */
const CONNECT_MS = 10_000;
/** A dead connection looks just like a quiet one. So a quiet one is asked whether it still lives. */
const QUIET_MS = 5000;
const ANSWER_MS = 5000;

/** The server did not understand the last message or failed over it, and would do so again. */
const CLOSE_FAILED: readonly number[] = [1008, 1011];

/**
 * Keeps one seat connected to the server and reconnects on its own. A wish survives that: it is
 * sent again once the table is back, unless the table shows that it came true.
 */
export class RoomConnection {
  readonly #url: string;
  readonly #token: string;
  readonly #present: Present;
  readonly #listeners = new Set<() => void>();
  #state: ConnectionState = { status: 'connecting', room: null, refusal: null, wish: null };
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
    this.#update({ wish, refusal: null });
    if (this.#state.status === 'open') this.#transmit(wish);
  };

  readonly leave = (): void => {
    if (this.#state.status === 'open') this.#transmit({ type: 'leave' });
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
    this.#update({ status: 'connecting' });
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
      if (CLOSE_FAILED.includes(code)) this.#update({ wish: null });
      if (code === CLOSE_UNKNOWN) {
        window.clearTimeout(this.#timer);
        this.#update({ status: 'unknown', wish: null });
        return;
      }
      this.#update({ status: 'connecting' });
      const delay = RETRY_MS[Math.min(this.#retries++, RETRY_MS.length - 1)] ?? 0;
      this.#next(delay, () => this.#connect());
    };
  }

  #transmit(message: ClientMessage): void {
    this.#socket?.send(JSON.stringify(message));
    this.#next(ANSWER_MS, this.#reconnect);
  }

  #receive(message: ServerMessage): void {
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

  #show(room: RoomView): void {
    const { room: before, status, wish: asked } = this.#state;
    const wish = asked && isPending(asked, before, room) ? asked : null;
    // The connection may have been lost before the wish arrived, or before its answer did.
    if (wish && status !== 'open') this.#transmit(wish);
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
