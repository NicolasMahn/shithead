import { Share2 } from 'lucide-react';
import { useState } from 'react';
import type { RoomView, Wish } from '../../shared/protocol';
import { StatusLine } from '../ui/BadConnection';
import { BotLevelPicker } from '../ui/BotLevelPicker';
import { Button } from '../ui/Button';
import styles from './lobby.module.css';
import { rulesSummary } from './optionTexts';

interface Props {
  room: RoomView;
  isWaiting: boolean;
  isStruggling: boolean;
  send: (wish: Wish) => void;
}

export function Lobby({ room, isWaiting, isStruggling, send }: Props) {
  const [hasCopied, setCopied] = useState(false);
  const empty = room.seats.filter((seat) => !seat).length;

  const invite = async () => {
    const url = window.location.href;
    // Not every browser can share, whatever the types say.
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    if (navigator.share) {
      // Closing the share dialog is not an error worth showing.
      await navigator.share({ title: 'Shithead', url }).catch(() => undefined);
    } else {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    }
  };

  return (
    <main className={styles.page}>
      <p className={styles.code} aria-label={`Tischcode ${room.code}`}>
        {room.code}
      </p>
      <Button onClick={() => void invite()}>
        <Share2 size={18} />
        {hasCopied ? 'Link kopiert' : 'Link verschicken'}
      </Button>

      <ol className={styles.seats}>
        {room.seats.map((occupant, seat) => (
          <li key={seat}>
            {occupant ? (
              <span className={styles.taken} data-me={seat === room.seat}>
                {occupant.name}
                {seat === room.seat && ' (du)'}
              </span>
            ) : (
              <button
                type="button"
                className={styles.free}
                disabled={isWaiting}
                onClick={() => send({ type: 'sit', seat })}
              >
                Hier sitzen
              </button>
            )}
          </li>
        ))}
      </ol>
      {empty > 0 && (
        <BotLevelPicker
          level={room.botLevel}
          isDisabled={isWaiting}
          onChange={(level) => send({ type: 'botLevel', level })}
        />
      )}
      <StatusLine className={styles.note} isStruggling={isStruggling}>
        <p>{rulesSummary(room.options)}</p>
      </StatusLine>

      <Button tone="primary" disabled={isWaiting} onClick={() => send({ type: 'start' })}>
        {empty === 0 ? 'Karten geben' : `Mit ${empty} ${empty === 1 ? 'Bot' : 'Bots'} starten`}
      </Button>
      <button
        type="button"
        className={styles.back}
        disabled={isWaiting}
        onClick={() => send({ type: 'leave' })}
      >
        Tisch verlassen
      </button>
    </main>
  );
}
