import { randomInt } from 'node:crypto';
import type { TableOptions } from '../game/options';
import { newRoomState, Room, type RoomOptions, type RoomState } from './room';
import type { RoomStore } from './store';

const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';
const CODE_LENGTH = 5;
const MAX_ROOMS = 1000;
const KEEP_IDLE_MS = 14 * 24 * 60 * 60 * 1000;

export type Pace = Pick<RoomOptions, 'botDelayMs' | 'absentAfterMs'>;

/** All open tables. */
export class Rooms {
  readonly #rooms = new Map<string, Room>();
  readonly #store: RoomStore;
  readonly #pace: Pace;

  constructor(store: RoomStore, pace: Pace) {
    this.#store = store;
    this.#pace = pace;
    for (const state of store.loadAll()) this.#open(state);
    this.removeIdle();
  }

  get(code: string): Room | undefined {
    return this.#rooms.get(code);
  }

  /** Returns null when the server is full. */
  create(options: TableOptions): { code: string; room: Room } | null {
    if (this.#rooms.size >= MAX_ROOMS) return null;
    let code: string;
    do code = randomCode();
    while (this.#rooms.has(code));
    return { code, room: this.#open(newRoomState(code, options)) };
  }

  removeIdle(now = Date.now()): void {
    for (const [code, room] of this.#rooms) {
      if (!room.isWatched && now - Date.parse(room.updatedAt) > KEEP_IDLE_MS) this.#remove(code);
    }
  }

  close(): void {
    for (const room of this.#rooms.values()) room.close();
  }

  #open(state: RoomState): Room {
    const room = new Room(state, {
      ...this.#pace,
      onChange: (changed) => this.#store.save(changed),
      onEmpty: (code) => this.#remove(code),
    });
    this.#rooms.set(state.code, room);
    return room;
  }

  #remove(code: string): void {
    this.#rooms.get(code)?.close();
    this.#rooms.delete(code);
    this.#store.remove(code);
  }
}

function randomCode(): string {
  return Array.from(
    { length: CODE_LENGTH },
    () => CODE_LETTERS[randomInt(CODE_LETTERS.length)],
  ).join('');
}
