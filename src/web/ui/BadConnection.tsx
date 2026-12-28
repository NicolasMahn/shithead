import styles from './BadConnection.module.css';

interface Props {
  isMoveKept?: boolean;
  /** Above the element around it instead of at the top of the screen. */
  isAbove?: boolean;
}

/** Appears only after a moment, because most waiting is over before anybody notices it. */
export function BadConnection({ isMoveKept = false, isAbove = false }: Props) {
  return (
    <p className={styles.note} data-above={isAbove} role="status">
      {isMoveKept
        ? 'Schlechte Verbindung. Dein Zug ist gemerkt.'
        : 'Schlechte Verbindung, ich versuche es weiter …'}
    </p>
  );
}
