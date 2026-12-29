import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import styles from './Sheet.module.css';

interface Props {
  label: string;
  /** Without it the sheet stays until the game moves on. */
  onClose?: () => void;
  children: ReactNode;
}

export function Sheet({ label, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    // The focus goes to the first button and would scroll whatever comes before it out of view.
    element?.scrollTo(0, 0);
    return () => element?.close();
  }, []);

  /** Browsers close a dialog on repeated Escape or Back, whatever the page says. */
  const answerClosing = () => {
    const element = dialog.current;
    if (!element || element.open) return;
    if (onClose) onClose();
    else element.showModal();
  };

  return (
    <dialog
      ref={dialog}
      className={styles.sheet}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        onClose?.();
      }}
      onClose={answerClosing}
      onClick={(event) => {
        if (event.target === dialog.current) onClose?.();
      }}
    >
      <div className={styles.content}>
        {onClose && (
          <button type="button" className={styles.close} onClick={onClose} aria-label="Schließen">
            <X size={22} />
          </button>
        )}
        {children}
      </div>
    </dialog>
  );
}
