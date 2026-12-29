import { SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { PLAYER_COUNTS, type TableOptions } from '../../game/options';
import { ROOM_CODE } from '../../shared/protocol';
import { openTable } from '../api';
import { lastTable, rememberedName, rememberedOptions, rememberOptions } from '../memory';
import { Button, ButtonLink } from '../ui/Button';
import { Sheet } from '../ui/Sheet';
import { CardFan } from './CardFan';
import { Choice } from './Choice';
import styles from './lobby.module.css';
import { rulesSummary } from './optionTexts';
import { RuleChoices } from './RuleChoices';

interface Props {
  onSeated: (code: string, token: string, name: string) => void;
  onVisit: (code: string) => void;
}

export function Home({ onSeated, onVisit }: Props) {
  const [name, setName] = useState(rememberedName);
  const [options, setOptions] = useState(rememberedOptions);
  const [isChoosing, setChoosing] = useState(false);
  const [code, setCode] = useState('');
  const [isBusy, setBusy] = useState(false);
  const [hasFailed, setFailed] = useState(false);
  const last = lastTable();

  const change = (part: Partial<TableOptions>) => {
    const next = { ...options, ...part };
    setOptions(next);
    rememberOptions(next);
  };

  const open = async () => {
    setBusy(true);
    const seat = await openTable(name.trim(), options);
    setBusy(false);
    setFailed(!seat);
    if (seat) onSeated(seat.code, seat.token, name.trim());
  };

  return (
    <main className={styles.page}>
      <CardFan />
      <h1 className={styles.wordmark}>Shithead</h1>

      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          void open();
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
        <Choice
          label="Spieler"
          value={options.players}
          choices={PLAYER_COUNTS.map((players) => ({ value: players, text: String(players) }))}
          onChange={(players) => change({ players })}
        />
        <button type="button" className={styles.summary} onClick={() => setChoosing(true)}>
          <SlidersHorizontal size={18} aria-hidden="true" />
          {rulesSummary(options)}
        </button>
        <Button tone="primary" type="submit" disabled={isBusy || name.trim() === ''}>
          Tisch eröffnen
        </Button>
        {hasFailed && (
          <p className={styles.problem} role="alert">
            Das hat nicht geklappt. Versuch es gleich noch einmal.
          </p>
        )}
      </form>

      <form
        className={styles.join}
        onSubmit={(event) => {
          event.preventDefault();
          onVisit(code);
        }}
      >
        <input
          className={styles.input}
          value={code}
          onChange={(event) => setCode(event.target.value.toUpperCase().trim())}
          placeholder="Tischcode"
          aria-label="Tischcode"
          maxLength={5}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
        />
        <Button type="submit" disabled={!ROOM_CODE.test(code)}>
          Beitreten
        </Button>
      </form>

      {last && (
        <button type="button" className={styles.back} onClick={() => onVisit(last)}>
          Zurück an Tisch {last}
        </button>
      )}

      <ButtonLink href="https://games.nicolas-mahn.de">Weitere Spiele</ButtonLink>

      {isChoosing && (
        <Sheet label="Regeln am Tisch" onClose={() => setChoosing(false)}>
          <RuleChoices options={options} onChange={change} />
        </Sheet>
      )}
    </main>
  );
}
