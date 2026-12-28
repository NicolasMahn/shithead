import type { TableOptions } from '../../game/options';
import { RULES } from './optionTexts';
import styles from './RuleChoices.module.css';

interface Props {
  options: TableOptions;
  onChange: (change: Partial<TableOptions>) => void;
}

export function RuleChoices({ options, onChange }: Props) {
  return (
    <div className={styles.rules}>
      {RULES.map(({ rule, name }) => (
        <button
          key={rule}
          type="button"
          role="switch"
          aria-checked={options[rule]}
          onClick={() => onChange({ [rule]: !options[rule] })}
        >
          {name}
          <span className={styles.track} />
        </button>
      ))}
    </div>
  );
}
