import type { ReactNode } from 'react';
import styles from './BadConnection.module.css';

const TRYING = 'Schlechte Verbindung, ich versuche es weiter …';

/** Appears only after a moment, because most waiting is over before anybody notices it. */
export function BadConnection() {
  return (
    <p className={styles.floating} role="status">
      {TRYING}
    </p>
  );
}

interface Props {
  isStruggling: boolean;
  isMoveKept?: boolean;
  className: string | undefined;
  children: ReactNode;
}

/** A text that the note lies on while the connection is bad, so that nothing else is covered. */
export function StatusLine({ isStruggling, isMoveKept, className, children }: Props) {
  return (
    <div className={`${styles.line} ${className}`}>
      {children}
      {isStruggling && (
        <p className={styles.cover} role="status">
          {isMoveKept ? 'Schlechte Verbindung. Dein Zug ist gemerkt.' : TRYING}
        </p>
      )}
    </div>
  );
}
