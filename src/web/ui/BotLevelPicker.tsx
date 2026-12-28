import { Bot } from 'lucide-react';
import { BOT_LEVELS, type BotLevel } from '../../game/levels';
import styles from './BotLevelPicker.module.css';

const NAMES: Record<BotLevel, string> = { easy: 'Leicht', normal: 'Mittel', hard: 'Schwer' };

interface Props {
  level: BotLevel;
  isDisabled: boolean;
  onChange: (level: BotLevel) => void;
}

export function BotLevelPicker({ level, isDisabled, onChange }: Props) {
  return (
    <div className={styles.picker} role="radiogroup" aria-label="Stärke der Bots">
      <Bot size={22} aria-hidden="true" />
      {BOT_LEVELS.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={option === level}
          disabled={isDisabled}
          onClick={() => onChange(option)}
        >
          {NAMES[option]}
        </button>
      ))}
    </div>
  );
}
