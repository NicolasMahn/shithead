import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from 'react';
import styles from './Button.module.css';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: 'primary' | 'plain';
}

export function Button({ tone = 'plain', className = '', ...props }: Props) {
  return (
    <button type="button" className={`${styles.button} ${styles[tone]} ${className}`} {...props} />
  );
}

/** Looks like a plain button, for going to another page. */
export function ButtonLink({ className = '', ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a className={`${styles.button} ${styles.plain} ${className}`} {...props} />;
}
