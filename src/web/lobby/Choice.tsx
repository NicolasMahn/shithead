import styles from './Choice.module.css';

interface Props<T> {
  label: string;
  choices: readonly { value: T; text: string }[];
  value: T;
  onChange: (value: T) => void;
}

/** A row of alternatives with one of them chosen. */
export function Choice<T>({ label, choices, value, onChange }: Props<T>) {
  return (
    <div className={styles.row}>
      <span className={styles.label} aria-hidden="true">
        {label}
      </span>
      <div className={styles.choices} role="radiogroup" aria-label={label}>
        {choices.map((choice) => (
          <button
            key={choice.text}
            type="button"
            role="radio"
            aria-checked={choice.value === value}
            className={styles.choice}
            onClick={() => onChange(choice.value)}
          >
            {choice.text}
          </button>
        ))}
      </div>
    </div>
  );
}
