import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepareTables } from './tables';

const directory = mkdtempSync(join(tmpdir(), 'shithead-e2e-'));
prepareTables(directory);
process.env.DATA_DIR = directory;
// Faster than real, but slow enough that a busy computer still shows a pile before it burns.
process.env.BOT_DELAY_MS = '600';
// The built server, exactly as it is deployed.
await import(new URL('../dist/server.mjs', import.meta.url).href);
