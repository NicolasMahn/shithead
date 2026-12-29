import { Smile } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { REACTIONS, type Reaction } from '../../shared/protocol';
import { ReactionArt } from './ReactionArt';
import styles from './Reactions.module.css';

const REACTION_NAMES: Record<Reaction, string> = {
  grrr: 'Knurren',
  haha: 'Auslachen',
  facepalm: 'Hand vors Gesicht',
  slam: 'Auf den Tisch hauen',
  out: 'Angeben',
  pile: 'Unterm Stapel',
  bomb: 'Bombe',
  blind: 'Blind zittern',
  pig: 'Schwein gehabt',
  cry: 'Heulen',
};

interface PickerProps {
  /** Decides how the reactions look, so everybody knows who it is. */
  isShithead: boolean;
  /** What the player shows right now. The next one has to wait until it is gone. */
  shown?: Reaction | undefined;
  /** Null when they cannot react now. */
  onPick: ((reaction: Reaction) => void) | null;
  opensDown?: boolean;
}

/** One small button. The choice lies over the table only until the next tap, wherever that goes. */
export function ReactionPicker({ isShithead, shown, onPick, opensDown = false }: PickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const picker = useRef<HTMLDivElement>(null);
  const canPick = onPick !== null && !shown;
  if (isOpen && !canPick) setIsOpen(false);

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
        aria-expanded={isOpen}
        disabled={!canPick}
        data-showing={shown !== undefined}
        onClick={() => setIsOpen(!isOpen)}
      >
        {shown ? (
          <span className={styles.own}>
            <ReactionArt reaction={shown} isShithead={isShithead} />
          </span>
        ) : (
          <Smile size={20} />
        )}
      </button>
      {isOpen && onPick && (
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
              <ReactionArt reaction={reaction} isShithead={isShithead} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface BubbleProps {
  name: string;
  isShithead: boolean;
  reaction: Reaction;
}

export function ReactionBubble({ name, isShithead, reaction }: BubbleProps) {
  return (
    <span
      role="status"
      className={styles.bubble}
      aria-label={`${name}: ${REACTION_NAMES[reaction]}`}
    >
      <ReactionArt reaction={reaction} isShithead={isShithead} />
    </span>
  );
}
