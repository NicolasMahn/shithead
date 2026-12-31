import { useEffect, useRef, useState } from 'react';
import type { RoomInvitation } from '../../shared/protocol';
import { invitationTo, joinTable } from '../api';
import { forgetSeat, rememberedName, rememberedToken, rememberSeat } from '../memory';
import { BadConnection, StatusLine } from '../ui/BadConnection';
import { Button } from '../ui/Button';
import { CardFan } from './CardFan';
import styles from './lobby.module.css';
import { rulesSummary } from './optionTexts';

interface Props {
  code: string;
  onSeated: (token: string) => void;
  onHome: () => void;
}

export function Join({ code, onSeated, onHome }: Props) {
  const [name, setName] = useState(rememberedName);
  const [invitation, setInvitation] = useState<RoomInvitation | 'loading' | 'missing'>('loading');
  const [isBusy, setBusy] = useState(false);
  /** Ends when the player goes elsewhere, so that nobody sits down at a table they left. */
  const visit = useRef<AbortController>(null);

  useEffect(() => {
    const { signal } = (visit.current = new AbortController());
    void invitationTo(code, signal).then((found) => {
      if (signal.aborted) return;
      if (!found) forgetSeat(code);
      setInvitation(found ?? 'missing');
    });
    return () => visit.current?.abort();
  }, [code]);

  if (invitation === 'loading') return <BadConnection />;

  const join = async () => {
    const signal = visit.current?.signal;
    if (!signal) return;
    setBusy(true);
    // One token per table, kept before asking. However often somebody asks, also after loading the
    // page again, they get the same seat.
    const token = rememberedToken(code) ?? crypto.randomUUID();
    rememberSeat(code, token, name.trim());
    const isSeated = await joinTable(code, name.trim(), token, signal);
    if (signal.aborted) return;
    if (isSeated) {
      onSeated(token);
      return;
    }
    forgetSeat(code);
    const found = await invitationTo(code, signal);
    // The visit can end while this asks.
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    if (signal.aborted) return;
    setInvitation(found ?? 'missing');
    setBusy(false);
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
      <StatusLine className={styles.note} isStruggling={isBusy}>
        <p>{rulesSummary(invitation.options)}</p>
      </StatusLine>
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
