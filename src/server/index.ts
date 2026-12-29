import { fileURLToPath } from 'node:url';
import { buildApp } from './app';

const app = await buildApp({
  dataDirectory: process.env.DATA_DIR ?? 'data/rooms',
  webDirectory: process.env.WEB_DIR ?? fileURLToPath(new URL('./web', import.meta.url)),
  botDelayMs: Number(process.env.BOT_DELAY_MS ?? 1000),
  absentAfterMs: Number(process.env.ABSENT_AFTER_MS ?? 5000),
  logger: true,
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.close().then(() => process.exit(0)));
}

await app.listen({ host: process.env.HOST ?? '127.0.0.1', port: Number(process.env.PORT ?? 4350) });
