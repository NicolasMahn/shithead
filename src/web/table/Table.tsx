import { BookOpen, LogOut, Menu, MoveLeft, MoveRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Card } from '../../game/cards';
import { faultOf, isBomb, openCardsOf, playableCards, sourceOf } from '../../game/rules';
import type { Action, PlayerView } from '../../game/types';
import type { Reaction, RoomView, ServerMessage, Wish } from '../../shared/protocol';
import type { Reactions } from '../connection';
import { BadConnection, StatusLine } from '../ui/BadConnection';
import { BotLevelPicker } from '../ui/BotLevelPicker';
import { Button } from '../ui/Button';
import { Sheet } from '../ui/Sheet';
import { Center } from './Center';
import { FAULT_TEXTS } from './faults';
import { Hand } from './Hand';
import { hintFor } from './hint';
import { isShithead, nameOf, sortedHand } from './presentation';
import { ReactionPicker } from './Reactions';
import { RoundOver } from './RoundOver';
import { Rules } from './Rules';
import { Seats } from './Seats';
import styles from './Table.module.css';
import { OwnTableCards } from './TableCards';
import { Tally } from './Tally';

interface Props {
  room: RoomView;
  game: PlayerView;
  refusal: Extract<ServerMessage, { type: 'refused' }>['reason'] | null;
  /** What the player asked for and the table does not show yet. */
  wish: Wish | null;
  send: (wish: Wish) => void;
  isStruggling: boolean;
  reactions: Reactions;
  /** Null without a connection. */
  onReact: ((reaction: Reaction) => void) | null;
}

const NOTHING: ReadonlySet<number> = new Set();

/** The cards that a move names. */
function cardsIn(action: Action): ReadonlySet<number> {
  if (action.type === 'play') return new Set(action.cards);
  return action.type === 'swap' ? new Set([action.hand, action.open]) : NOTHING;
}

// eslint-disable-next-line complexity
export function Table({
  room,
  game,
  refusal,
  wish,
  isStruggling,
  reactions,
  send,
  onReact,
}: Props) {
  const [chosen, setChosen] = useState(NOTHING);
  const [sheet, setSheet] = useState<'menu' | 'rules' | 'leave' | null>(null);
  /** The move in which the player asked to take the pile although they could play. */
  const [askedAt, setAskedAt] = useState<number | null>(null);

  const isWaiting = wish !== null;
  /** Cards stay raised until they are where the player wants them. */
  const raised = wish?.type === 'play' ? cardsIn(wish.action) : chosen;

  const { status, seat, hand, options, pile, move } = game;
  const open = openCardsOf(game);
  const isSwapping = status.phase === 'swap' && !status.ready.includes(seat);
  const isTurn = status.phase === 'play' && status.turn === seat;
  const isDue = isSwapping || isTurn;
  const source = sourceOf(game);
  const own = game.tables[seat];

  useEffect(() => {
    document.title = isDue ? 'Du bist dran! · Shithead' : 'Shithead';
    // Browsers refuse to vibrate, loudly, before the first tap. Safari cannot vibrate at all.
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    if (isDue && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(60);
    return () => {
      document.title = 'Shithead';
    };
  }, [isDue]);

  const act = (action: Action) => {
    send({ type: 'play', round: game.round, move, action });
    setChosen(NOTHING);
    setAskedAt(null);
  };

  const selected = [...hand, ...open].filter(({ id }) => raised.has(id));
  const chooseToPlay = (card: Card) => {
    const after = new Set(chosen);
    if (after.delete(card.id)) {
      setChosen(after);
      return;
    }
    // Only equal cards go together, so another rank is a new choice.
    const isSameRank = selected.every(({ rank }) => rank === card.rank);
    setChosen(isSameRank ? after.add(card.id) : new Set([card.id]));
  };
  /** The second card, from the other side, completes the exchange. */
  const chooseToSwap = (card: Card) => {
    const [other] = selected;
    const isHeld = hand.includes(card);
    if (!other || hand.includes(other) === isHeld) {
      setChosen(other === card ? NOTHING : new Set([card.id]));
    } else {
      const [held, open] = isHeld ? [card, other] : [other, card];
      act({ type: 'swap', hand: held.id, open: open.id });
    }
  };
  const choose = (card: Card) => {
    if (isWaiting) return;
    if (isSwapping) chooseToSwap(card);
    else chooseToPlay(card);
  };

  const play: Action = { type: 'play', cards: selected.map(({ id }) => id) };
  const fault = selected.length > 0 && !isSwapping ? faultOf(game, play) : null;
  const canPlay = selected.length > 0 && fault === null && !isSwapping && !isWaiting;

  const playable = playableCards(game);
  const canThrowIn = !isTurn && playable.length > 0;
  const selectableOpen =
    isSwapping || source === 'open' ? open : open.filter((card) => playable.includes(card));
  const canChooseOpen = selectableOpen.length > 0;
  const fitting = isTurn || canThrowIn ? new Set(playable.map(({ id }) => id)) : null;

  const canTake = isTurn && pile.length > 0 && !isWaiting;
  const isStuck = canTake && source !== 'blind' && playable.length === 0;
  const isAsking = canTake && askedAt === move;
  const take = () => (isStuck || isAsking ? act({ type: 'take' }) : setAskedAt(move));

  const absent = room.seats.findIndex((other) => other && !other.connected && !other.standIn);

  return (
    <main className={styles.table} data-turn={isDue}>
      <header className={styles.top}>
        <Seats view={game} seats={room.seats} reactions={reactions} />
        <div className={styles.corner}>
          <button type="button" onClick={() => setSheet('menu')} aria-label="Menü">
            <Menu size={24} />
          </button>
          {options.turningJack &&
            (game.direction === 1 ? (
              <MoveRight size={24} aria-label="Es geht nach rechts weiter" />
            ) : (
              <MoveLeft size={24} aria-label="Es geht nach links weiter" />
            ))}
        </div>
      </header>

      <Center view={game} seats={room.seats} onPile={canPlay ? () => act(play) : null} />

      <section className={styles.dock} aria-label="Deine Karten">
        {own && (
          <div className={styles.own} data-place={`seat-${seat}`}>
            <OwnTableCards
              table={own}
              selected={raised}
              fitting={canChooseOpen ? fitting : null}
              selectable={selectableOpen}
              onOpen={choose}
              onBlind={
                isTurn && source === 'blind' && !isWaiting
                  ? (index) => act({ type: 'reveal', index })
                  : null
              }
            />
          </div>
        )}
        <div className={styles.react}>
          <ReactionPicker
            isShithead={isShithead(game, seat)}
            shown={reactions.get(seat)}
            onPick={onReact}
          />
        </div>
        {absent >= 0 && (
          <div className={styles.absent}>
            <span>{nameOf(room.seats, absent)} ist nicht verbunden.</span>
            <button
              type="button"
              disabled={isWaiting}
              onClick={() => send({ type: 'standIn', seat: absent })}
            >
              Bot spielen lassen
            </button>
          </div>
        )}
        <StatusLine
          className={styles.hint}
          isStruggling={isStruggling}
          isMoveKept={wish?.type === 'play'}
        >
          <p role="status">
            {refusal
              ? FAULT_TEXTS[refusal]
              : isAsking
                ? 'Du könntest noch etwas legen. Wirklich nehmen?'
                : hintFor(game, room.seats, fault)}
          </p>
        </StatusLine>
        {hand.length > 0 && (
          <div className={styles.hand}>
            <Hand
              hand={sortedHand(hand, options)}
              selected={raised}
              fitting={fitting}
              onToggle={choose}
            />
          </div>
        )}
        <div className={styles.actions}>
          {status.phase === 'swap' ? (
            <Button
              tone="primary"
              disabled={!isSwapping || isWaiting}
              onClick={() => act({ type: 'ready' })}
            >
              Fertig getauscht
            </Button>
          ) : (
            <>
              <Button
                tone={canPlay ? 'primary' : 'plain'}
                disabled={!canPlay}
                onClick={() => act(play)}
              >
                {isBomb(selected) ? 'Bombe werfen' : canThrowIn ? 'Reinwerfen' : 'Legen'}
              </Button>
              <Button tone={isStuck ? 'primary' : 'plain'} disabled={!canTake} onClick={take}>
                {isAsking ? 'Ja, nehmen' : 'Stapel nehmen'}
              </Button>
            </>
          )}
        </div>
      </section>

      {sheet === 'menu' && (
        <Sheet label="Menü" onClose={() => setSheet(null)}>
          <div className={styles.sheet}>
            {isStruggling && <BadConnection />}
            <Tally view={game} seats={room.seats} reactions={reactions} />
            {room.seats.some((other) => other?.kind === 'bot') && (
              <BotLevelPicker
                level={room.botLevel}
                isDisabled={isWaiting}
                onChange={(level) => send({ type: 'botLevel', level })}
              />
            )}
            <Button onClick={() => setSheet('rules')}>
              <BookOpen size={18} />
              Regeln
            </Button>
            <Button onClick={() => setSheet('leave')}>
              <LogOut size={18} />
              Tisch verlassen
            </Button>
          </div>
        </Sheet>
      )}
      {sheet === 'rules' && (
        <Sheet label="Regeln" onClose={() => setSheet(null)}>
          <Rules options={options} />
        </Sheet>
      )}
      {sheet === 'leave' && (
        <Sheet label="Tisch verlassen" onClose={() => setSheet(null)}>
          <div className={styles.sheet}>
            {isStruggling && <BadConnection />}
            <p>Ein Bot spielt für dich weiter, bis du zurückkommst.</p>
            <Button tone="primary" disabled={isWaiting} onClick={() => send({ type: 'leave' })}>
              Tisch verlassen
            </Button>
          </div>
        </Sheet>
      )}
      {status.phase === 'over' && (
        <RoundOver
          room={room}
          game={game}
          shithead={status.shithead}
          send={send}
          isWaiting={isWaiting}
          isStruggling={isStruggling}
          reactions={reactions}
          onReact={onReact}
        />
      )}
    </main>
  );
}
