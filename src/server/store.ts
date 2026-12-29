import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RoomState } from './room';

/** Raise this when the saved state changes shape. Tables saved in an older shape are dropped. */
const FORMAT = 1;

/** Keeps each table in its own small file, so running games survive a restart. */
export class RoomStore {
  readonly #directory: string;

  constructor(directory: string) {
    this.#directory = directory;
    mkdirSync(directory, { recursive: true });
  }

  loadAll(): RoomState[] {
    return readdirSync(this.#directory)
      .filter((file) => file.endsWith('.json'))
      .flatMap((file) => {
        try {
          const saved = JSON.parse(readFileSync(join(this.#directory, file), 'utf8')) as {
            format: number;
            room: Omit<RoomState, 'leavers'> & Partial<Pick<RoomState, 'leavers'>>;
          };
          // Tables saved before people could come back have no list of them.
          return saved.format === FORMAT ? [{ leavers: [], ...saved.room }] : [];
        } catch {
          return [];
        }
      });
  }

  /** Writes beside the old file and swaps, so a crash never leaves half a table behind. */
  save(room: RoomState): void {
    const path = this.#pathOf(room.code);
    writeFileSync(`${path}.tmp`, JSON.stringify({ format: FORMAT, room }));
    renameSync(`${path}.tmp`, path);
  }

  remove(code: string): void {
    rmSync(this.#pathOf(code), { force: true });
  }

  #pathOf(code: string): string {
    return join(this.#directory, `${code}.json`);
  }
}
