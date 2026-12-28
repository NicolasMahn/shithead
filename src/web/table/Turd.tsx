/** Whoever lost a round gets one. */
export function Turd({ size, label }: { size: number; label?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      role="img"
      aria-label={label}
      aria-hidden={!label}
    >
      <g fill="var(--turd)" stroke="var(--turd-fold)" strokeWidth="0.9" strokeLinejoin="round">
        <path d="M5 15.600h14a3.200 3.200 0 0 1 0 6.400H5a3.200 3.200 0 0 1 0-6.400z" />
        <path d="M7.400 10.300h9.200a2.900 2.900 0 0 1 0 5.800H7.400a2.900 2.900 0 0 1 0-5.800z" />
        <path d="M12.300 1.800c2.700 1.300 3.700 3.100 3.300 4.900 1.900.4 2.200 3.800-.3 4H9.100c-2.700-.2-2.600-3.700 0-4 2.400-.3 3.700-2.300 3.200-4.900z" />
      </g>
      <g fill="var(--paper)">
        <circle cx="9.300" cy="13.200" r="1.900" />
        <circle cx="14.700" cy="13.200" r="1.900" />
      </g>
      <g fill="var(--ink)">
        <circle cx="9.700" cy="13.500" r="0.900" />
        <circle cx="14.300" cy="13.500" r="0.900" />
      </g>
      <path
        d="M9 18.200q3 2.300 6 0"
        fill="none"
        stroke="var(--paper)"
        strokeWidth="1.200"
        strokeLinecap="round"
      />
    </svg>
  );
}
