import type { Fault } from '../../game/rules';
import type { RoomFault } from '../../shared/protocol';

/** What to tell a player whose move is not allowed. */
export const FAULT_TEXTS: Record<Fault | RoomFault, string> = {
  roundIsOver: 'Die Runde ist vorbei.',
  stillSwapping: 'Es sind noch nicht alle mit dem Tauschen fertig.',
  swappingIsOver: 'Tauschen geht jetzt nicht mehr.',
  waitAMoment: 'Einen Moment noch.',
  notYourTurn: 'Du bist noch nicht dran.',
  cardIsGone: 'Diese Karte hast du nicht mehr.',
  nothingChosen: 'Wähle zuerst eine Karte.',
  cardsDiffer: 'Du kannst nur gleiche Karten zusammen legen.',
  handFirst: 'Spiel zuerst deine Handkarten.',
  openCardsFirst: 'Zuerst kommen deine offenen Karten.',
  tooLow: 'Das ist zu niedrig.',
  tooHigh: 'Auf eine 7 passt nur eine 7 oder niedriger.',
  fourNeeded: 'Reinwerfen geht nur, wenn dann vier gleiche liegen.',
  bombNeeded: 'Das geht nur als Bombe aus vier gleichen.',
  nothingToTake: 'Da liegt nichts, was du nehmen könntest.',
  tooLate: 'Da war jemand schneller. Schau noch einmal hin.',
  roomFull: 'Der Tisch ist voll.',
  seatTaken: 'Der Platz ist schon besetzt.',
  gameRunning: 'Das Spiel läuft schon.',
  gameNotRunning: 'Das Spiel hat noch nicht begonnen.',
  playerIsHere: 'Dieser Spieler ist noch da.',
};
