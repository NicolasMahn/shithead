import {
  CLOSE_UNKNOWN,
  type ClientMessage,
  type RoomView,
  type ServerMessage,
} from '../shared/protocol';

export interface ConnectionState {
  status: 'connecting' | 'open' | 'lost' | 'unknown';
  room: RoomView | null;
  /** The server's answer to the last move, if it refused it. */
  refusal: Extract<ServerMessage, { type: 'refused' }>['reason'] | null;
  /** A move is on its way. */
  isWaiting: boolean;
}

/** Runs the screen update for a new table state. The table uses it to animate the cards. */
export type Present = (before: RoomView | null, after: RoomView, update: () => void) => void;

const RETRY_MS = [300, 1000, 2000, 4000];

/** Keeps one seat connected to the server and reconnects on its own. */
export class RoomConnection {
  readonly #url: string;
  readonly #token: string;
  readonly #present: Present;
  readonly #listeners = new Set<() => void>();
  #state: ConnectionState = {
    status: 'connecting',
    room: null,
    refusal: null,
    isWaiting: false,
  };
  #socket: WebSocket | null = null;
  #retries = 0;
  #retryTimer: number | undefined;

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

  readonly send = (message: ClientMessage): void => {
    if (this.#socket?.readyState !== WebSocket.OPEN) return;
    this.#socket.send(JSON.stringify(message));
    if (message.type === 'play') this.#update({ isWaiting: true, refusal: null });
  };

  #open(): void {
    document.addEventListener('visibilitychange', this.#onVisible);
    window.addEventListener('online', this.#reconnect);
    this.#connect();
  }

  #close(): void {
    document.removeEventListener('visibilitychange', this.#onVisible);
    window.removeEventListener('online', this.#reconnect);
    window.clearTimeout(this.#retryTimer);
    this.#drop();
  }

  /** A phone that slept may hold a dead connection that still looks open. */
  readonly #onVisible = () => {
    if (document.visibilityState === 'visible') this.#reconnect();
  };

  readonly #reconnect = () => {
    if (this.#state.status === 'unknown') return;
    window.clearTimeout(this.#retryTimer);
    this.#drop();
    this.#update({ status: 'connecting', isWaiting: false });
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
    socket.onopen = () => socket.send(JSON.stringify({ type: 'hello', token: this.#token }));
    socket.onmessage = ({ data }: MessageEvent<string>) => {
      if (this.#socket === socket) this.#receive(JSON.parse(data) as ServerMessage);
    };
    socket.onclose = ({ code }) => {
      if (this.#socket !== socket) return;
      this.#socket = null;
      if (code === CLOSE_UNKNOWN) return this.#update({ status: 'unknown', isWaiting: false });
      this.#update({ status: 'lost', isWaiting: false });
      const delay = RETRY_MS[Math.min(this.#retries++, RETRY_MS.length - 1)];
      this.#retryTimer = window.setTimeout(() => this.#connect(), delay);
    };
  }

  #receive(message: ServerMessage): void {
    this.#retries = 0;
    if (message.type === 'refused') {
      this.#update({ refusal: message.reason, isWaiting: false });
      return;
    }
    this.#present(this.#state.room, message.room, () =>
      this.#update({ status: 'open', room: message.room, refusal: null, isWaiting: false }),
    );
  }

  #update(change: Partial<ConnectionState>): void {
    this.#state = { ...this.#state, ...change };
    for (const listener of this.#listeners) listener();
  }
}
