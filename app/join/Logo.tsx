import styles from "./join.module.css";

// Logo E (P9): a white ring holding a gold dot, on violet. The ring is your mind; the dot is the
// one thing it is keeping for you.
export function Logo({ size }: { size: number }) {
  return <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className={styles.logo}>
    <rect width="64" height="64" rx="15" fill="#5B3FC4" />
    <circle cx="32" cy="32" r="16.5" fill="none" stroke="#FFFFFF" strokeWidth="5" />
    <circle cx="38.5" cy="25.5" r="4" fill="#FFD166" />
  </svg>;
}

// "my·nd": the dot is gold. On the light page it uses the deeper gold from the logo sheet so it reads.
export function Wordmark({ small = false }: { small?: boolean }) {
  return <span className={small ? `${styles.wordmark} ${styles.wordmarkSmall}` : styles.wordmark}>
    my<span className={styles.dot}>·</span>nd
  </span>;
}
