import { useEffect, useState } from 'react';
import type { RoomInvitation } from '../../shared/protocol';
import { invitationTo, joinTable } from '../api';
import { rememberedName } from '../memory';
import { Button } from '../ui/Button';
import { CardFan } from './CardFan';
import styles from './lobby.module.css';
import { rulesSummary } from './optionTexts';

interface Props {
  code: string;
  onSeated: (token: string, name: string) => void;
  onHome: () => void;
}

export function Join({ code, onSeated, onHome }: Props) {
  const [name, setName] = useState(rememberedName);
  const [invitation, setInvitation] = useState<RoomInvitation | 'loading' | 'missing'>('loading');
  const [isBusy, setBusy] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    void invitationTo(code).then((found) => {
      if (isCurrent) setInvitation(found ?? 'missing');
    });
    return () => {
      isCurrent = false;
    };
  }, [code]);

  if (invitation === 'loading') return null;

  const join = async () => {
    setBusy(true);
    const seat = await joinTable(code, name.trim());
    if (seat) return onSeated(seat.token, name.trim());
    setBusy(false);
    setInvitation((await invitationTo(code)) ?? 'missing');
  };

  if (invitation === 'missing' || !invitation.canJoin) {
    return (
      <main className={styles.page}>
        <CardFan />
        <p className={styles.lead}>
          {invitation === 'missing' ? `Tisch ${code} gibt es nicht mehr.` : 'Der Tisch ist voll.'}
        </p>
        <Button tone="primary" onClick={onHome}>
          Eigenen Tisch eröffnen
        </Button>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <CardFan />
      <p className={styles.lead}>
        {invitation.names.length > 0
          ? `${new Intl.ListFormat('de').format(invitation.names)} ${invitation.names.length > 1 ? 'warten' : 'wartet'} auf dich.`
          : 'An diesem Tisch ist noch Platz.'}
      </p>
      <p className={styles.note}>{rulesSummary(invitation.options)}</p>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          void join();
        }}
      >
        <input
          className={styles.input}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Dein Name"
          aria-label="Dein Name"
          maxLength={16}
          autoComplete="given-name"
        />
        <Button tone="primary" type="submit" disabled={isBusy || name.trim() === ''}>
          Mitspielen
        </Button>
      </form>
    </main>
  );
}
