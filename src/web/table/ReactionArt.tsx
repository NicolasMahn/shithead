import type { ReactNode } from 'react';
import type { Reaction } from '../../shared/protocol';

/*
 * At the table a reaction can be as small as 14 pixels. So each has its own shape and its own main
 * colour, and the words are where teeth would be: too small to read, they still look like a mouth.
 */

const TIP =
  'M25 1.500c6 2.500 8 6.500 7 10 5 1 5 8.500-1 8.500H17c-6 0-6-7.500 0-8.500 5-.800 8-4.500 8-10z';
const FLAME_TIP =
  'M24 0c1 4 8 6 8 12 1.500-1 2-2.500 2-4 3 4 4 12-3 13H17c-7-1-6-8-2-12 0 2 .500 3 2 4 0-6 6-7 7-13z';

/** Only the Shithead looks like one. Everybody else has the same moods on a round face. */
type Look = 'smiley' | 'turd';

interface HeadProps {
  look: Look;
  tone?: string;
  fold?: string;
  /** What it wears instead of its tip, or on its round head. */
  top?: ReactNode;
  /** The face, drawn for the turd. A smiley is narrower towards its chin, so it gets a smaller one. */
  children?: ReactNode;
}

function Head({ look, top, children, ...colours }: HeadProps) {
  const isTurd = look === 'turd';
  const {
    tone = isTurd ? 'var(--turd)' : 'var(--smiley)',
    fold = isTurd ? 'var(--turd-fold)' : 'var(--smiley-fold)',
  } = colours;
  const shape = isTurd ? (
    <>
      {top ?? <path d={TIP} />}
      <rect x="6.500" y="15" width="35" height="18" rx="9" />
      <rect x="2.500" y="28.500" width="43" height="17" rx="8.500" />
    </>
  ) : (
    <>
      <circle cx="24" cy={top ? 28 : 24.5} r={top ? 18.5 : 21.5} />
      {top}
    </>
  );
  const smaller = top ? 'translate(5.280 5.500) scale(.78)' : 'translate(3.360 -.700) scale(.86)';
  return (
    <>
      <g stroke="var(--ink)" strokeWidth="4" strokeLinejoin="round">
        {shape}
      </g>
      <g fill={tone} stroke={fold} strokeWidth="1.200">
        {shape}
      </g>
      <g transform={isTurd ? undefined : smaller}>{children}</g>
    </>
  );
}

/** Two round eyes. The look moves the pupils. */
function Eyes({ y, look = [0, 0], r = 5.5 }: { y: number; look?: [number, number]; r?: number }) {
  return (
    <>
      {[16.5, 31.5].map((x) => (
        <g key={x}>
          <circle cx={x} cy={y} r={r} fill="var(--paper)" />
          <circle cx={x + look[0]} cy={y + look[1]} r={r * 0.5} fill="var(--ink)" />
        </g>
      ))}
    </>
  );
}

const LINE = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const GLOVE = {
  fill: 'var(--paper)',
  stroke: 'var(--ink)',
  strokeWidth: 2,
  strokeLinejoin: 'round',
} as const;

const DRAWINGS: Record<Reaction, (look: Look) => ReactNode> = {
  grrr: (look) => (
    <>
      <Head
        look={look}
        {...(look === 'smiley' && { tone: 'var(--red)', fold: 'var(--red-fold)' })}
        top={<path d={FLAME_TIP} fill="var(--flame)" />}
      >
        <Eyes y={24} look={[0, 1]} />
        <path
          d="M8 15.500 22.500 22.500M40 15.500 25.500 22.500"
          stroke="var(--ink)"
          strokeWidth="4.500"
          {...LINE}
        />
        <rect
          x="6.500"
          y="31.500"
          width="35"
          height="12"
          rx="4"
          fill="var(--paper)"
          stroke="var(--ink)"
          strokeWidth="2"
        />
        <path
          d="M14.500 35.500q-4.500-2-4.500 2t4.500 2v-2h-2M18 40.500v-6h2.500q2 0 2 1.700t-2 1.700H18M20.500 37.900l2 2.600M26 40.500v-6h2.500q2 0 2 1.700t-2 1.700H26M28.500 37.900l2 2.600M34 40.500v-6h2.500q2 0 2 1.700t-2 1.700H34M36.500 37.900l2 2.600"
          stroke="var(--ink)"
          strokeWidth="1.700"
          {...LINE}
        />
      </Head>
    </>
  ),
  haha: (look) => (
    <g transform="translate(1 .500) rotate(-9 24 26) scale(.96)">
      <Head look={look}>
        <path
          d="M11 17.500l8 3.500-8 3.500M37 17.500l-8 3.500 8 3.500"
          stroke="var(--ink)"
          strokeWidth="3"
          {...LINE}
        />
        <path d="M7 27.500h34q0 17-17 17T7 27.500z" fill="var(--ink)" />
        <path
          d="M15 30.500v9M21.500 30.500v9M15 35h6.500M26 39.500l3.700-9 3.700 9M27.400 36.500h4.600"
          stroke="var(--paper)"
          strokeWidth="2.600"
          {...LINE}
        />
      </Head>
      {[4, 44].map((x) => (
        <path
          key={x}
          transform={`translate(${x} 18)`}
          d="M0-4.500q4 5 4 8a4 4 0 0 1-8 0q0-3 4-8z"
          fill="var(--sky)"
          stroke="var(--ink)"
          strokeWidth="1.500"
        />
      ))}
    </g>
  ),
  pile: (look) => (
    <>
      <g stroke="var(--ink)" strokeWidth="2">
        {look === 'turd' ? (
          <rect x="2" y="29" width="44" height="17.500" rx="8.750" fill="var(--turd)" />
        ) : (
          <ellipse cx="24" cy="34" rx="19" ry="12.500" fill="var(--smiley)" />
        )}
        <g fill="var(--paper)">
          <rect x="5" y="6" width="19" height="26" rx="3" transform="rotate(-32 14 19)" />
          <rect x="24" y="6" width="19" height="26" rx="3" transform="rotate(32 34 19)" />
          <rect x="14" y="2" width="20" height="28" rx="3" transform="rotate(5 24 16)" />
        </g>
      </g>
      <path d="M24.500 8l6 8-6 8-6-8z" fill="var(--red)" />
      <Eyes y={35} look={[0, -2]} />
      <path d="M20 43.500q4-2.500 8 0" stroke="var(--ink)" strokeWidth="2.200" {...LINE} />
    </>
  ),
  bomb: () => (
    <>
      <path d="M31 14q3-8 9-5" stroke="var(--ink)" strokeWidth="6" {...LINE} />
      <path d="M31 14q3-8 9-5" stroke="var(--paper)" strokeWidth="2.500" {...LINE} />
      <path
        d="M41 0l1.500 5 5-1-3 4.500 3 4.500-5-1-1.500 5-2.500-4.500-5 1 3-5-3-4 5 .500z"
        fill="var(--brass)"
        stroke="var(--flame)"
        strokeWidth="1.500"
        strokeLinejoin="round"
      />
      <circle
        cx="21"
        cy="28.500"
        r="17.500"
        fill="var(--ink)"
        stroke="var(--paper)"
        strokeWidth="2.500"
      />
      <path
        d="M9 20.500l10 5.500q-2 4-6 3t-4-8.500zM33 20.500l-10 5.500q2 4 6 3t4-8.500z"
        fill="var(--brass)"
      />
      <path d="M9.500 33q11.500 5 23 0-2 9.500-11.500 9.500T9.500 33z" fill="var(--paper)" />
      <path
        d="M16 34.500v6.500M21 35v7.500M26 34.500v6.500"
        stroke="var(--ink)"
        strokeWidth="1.500"
      />
    </>
  ),
  blind: (look) => (
    <>
      <Head look={look} />
      <Eyes y={18} r={6.5} look={[0, 2.5]} />
      <rect
        x="7"
        y="26"
        width="34"
        height="21"
        rx="4"
        fill="var(--back)"
        stroke="var(--paper)"
        strokeWidth="3"
      />
      <path
        d="M20 32.500q0-3.500 4-3.500t4 3-4 5v.500M24 42.500v.100"
        stroke="var(--paper)"
        strokeWidth="3.500"
        {...LINE}
      />
      {[8, 40].map((x) => (
        <rect key={x} x={x - 5} y="23" width="10" height="9" rx="4.500" {...GLOVE} />
      ))}
    </>
  ),
  pig: () => (
    <>
      <g fill="var(--pig)" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round">
        <path d="M5 4q10-1 14 8L8 20Q3 12 5 4zM43 4q-10-1-14 8l11 8q5-8 3-16z" />
        <ellipse cx="24" cy="27" rx="21" ry="19" />
      </g>
      <circle cx="14.500" cy="20.500" r="3.200" fill="var(--ink)" />
      <path d="M29.500 21.500q4-4 8 0" stroke="var(--ink)" strokeWidth="3" {...LINE} />
      <ellipse cx="24" cy="29" rx="9.500" ry="6.500" fill="var(--pig-fold)" />
      <ellipse cx="20.500" cy="29" rx="1.800" ry="2.800" fill="var(--ink)" />
      <ellipse cx="27.500" cy="29" rx="1.800" ry="2.800" fill="var(--ink)" />
      <path d="M12 37q10 7.500 20 1.500l5 2" stroke="var(--ink)" strokeWidth="2.500" {...LINE} />
      <g fill="var(--back-line)" stroke="var(--ink)" strokeWidth="1.500">
        {[0, 90, 180, 270].map((turn) => (
          <path
            key={turn}
            transform={`rotate(${turn} 40 39)`}
            d="M40 39q-7-3-4-7 2-2 4 .500 2-2.500 4-.500 3 4-4 7z"
          />
        ))}
      </g>
    </>
  ),
  out: (look) => (
    <>
      <Head
        look={look}
        top={
          <path d="M9 17 7 2l9 6 8-8 8 8 9-6-2 15z" fill="var(--brass)" stroke="var(--brass-ink)" />
        }
      >
        <path
          d="M6 19.500h36v3q0 7-7.500 7-6.500 0-8-6h-5q-1.500 6-8 6-7.500 0-7.500-7z"
          fill="var(--ink)"
        />
        <path d="M11 22.500l3 4M30 22.500l3 4" stroke="var(--paper)" strokeWidth="2" {...LINE} />
        <path d="M15 36.500q12 6 19-3" stroke="var(--ink)" strokeWidth="3.500" {...LINE} />
      </Head>
    </>
  ),
  cry: (look) => (
    <>
      {look === 'turd' ? (
        <>
          <ellipse
            cx="24"
            cy="32"
            rx="20"
            ry="15.500"
            fill="var(--paper)"
            stroke="var(--ink)"
            strokeWidth="2"
          />
          <g transform="translate(6 -.500) scale(.75 .5)">
            <Head look="turd" />
          </g>
        </>
      ) : (
        <Head look={look} />
      )}
      <g transform={look === 'turd' ? undefined : 'translate(0 -5)'}>
        <path d="M10.500 29l8-3M37.500 29l-8-3" stroke="var(--ink)" strokeWidth="2.800" {...LINE} />
        <circle cx="16" cy="32.500" r="3" fill="var(--ink)" />
        <circle cx="32" cy="32.500" r="3" fill="var(--ink)" />
        <path d="M17 42.500q7-6.500 14 0" stroke="var(--ink)" strokeWidth="3.200" {...LINE} />
        <path
          d="M36 35q4 4.500 4 7a3.800 3.800 0 0 1-7.600 0q0-2.500 3.600-7z"
          fill="var(--sky)"
          stroke="var(--ink)"
          strokeWidth="1.500"
        />
      </g>
    </>
  ),
  facepalm: (look) => (
    <>
      <Head look={look} />
      <path d="M16 40.500q7-5.500 14 0" stroke="var(--ink)" strokeWidth="3.200" {...LINE} />
      <g transform="translate(-3 -4) rotate(-68 30 26)" {...GLOVE}>
        <rect x="14" y="21" width="17" height="6.500" rx="3.250" transform="rotate(42 31 24)" />
        <rect x="20" y="5" width="7" height="22" rx="3.500" transform="rotate(-9 24 28)" />
        <rect x="26.500" y="2" width="7" height="24" rx="3.500" />
        <rect x="33" y="5" width="7" height="22" rx="3.500" transform="rotate(9 36 28)" />
        <path d="M21.500 23q8.500-3 17.500 0l-1.500 13q-7 3-14 0z" />
        <rect x="21.500" y="34.500" width="17.500" height="6.500" rx="3.250" />
      </g>
    </>
  ),
  slam: (look) => (
    <>
      <g transform="translate(-1 -1) scale(.8)">
        <Head look={look}>
          <Eyes y={23} look={[1.5, 1.5]} />
          <path
            d="M9 14.500 22 21.500M39 14.500 26 21.500"
            stroke="var(--ink)"
            strokeWidth="4.500"
            {...LINE}
          />
          <path d="M10 37q5-4 10 0" stroke="var(--ink)" strokeWidth="3.500" {...LINE} />
        </Head>
      </g>
      <path
        d="M20 24l6 2 1-7 6 4 5-6 2 7 8-2-3 8 4 6-6 3H18l-3-6 6-3z"
        fill="var(--brass)"
        stroke="var(--ink)"
        strokeWidth="1.500"
        strokeLinejoin="round"
      />
      <path d="M19 36h25l4 11.500H14z" {...GLOVE} />
      <path
        d="M19.500 40l2.500 3-2.500 3-2.500-3zM42.500 40l2.500 3-2.500 3-2.500-3z"
        fill="var(--red)"
      />
      <g {...GLOVE}>
        <rect x="22.500" y="26" width="18" height="16" rx="6" />
        <path d="M27 36v5.500M31.500 36v5.500M36 36v5.500" strokeLinecap="round" />
      </g>
    </>
  ),
};

interface Props {
  reaction: Reaction;
  isShithead: boolean;
}

/** Fills whatever it is put into. The name is up to whoever shows it. */
export function ReactionArt({ reaction, isShithead }: Props) {
  const look = isShithead ? 'turd' : 'smiley';
  return (
    <svg
      viewBox="-1.500 -1.500 51 51"
      width="100%"
      height="100%"
      aria-hidden="true"
      data-look={look}
    >
      {DRAWINGS[reaction](look)}
    </svg>
  );
}
