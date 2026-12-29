import { SmilePlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { REACTIONS, type Reaction } from '../../shared/protocol';
import styles from './Reactions.module.css';

const REACTION_NAMES: Record<Reaction, string> = {
  '👍': 'Daumen hoch',
  '👏': 'Applaus',
  '😂': 'Lachen',
  '😮': 'Staunen',
  '😅': 'Schwitzen',
  '😢': 'Weinen',
  '😍': 'Verliebt',
  '🎉': 'Feiern',
};

interface PickerProps {
  /** What the player shows right now. The next one has to wait until it is gone. */
  shown: Reaction | undefined;
  /** Null when nobody would see it. */
  onPick: ((reaction: Reaction) => void) | null;
  opensDown?: boolean;
}

/** One small button. The choice lies over the table only until the next tap, wherever that goes. */
export function ReactionPicker({ shown, onPick, opensDown = false }: PickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const picker = useRef<HTMLDivElement>(null);
  const canPick = onPick !== null && !shown;

  useEffect(() => {
    if (!isOpen) return;
    const closeOutside = ({ target }: PointerEvent) => {
      if (!picker.current?.contains(target as Node)) setIsOpen(false);
    };
    const closeOnEscape = ({ key }: KeyboardEvent) => {
      if (key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isOpen]);

  return (
    <div ref={picker} className={styles.picker}>
      <button
        type="button"
        className={styles.trigger}
        aria-label="Reagieren"
        aria-expanded={isOpen && canPick}
        disabled={!canPick}
        data-showing={shown !== undefined}
        onClick={() => setIsOpen(!isOpen)}
      >
        {shown ?? <SmilePlus size={24} />}
      </button>
      {isOpen && canPick && (
        <div className={styles.choices} data-down={opensDown}>
          {REACTIONS.map((reaction) => (
            <button
              key={reaction}
              type="button"
              aria-label={REACTION_NAMES[reaction]}
              onClick={() => {
                onPick(reaction);
                setIsOpen(false);
              }}
            >
              {reaction}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface BubbleProps {
  name: string;
  reaction: Reaction;
  isSmall?: boolean;
}

export function ReactionBubble({ name, reaction, isSmall = false }: BubbleProps) {
  return (
    <span
      role="status"
      className={styles.bubble}
      data-small={isSmall}
      aria-label={`${name}: ${REACTION_NAMES[reaction]}`}
    >
      {reaction}
    </span>
  );
}
