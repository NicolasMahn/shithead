import styles from './BadConnection.module.css';

interface Props {
  isMoveKept?: boolean;
  /** Lies on top of the text beside it, instead of at the top of the screen. */
  isInstead?: boolean;
}

/** Appears only after a moment, because most waiting is over before anybody notices it. */
export function BadConnection({ isMoveKept = false, isInstead = false }: Props) {
  return (
    <p className={isInstead ? styles.instead : styles.note} role="status">
      {isMoveKept
        ? 'Schlechte Verbindung. Dein Zug ist gemerkt.'
        : 'Schlechte Verbindung, ich versuche es weiter …'}
    </p>
  );
}
