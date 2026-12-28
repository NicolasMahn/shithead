import type { ButtonHTMLAttributes } from 'react';
import styles from './Button.module.css';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: 'primary' | 'plain';
}

export function Button({ tone = 'plain', className = '', ...props }: Props) {
  return (
    <button type="button" className={`${styles.button} ${styles[tone]} ${className}`} {...props} />
  );
}
