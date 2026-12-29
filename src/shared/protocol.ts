import type { BotLevel } from '../game/levels';
import type { Seat, TableOptions } from '../game/options';
import type { Fault } from '../game/rules';
import type { Action, PlayerView } from '../game/types';

export const ROOM_CODE = /^[BCDFGHJKLMNPQRSTVWXZ]{5}$/;

/** What a player can ask of the table. */
export type Wish =
  | { type: 'sit'; seat: Seat }
  | { type: 'start' }
  /** The round and move the player was looking at. Whoever is too late does not play on a new pile. */
  | { type: 'play'; round: number; move: number; action: Action }
  /** Go on after this round. */
  | { type: 'nextRound'; round: number }
  | { type: 'botLevel'; level: BotLevel }
  | { type: 'standIn'; seat: Seat }
  /** The player is unknown afterwards, so this ends the connection. */
  | { type: 'leave' };

/** What people say to each other over this game. The browser knows how each one looks. */
export const REACTIONS = [
  'grrr',
  'haha',
  'facepalm',
  'slam',
  'out',
  'pile',
  'bomb',
  'blind',
  'pig',
  'shithead',
] as const;
export type Reaction = (typeof REACTIONS)[number];

/** How long a reaction is shown. A player gets one at a time, so this is also how often they may. */
export const REACTION_MS = 2500;

/** A connection says `hello` first. Everything after that comes from the player it named. */
export type ClientMessage =
  | { type: 'hello'; token: string }
  /**
   * Later wishes of a player have higher numbers. A bad connection may deliver one twice, or only
   * after the next one, so the server deals with each number once and in order.
   */
  | { type: 'wish'; number: number; wish: Wish }
  /** Only worth something now, so it has no number and is never sent again. */
  | { type: 'react'; reaction: Reaction }
  /** Asks for a `pong`. Pages cannot see the pings that browsers answer on their own. */
  | { type: 'ping' };

export type RoomFault =
  'roomFull' | 'seatTaken' | 'gameRunning' | 'gameNotRunning' | 'playerIsHere';

export type ServerMessage =
  | { type: 'room'; room: RoomView }
  | { type: 'refused'; reason: Fault | RoomFault }
  /** Not part of the room, so whoever connects later never sees it. */
  | { type: 'reaction'; seat: Seat; reaction: Reaction }
  | { type: 'pong' };

export interface SeatView {
  name: string;
  kind: 'human' | 'bot';
  /** Bots are always here. */
  connected: boolean;
  /** A bot plays for this absent human until they are back. */
  standIn: boolean;
}

export interface RoomView {
  code: string;
  options: TableOptions;
  seat: Seat;
  seats: (SeatView | null)[];
  game: PlayerView | null;
  botLevel: BotLevel;
  /** Players who want to go on after a round. */
  ready: Seat[];
  /** The number of the player's last wish that the server has dealt with. */
  heard: number;
}

/** What somebody with the link sees before they join. */
export interface RoomInvitation {
  options: TableOptions;
  names: string[];
  canJoin: boolean;
}

/** The server closes a connection with this code when the table or the player is unknown. */
export const CLOSE_UNKNOWN = 4404;
