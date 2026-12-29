import { z } from 'zod';
import { BOT_LEVELS } from '../game/levels';
import { CARDS_EACH, PLAYER_COUNTS, type TableOptions } from '../game/options';
import { FOUR } from '../game/rules';
import type { Action } from '../game/types';
import { REACTIONS, type ClientMessage, type Wish } from '../shared/protocol';

export const nameSchema = z.string().trim().min(1).max(16);

export const optionsSchema = z.object({
  players: z.literal(PLAYER_COUNTS),
  invisibleThree: z.boolean(),
  lowerSeven: z.boolean(),
  skippingEight: z.boolean(),
  turningJack: z.boolean(),
  throwingIn: z.boolean(),
  openToWatchers: z.boolean(),
}) satisfies z.ZodType<TableOptions>;

/** Made by the browser, so that asking for a seat again after no answer does not take a second one. */
export const tokenSchema = z.uuid();

const seat = z.number().int().min(0).max(5);
const card = z.number().int().nonnegative();
/** Six players use two decks. */
const MOST_OF_A_RANK = 2 * FOUR;

const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('swap'), hand: card, open: card }),
  z.object({ type: z.literal('ready') }),
  z.object({ type: z.literal('play'), cards: z.array(card).max(MOST_OF_A_RANK) }),
  z.object({
    type: z.literal('reveal'),
    index: z
      .number()
      .int()
      .min(0)
      .max(CARDS_EACH - 1),
  }),
  z.object({ type: z.literal('take') }),
]) satisfies z.ZodType<Action>;

const wishSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('sit'), seat }),
  z.object({ type: z.literal('start') }),
  z.object({
    type: z.literal('play'),
    round: z.number().int(),
    move: z.number().int(),
    action: actionSchema,
  }),
  z.object({ type: z.literal('nextRound'), round: z.number().int() }),
  z.object({ type: z.literal('botLevel'), level: z.enum(BOT_LEVELS) }),
  z.object({ type: z.literal('standIn'), seat }),
  z.object({ type: z.literal('leave') }),
]) satisfies z.ZodType<Wish>;

export const clientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('hello'), token: z.string().max(64) }),
  z.object({ type: z.literal('wish'), number: z.number().int().positive(), wish: wishSchema }),
  z.object({ type: z.literal('react'), reaction: z.enum(REACTIONS) }),
  z.object({ type: z.literal('ping') }),
]) satisfies z.ZodType<ClientMessage>;
