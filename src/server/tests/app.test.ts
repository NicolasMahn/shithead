import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, mock, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import WebSocket from 'ws';
import { chooseAction } from '../../game/bot';
import { RuleError } from '../../game/engine';
import { DEFAULT_OPTIONS, type TableOptions } from '../../game/options';
import { codesOf, id, playing, table } from '../../game/tests/testing';
import type { Action } from '../../game/types';
import {
  CLOSE_UNKNOWN,
  REACTION_MS,
  type Reaction,
  type RoomView,
  type ServerMessage,
  type Wish,
} from '../../shared/protocol';
import { buildApp } from '../app';
import { newRoomState, Room } from '../room';

let directory: string;
let app: FastifyInstance;
let address: string;

async function start(botDelayMs = 0) {
  const webDirectory = join(directory, 'web');
  mkdirSync(webDirectory, { recursive: true });
  writeFileSync(join(webDirectory, 'index.html'), 'the page');
  writeFileSync(join(webDirectory, 'icon.svg'), 'the icon');
  app = await buildApp({
    dataDirectory: join(directory, 'rooms'),
    webDirectory,
    botDelayMs,
    absentAfterMs: 0,
  });
  address = await app.listen({ host: '127.0.0.1', port: 0 });
}

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'shithead-'));
  await start();
});
afterEach(async () => {
  await app.close();
  rmSync(directory, { recursive: true });
});

// The caller names the shape it expects.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
async function post<T>(path: string, body: unknown): Promise<{ status: number; body: T }> {
  const response = await fetch(address + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : null) as T };
}

/** A player as the browser would be: it only knows what the server sent. */
class Client {
  readonly socket: WebSocket;
  number = 0;
  room: RoomView | null = null;
  refusals: string[] = [];
  reactions: { seat: number; reaction: Reaction }[] = [];
  onRoom: (room: RoomView) => void = () => {};
  #waiting: { until: () => boolean; resolve: () => void }[] = [];

  constructor(code: string, token: string) {
    this.socket = new WebSocket(`${address.replace('http', 'ws')}/api/rooms/${code}/live`);
    this.socket.on('open', () => this.socket.send(JSON.stringify({ type: 'hello', token })));
    this.socket.on('message', (data: Buffer) => {
      const message = JSON.parse(data.toString()) as ServerMessage;
      if (message.type === 'room') this.room = message.room;
      if (message.type === 'refused') this.refusals.push(message.reason);
      if (message.type === 'reaction') {
        this.reactions.push({ seat: message.seat, reaction: message.reaction });
      }
      if (this.room && message.type === 'room') this.onRoom(this.room);
      this.#waiting = this.#waiting.filter(({ until, resolve }) => {
        if (!until()) return true;
        resolve();
        return false;
      });
    });
  }

  /** The table waits for this player and nobody else, so nothing changes until they move. */
  get isAwaited(): boolean {
    const { game, seat } = this.room ?? {};
    const status = game?.status;
    if (status?.phase !== 'swap' || seat === undefined || status.ready.includes(seat)) return false;
    return status.ready.length === (game?.tables.length ?? 0) - 1;
  }

  send(wish: Wish) {
    this.number += 1;
    this.socket.send(JSON.stringify({ type: 'wish', number: this.number, wish }));
  }

  react(reaction: string, claims: object = {}) {
    this.socket.send(JSON.stringify({ type: 'react', reaction, ...claims }));
  }

  play(action: Action) {
    const { round = 0, move = 0 } = this.room?.game ?? {};
    this.send({ type: 'play', round, move, action });
  }

  when(until: (client: Client) => boolean): Promise<void> {
    if (until(this)) return Promise.resolve();
    return new Promise((resolve) => this.#waiting.push({ until: () => until(this), resolve }));
  }

  /** Lets the bot logic decide, so a test can play whole rounds over the network. */
  playAlone() {
    this.onRoom = ({ game }) => {
      const action = game && chooseAction(game, 'normal', Math.random);
      if (action) this.play(action);
    };
    if (this.room) this.onRoom(this.room);
  }

  close(): Promise<void> {
    return new Promise((resolve) => {
      this.socket.once('close', () => resolve());
      this.socket.close();
    });
  }
}

async function open(options: Partial<TableOptions>, ...names: string[]) {
  const [host = 'Anna', ...guests] = names;
  const { body } = await post<{ code: string; token: string }>('/api/rooms', {
    name: host,
    options: { ...DEFAULT_OPTIONS, ...options },
  });
  const tokens = [body.token];
  for (const name of guests) {
    const token = randomUUID();
    await post(`/api/rooms/${body.code}/players`, { name, token });
    tokens.push(token);
  }
  const clients = tokens.map((token) => new Client(body.code, token));
  await Promise.all(clients.map((client) => client.when(({ room }) => room !== null)));
  return { code: body.code, tokens, clients };
}

const [first, second] = [0, 1];
const isOver = ({ room }: Client) => room?.game?.status.phase === 'over';

test('two people and two bots play two rounds over the network', async () => {
  const { clients } = await open({ players: 4 }, 'Anna', 'Ben');
  clients[first]?.send({ type: 'start' });
  for (const client of clients) client.playAlone();
  await Promise.all(clients.map((client) => client.when(isOver)));
  for (const client of clients) client.send({ type: 'nextRound', round: 1 });
  await Promise.all(clients.map((client) => client.when(({ room }) => room?.game?.round === 2)));
  await Promise.all(clients.map((client) => client.when(isOver)));
  assert.equal(clients[first]?.room?.game?.results.length, 2);
});

test('a player never receives the cards of another player', async () => {
  const { clients } = await open({ players: 3 }, 'Anna', 'Ben', 'Cleo');
  clients[first]?.send({ type: 'start' });
  await Promise.all(clients.map((client) => client.when(({ room }) => room?.game != null)));
  const [anna, ben] = clients.map((client) => client.room?.game);
  assert.ok(anna && ben);
  const visible = JSON.stringify({ ...anna, hand: [] });
  for (const card of ben.hand) {
    assert.ok(!visible.includes(`"id":${card.id},`), `card ${card.id} leaked`);
  }
});

test('a running game survives a restart of the server', async () => {
  const { code, tokens, clients } = await open({ players: 4 }, 'Anna');
  const [anna] = clients;
  anna?.send({ type: 'start' });
  await anna?.when((client) => client.isAwaited);
  const before = anna?.room?.game;
  await app.close();
  await start();
  const back = new Client(code, tokens[first] ?? '');
  await back.when(({ room }) => room?.game != null);
  assert.deepEqual(back.room?.game, before);
});

test('a bot stands in for someone who is gone and steps back when they return', async () => {
  const { code, tokens, clients } = await open({ players: 3 }, 'Anna', 'Ben');
  const [anna, ben] = clients;
  assert.ok(anna && ben);
  anna.send({ type: 'start' });
  await anna.when(({ room }) => room?.game != null);

  anna.send({ type: 'standIn', seat: second });
  await waitFor(() => anna.refusals.includes('playerIsHere'));
  await ben.close();
  await anna.when(({ room }) => room?.seats[second]?.connected === false);
  anna.send({ type: 'standIn', seat: second });
  await anna.when(({ room }) => room?.seats[second]?.standIn === true);

  new Client(code, tokens[second] ?? '');
  await anna.when(({ room }) => room?.seats[second]?.connected === true);
  assert.equal(anna.room?.seats[second]?.standIn, false);
});

test('whoever leaves a running game is replaced by a bot, and a newcomer can take over', async () => {
  const { code, clients } = await open({ players: 3 }, 'Anna', 'Ben', 'Cleo');
  const [anna, ben] = clients;
  assert.ok(anna && ben);
  const dora = { name: 'Dora', token: randomUUID() };
  assert.equal((await post(`/api/rooms/${code}/players`, dora)).status, 409);
  anna.send({ type: 'start' });
  ben.send({ type: 'leave' });
  await anna.when(({ room }) => room?.seats[second]?.kind === 'bot');
  assert.equal((await post(`/api/rooms/${code}/players`, dora)).status, 204);
  await anna.when(({ room }) => room?.seats[second]?.name === 'Dora');
});

test('whoever asks for a seat again, because no answer came, still gets only one', async () => {
  const { code, clients } = await open({ players: 3 }, 'Anna');
  const ben = { name: 'Ben', token: randomUUID() };
  for (let attempt = 0; attempt < 3; attempt++) {
    assert.equal((await post(`/api/rooms/${code}/players`, ben)).status, 204);
  }
  await clients[first]?.when(({ room }) => room?.seats[second]?.name === 'Ben');
  assert.equal(clients[first]?.room?.seats[2], null);
});

test('a wish counts once, however often and late a bad connection delivers it', () => {
  const game = table({
    players: ['4c 9h|5s', '5c|Kd'],
    status: { phase: 'swap', ready: [] },
  });
  const seats = ['anna', 'ben'].map((token) => {
    return { kind: 'human' as const, name: token, token, standIn: false };
  });
  const room = new Room(
    { ...newRoomState('BBBBB', game.options), seats, game },
    { botDelayMs: 0, absentAfterMs: 0, onChange: () => {} },
  );
  const seen: RoomView[] = [];
  room.connect('anna', (message) => {
    if (message.type === 'room') seen.push(message.room);
  });
  const swap = (hand: string, open: string): Wish => {
    return {
      type: 'play',
      round: 1,
      move: 0,
      action: { type: 'swap', hand: id(hand), open: id(open) },
    };
  };
  const handNow = () => codesOf(seen.at(-1)?.game?.hand ?? []);

  room.handle('anna', 1, swap('9h', '5s'));
  assert.equal(handNow(), '4c 5s');
  room.handle('anna', 1, swap('9h', '5s'));
  room.handle('anna', 2, swap('5s', '9h'));
  assert.equal(handNow(), '4c 9h');
  room.handle('anna', 1, swap('9h', '5s'));
  assert.equal(handNow(), '4c 9h');
  assert.equal(seen.at(-1)?.heard, 2);

  // A refusal is an answer, too.
  assert.throws(() => room.handle('anna', 3, swap('Kd', '5s')), RuleError);
  room.handle('anna', 3, swap('9h', '5s'));
  assert.equal(handNow(), '4c 9h');
  assert.equal(seen.at(-1)?.heard, 3);
  room.close();
});

test('what was meant for an earlier round does not count for a later one', () => {
  const over = table({ players: ['', 'Kc'], status: { phase: 'over', shithead: 1 } });
  const game = { ...over, round: { ...over.round, number: 2 } };
  const seats = ['anna', 'ben'].map((token) => {
    return { kind: 'human' as const, name: token, token, standIn: false };
  });
  const state = { ...newRoomState('BBBBB', game.options), seats, game };
  const room = new Room(state, {
    botDelayMs: 0,
    absentAfterMs: 0,
    onChange: () => {},
  });
  room.handle('anna', 1, { type: 'nextRound', round: 1 });
  assert.deepEqual(state.ready, []);
  assert.throws(
    () => room.handle('anna', 2, { type: 'play', round: 1, move: 0, action: { type: 'take' } }),
    { fault: 'tooLate' },
  );
  room.handle('anna', 3, { type: 'nextRound', round: 2 });
  assert.equal(state.game.round.number, 3);
  room.close();
});

test('nobody counts as gone while they only connect', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const game = table({ players: ['', 'Kc'], status: { phase: 'over', shithead: 1 } });
    const seats = ['anna', 'ben'].map((token) => {
      return { kind: 'human' as const, name: token, token, standIn: false };
    });
    const room = new Room(
      { ...newRoomState('BBBBB', game.options), seats, game },
      { botDelayMs: 0, absentAfterMs: 5000, onChange: () => {} },
    );
    let seen: RoomView | null = null;
    const latest = () => seen;
    room.connect('anna', (message) => {
      if (message.type === 'room') seen = message.room;
    });
    const benDisconnects = room.connect('ben', () => {});
    room.handle('anna', 1, { type: 'nextRound', round: 1 });

    benDisconnects?.();
    mock.timers.tick(4000);
    const benDisconnectsAgain = room.connect('ben', () => {});
    mock.timers.tick(4000);
    benDisconnectsAgain?.();
    mock.timers.tick(4000);
    assert.equal(latest()?.seats[second]?.connected, true);
    assert.equal(latest()?.game?.round, 1);

    mock.timers.tick(1000);
    assert.equal(latest()?.seats[second]?.connected, false);
    assert.equal(latest()?.game?.round, 2);

    // Neither does somebody who has just taken a seat.
    room.handle('ben', 1, { type: 'leave' });
    room.join('Cleo', 'cleo');
    assert.equal(latest()?.seats[second]?.connected, true);
    mock.timers.tick(5000);
    assert.equal(latest()?.seats[second]?.connected, false);
    room.close();
  } finally {
    mock.timers.reset();
  }
});

test('moves against the rules, or on a pile that has changed, are answered with the reason', async () => {
  const { clients } = await open({ players: 2 }, 'Anna', 'Ben');
  const [anna] = clients;
  assert.ok(anna);
  anna.send({ type: 'start' });
  await anna.when(({ room }) => room?.game != null);
  anna.play({ type: 'take' });
  await waitFor(() => anna.refusals.length > 0);
  anna.send({ type: 'play', round: 1, move: 7, action: { type: 'ready' } });
  await waitFor(() => anna.refusals.length > 1);
  assert.deepEqual(anna.refusals, ['stillSwapping', 'tooLate']);
});

test('everybody at the table sees a reaction and who it is from, and nobody at another table', async () => {
  const { code, tokens, clients } = await open({ players: 2 }, 'Anna', 'Ben');
  const other = await open({ players: 2 }, 'Cleo', 'Dora');
  const [anna, ben] = clients;
  const [cleo, dora] = other.clients;
  assert.ok(anna && ben && cleo && dora);
  for (const host of [anna, cleo]) host.send({ type: 'start' });
  await Promise.all(
    [...clients, ...other.clients].map((client) => client.when(({ room }) => room?.game != null)),
  );
  const before = structuredClone(anna.room);

  // The server knows who sent it and where they sit, whatever the message claims.
  ben.react('haha', { seat: first, code: other.code });
  await Promise.all(clients.map((client) => client.when(({ reactions }) => reactions.length > 0)));
  anna.react('grrr');
  await Promise.all(clients.map((client) => client.when(({ reactions }) => reactions.length > 1)));
  for (const client of clients) {
    assert.deepEqual(client.reactions, [
      { seat: second, reaction: 'haha' },
      { seat: first, reaction: 'grrr' },
    ]);
  }

  // The first thing the other table hears of is its own.
  dora.react('pig');
  await cleo.when(({ reactions }) => reactions.length > 0);
  assert.deepEqual(cleo.reactions, [{ seat: second, reaction: 'pig' }]);

  await ben.close();
  const back = new Client(code, tokens[second] ?? '');
  await back.when(({ room }) => room !== null);
  // Whatever the server had sent before this answer would be here by now.
  back.send({ type: 'standIn', seat: first });
  await back.when(({ refusals }) => refusals.length > 0);
  assert.deepEqual(back.reactions, []);
  assert.deepEqual(back.room?.game?.move, before?.game?.move);
  assert.deepEqual(anna.room?.game, before?.game);
});

test('only the reactions on offer are passed on', async () => {
  const { clients } = await open({ players: 2 }, 'Anna', 'Ben');
  const [anna] = clients;
  assert.ok(anna);
  const closed = new Promise<number>((resolve) => anna.socket.once('close', resolve));
  anna.react('Hallo');
  assert.equal(await closed, 1008);
});

test('reactions are limited for each player, not saved, and ignored from a connection left behind', () => {
  mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  try {
    const game = table({ players: ['4c 9h', '5c'], status: { phase: 'play', turn: 0 } });
    const seats = ['anna', 'ben'].map((token) => {
      return { kind: 'human' as const, name: token, token, standIn: false };
    });
    let saved = 0;
    const room = new Room(
      { ...newRoomState('BBBBB', game.options), seats, game },
      { botDelayMs: 0, absentAfterMs: 0, onChange: () => saved++ },
    );
    const seen: string[] = [];
    const anna = (message: ServerMessage) => {
      if (message.type === 'reaction') seen.push(`${message.seat} ${message.reaction}`);
    };
    const ben = () => {};
    room.connect('anna', anna);
    room.connect('ben', ben);
    const savedBefore = saved;

    room.react('ben', ben, 'haha');
    room.react('ben', ben, 'bomb');
    room.react('anna', anna, 'slam');
    assert.deepEqual(seen, ['1 haha', '0 slam']);
    mock.timers.tick(REACTION_MS - 1);
    room.react('ben', ben, 'bomb');
    assert.equal(seen.length, 2);
    mock.timers.tick(1);
    room.react('ben', ben, 'bomb');
    assert.equal(seen.at(-1), '1 bomb');

    mock.timers.tick(REACTION_MS);
    const benAgain = () => {};
    room.connect('ben', benAgain);
    const savedAfterConnecting = saved;
    room.react('ben', ben, 'pile');
    assert.equal(seen.length, 3);
    room.react('ben', benAgain, 'pig');
    assert.equal(seen.at(-1), '1 pig');

    assert.equal(savedAfterConnecting - savedBefore, 1);
    assert.equal(saved, savedAfterConnecting);
    room.close();
  } finally {
    mock.timers.reset();
  }
});

test('the table chooses how good its bots are', async () => {
  const { clients } = await open({ players: 3 }, 'Anna', 'Ben');
  const [anna, ben] = clients;
  anna?.send({ type: 'botLevel', level: 'hard' });
  await ben?.when(({ room }) => room?.botLevel === 'hard');
});

test('bots leave people the time to complete four of a kind', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const game = table({
      players: ['9c 9h 5c', '6c Jh Qh', '4s Kh'],
      pile: '9d 9s',
      status: { phase: 'play', turn: 1 },
    });
    const seats = [
      { kind: 'human' as const, name: 'Anna', token: 'anna', standIn: false },
      { kind: 'bot' as const, name: 'Erna' },
      { kind: 'bot' as const, name: 'Kurt' },
    ];
    const room = new Room(
      { ...newRoomState('BBBBB', game.options), seats, game },
      { botDelayMs: 1000, absentAfterMs: 0, onChange: () => {} },
    );
    let seen: RoomView | null = null;
    const latest = () => seen?.game;
    room.connect('anna', (message) => {
      if (message.type === 'room') seen = message.room;
    });
    mock.timers.tick(1500);
    assert.equal(latest()?.move, 0);
    room.handle('anna', 1, { type: 'play', round: 1, move: 0, action: playing('9c 9h') });
    assert.equal(latest()?.status.phase, 'burn');
    mock.timers.tick(1500);
    assert.deepEqual(latest()?.status, { phase: 'play', turn: 0 });
    room.close();
  } finally {
    mock.timers.reset();
  }
});

test('strangers and nonsense are turned away', async () => {
  const { code } = await open({}, 'Anna');
  const stranger = new Client(code, 'guess');
  const closed = await new Promise<number>((resolve) => stranger.socket.once('close', resolve));
  assert.equal(closed, CLOSE_UNKNOWN);
  assert.equal((await fetch(`${address}/api/rooms/BBBBB`)).status, 404);
  const create = (name: string, options: object) =>
    post('/api/rooms', { name, options: { ...DEFAULT_OPTIONS, ...options } });
  assert.equal((await create('', {})).status, 400);
  assert.equal((await create('Anna', { players: 7 })).status, 400);
  assert.equal((await create('Anna', { lowerSeven: 'maybe' })).status, 400);
});

test('the page answers at the root and at every table, and files stay files', async () => {
  const read = async (path: string) => (await fetch(address + path)).text();
  assert.equal(await read('/'), 'the page');
  assert.equal(await read('/BCDFG'), 'the page');
  assert.equal(await read('/bcdfg'), 'the page');
  assert.equal(await read('/icon.svg'), 'the icon');
  const elsewhere = await fetch(`${address}/admin`, { redirect: 'manual' });
  assert.equal(elsewhere.headers.get('location'), '/');
  assert.equal((await fetch(`${address}/api/nothing`)).status, 404);
});

test('whoever leaves comes back to their own cards, even if nobody else was there', async () => {
  const { code, tokens, clients } = await open({ players: 3 }, 'Anna');
  const [anna] = clients;
  assert.ok(anna);
  anna.send({ type: 'start' });
  await anna.when((client) => client.isAwaited);
  const before = anna.room?.game;
  const closed = new Promise<number>((resolve) => anna.socket.once('close', resolve));
  anna.send({ type: 'leave' });
  assert.equal(await closed, CLOSE_UNKNOWN);

  await app.close();
  await start();
  const token = tokens[first] ?? '';
  assert.equal((await post(`/api/rooms/${code}/players`, { name: 'Anna', token })).status, 204);
  const back = new Client(code, token);
  await back.when(({ room }) => room !== null);
  assert.equal(back.room?.seat, first);
  assert.deepEqual(back.room.game, before);
});

test('a seat somebody left is given away last, and their late wishes no longer count', () => {
  const game = table({ players: ['4c', '5c', '6c'], status: { phase: 'swap', ready: [] } });
  const state = {
    ...newRoomState('BBBBB', { ...game.options, players: 3 as const }),
    seats: [
      { kind: 'human' as const, name: 'Anna', token: 'anna', standIn: false },
      { kind: 'bot' as const, name: 'Erna' },
      { kind: 'bot' as const, name: 'Kurt' },
    ],
    game,
  };
  const room = new Room(state, { botDelayMs: 0, absentAfterMs: 0, onChange: () => {} });
  const names = () => state.seats.map(({ name }) => name);

  room.handle('anna', 1, { type: 'leave' });
  room.join('Ben', 'ben');
  assert.deepEqual(names(), ['Anna', 'Ben', 'Kurt']);
  room.join('Anna', 'anna');
  room.handle('anna', 1, { type: 'leave' });
  assert.equal(room.knows('anna'), true);

  // With no other seat left, a newcomer does get it.
  room.join('Cleo', 'cleo');
  room.handle('anna', 2, { type: 'leave' });
  room.join('Dora', 'dora');
  assert.deepEqual(names(), ['Dora', 'Ben', 'Cleo']);
  assert.throws(() => room.join('Anna', 'anna'), { fault: 'roomFull' });
  room.close();
});

async function waitFor(condition: () => boolean | Promise<boolean>): Promise<void> {
  while (!(await condition())) await new Promise((resolve) => setTimeout(resolve, 10));
}
