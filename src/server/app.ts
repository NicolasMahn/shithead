import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { RuleError } from '../game/engine';
import { CLOSE_UNKNOWN, ROOM_CODE, type ServerMessage } from '../shared/protocol';
import { RoomError } from './room';
import { Rooms, type Pace } from './rooms';
import { clientMessageSchema, nameSchema, optionsSchema, tokenSchema } from './schemas';
import { RoomStore } from './store';

export interface AppOptions extends Pace {
  dataDirectory: string;
  webDirectory: string;
  logger?: boolean;
}

/** A phone without network says nothing, so whoever does not answer until the next ping is gone. */
const HEARTBEAT_MS = 10_000;
const CLEANUP_MS = 60 * 60 * 1000;
const MAX_MESSAGE_BYTES = 16 * 1024;

const createBody = z.object({ name: nameSchema, options: optionsSchema });
const joinBody = z.object({ name: nameSchema, token: tokenSchema });
const roomParams = z.object({ code: z.string().toUpperCase().regex(ROOM_CODE) });

export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ? { level: 'warn' } : false,
    // Behind Caddy. The rate limit needs the visitor's address, not the proxy's.
    trustProxy: true,
    bodyLimit: MAX_MESSAGE_BYTES,
  });
  const rooms = new Rooms(new RoomStore(options.dataDirectory), options);
  const cleanup = setInterval(() => rooms.removeIdle(), CLEANUP_MS);
  app.addHook('onClose', () => {
    clearInterval(cleanup);
    rooms.close();
  });

  await app.register(rateLimit, { global: false });
  await app.register(websocket, { options: { maxPayload: MAX_MESSAGE_BYTES } });

  app.addHook('onSend', async (_request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('X-Robots-Tag', 'noindex');
    reply.header(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
    );
  });

  // The build fills in the version, so a deploy can tell whether it arrived.
  app.get('/api/health', () => ({ version: process.env.SHITHEAD_VERSION ?? 'dev' }));

  app.post(
    '/api/rooms',
    { config: { rateLimit: { max: 30, timeWindow: '10 minutes' } } },
    async (request, reply) => {
      const body = createBody.safeParse(request.body);
      if (!body.success) return reply.code(400).send();
      const created = rooms.create(body.data.options);
      if (!created) return reply.code(503).send();
      const token = randomUUID();
      created.room.join(body.data.name, token);
      return reply.code(201).send({ code: created.code, token });
    },
  );

  // Limited, because guessing codes would let strangers into a table.
  const guessLimit = { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } };

  app.get('/api/rooms/:code', guessLimit, async (request, reply) => {
    const params = roomParams.safeParse(request.params);
    const room = params.success ? rooms.get(params.data.code) : undefined;
    return room ? room.invitation : reply.code(404).send();
  });

  app.post('/api/rooms/:code/players', guessLimit, async (request, reply) => {
    const params = roomParams.safeParse(request.params);
    const body = joinBody.safeParse(request.body);
    const room = params.success ? rooms.get(params.data.code) : undefined;
    if (!room) return reply.code(404).send();
    if (!body.success) return reply.code(400).send();
    try {
      room.join(body.data.name, body.data.token);
    } catch (error) {
      if (error instanceof RoomError) return reply.code(409).send();
      throw error;
    }
    return reply.code(204).send();
  });

  app.get('/api/rooms/:code/live', { websocket: true }, (socket, request) => {
    const params = roomParams.safeParse(request.params);
    const room = params.success ? rooms.get(params.data.code) : undefined;
    const send = (message: ServerMessage) => socket.send(JSON.stringify(message));
    let player: { token: string; disconnect: () => void } | null = null;

    let isAlive = true;
    socket.on('pong', () => (isAlive = true));
    const heartbeat = setInterval(() => {
      if (!isAlive) return socket.terminate();
      isAlive = false;
      socket.ping();
    }, HEARTBEAT_MS);

    socket.on('close', () => {
      clearInterval(heartbeat);
      player?.disconnect();
    });

    socket.on('message', (data: Buffer) => {
      const message = parseMessage(data);
      if (!message) return socket.close(1008);
      if (message.type === 'ping') return send({ type: 'pong' });
      try {
        if (message.type === 'hello') {
          const disconnect = player ? null : room?.connect(message.token, send);
          if (!disconnect) return socket.close(CLOSE_UNKNOWN);
          player = { token: message.token, disconnect };
          return;
        }
        if (!room || !player) return socket.close(CLOSE_UNKNOWN);
        if (message.type === 'react') return room.react(player.token, send, message.reaction);
        room.handle(player.token, message.number, message.wish);
        if (!room.knows(player.token)) socket.close(CLOSE_UNKNOWN);
      } catch (error) {
        if (error instanceof RuleError || error instanceof RoomError) {
          return send({ type: 'refused', reason: error.fault });
        }
        // A mistake at one table must not take the others down with it.
        console.error(`Table ${params.data?.code} failed:`, error);
        socket.close(1011);
      }
    });
  });

  if (existsSync(options.webDirectory)) {
    await app.register(fastifyStatic, {
      root: options.webDirectory,
      setHeaders: (reply, path) => {
        const isHashed = path.includes('/assets/');
        reply.header(
          'Cache-Control',
          isHashed ? 'public, max-age=31536000, immutable' : 'no-cache',
        );
      },
    });
    // What is not a file may be a table: its address is its code, which the page reads itself.
    app.setNotFoundHandler((request, reply) => {
      const path = request.url.split('?', 1)[0] ?? '';
      if (path.startsWith('/api/')) return reply.code(404).send();
      const isTable = ROOM_CODE.test(path.slice(1).toUpperCase());
      return isTable ? reply.sendFile('index.html') : reply.redirect('/');
    });
  }

  return app;
}

function parseMessage(data: Buffer) {
  try {
    return clientMessageSchema.parse(JSON.parse(data.toString()));
  } catch {
    return null;
  }
}
