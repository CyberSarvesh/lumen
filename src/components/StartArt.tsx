// The pictures on the start cards: each shows what you get, not a symbol for
// it. Drawn in the theme's own light, like the map.
import React, { useId } from "react";

type Star = [x: number, y: number, r: number, light: 1 | 2 | 3 | 4 | 5 | 6];
/** Bright stars are near white, but the light around them is warm. */
const GLOW = { 1: "--k1000", 2: "--k1800", 3: "--k2500", 4: "--k2500", 5: "--k3500", 6: "--k3500" };
const LIGHT = { 1: "--k1000", 2: "--k1800", 3: "--k2500", 4: "--k3500", 5: "--k5000", 6: "--k6500" };

const Sky: React.FC<{ far: [number, number][]; width: number; children: React.ReactNode }> = ({ far, width, children }) => (
  <svg className="start-art" viewBox={`0 0 ${width} 190`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    {far.map(([x, y]) => (
      <circle key={`${x}-${y}`} cx={x} cy={y} r={1.1} className="art-far" />
    ))}
    {children}
  </svg>
);

const Stars: React.FC<{ stars: Star[] }> = ({ stars }) => {
  const id = useId();
  return (
    <>
      <defs>
        {([1, 2, 3, 4, 5, 6] as const).map((l) => (
          <radialGradient key={l} id={`${id}${l}`}>
            <stop offset="0" stopColor={`var(${GLOW[l]})`} stopOpacity={0.5} />
            <stop offset="1" stopColor={`var(${GLOW[l]})`} stopOpacity={0} />
          </radialGradient>
        ))}
      </defs>
      {stars.map(([x, y, r, l]) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r={r * (1.8 + l * 0.35)} fill={`url(#${id}${l})`} />
          <circle cx={x} cy={y} r={r} style={{ fill: `var(${LIGHT[l]})` }} />
        </g>
      ))}
    </>
  );
};

/** Someone's lit sky, with a violet shadow on the idea they have wrong. */
export const LookArt: React.FC = () => (
  <Sky width={250} far={[[24, 26], [226, 22], [20, 150], [150, 176], [232, 168], [128, 16]]}>
    <g className="art-grow">
      <path className="art-line" d="M126 96L78 62M126 96L172 56M126 96L92 138M126 96L182 126M78 62L38 84M78 62L62 28M172 56L212 80M92 138L46 146" />
      <circle className="art-shadow" cx={182} cy={126} r={20} />
      <Stars
        stars={[
          [126, 96, 8.5, 6],
          [78, 62, 6.5, 5],
          [172, 56, 6.5, 5],
          [92, 138, 5.5, 4],
          [182, 126, 6.5, 2],
          [38, 84, 4.5, 3],
          [62, 28, 4, 2],
          [212, 80, 4.5, 3],
          [46, 146, 4, 1],
        ]}
      />
    </g>
  </Sky>
);

/** One bright idea, and the way up to it. */
export const LearnArt: React.FC = () => (
  <Sky width={185} far={[[24, 40], [160, 130], [90, 22], [140, 172]]}>
    <path className="art-line art-way" d="M46 158L88 128L68 92L124 48" />
    <Stars
      stars={[
        [46, 158, 5, 2],
        [88, 128, 5, 1],
        [68, 92, 5, 1],
        [124, 48, 9.5, 6],
      ]}
    />
  </Sky>
);

/** A page of writing, and the stars that come out of it. */
export const BringArt: React.FC = () => (
  <Sky width={185} far={[[22, 30], [164, 104], [30, 128], [156, 160]]}>
    <rect className="art-page" x={60} y={104} width={66} height={74} rx={4} />
    <path className="art-words" d="M72 124H114M72 136H106M72 148H112M72 160H98" />
    <g className="art-rise">
      <path className="art-line" d="M66 62L98 34M66 62L112 70M112 70L140 40" />
      <Stars
        stars={[
          [84, 94, 2, 2],
          [104, 88, 2.4, 3],
          [66, 62, 5.5, 3],
          [98, 34, 5, 2],
          [112, 70, 5.5, 4],
          [140, 40, 4.5, 2],
        ]}
      />
    </g>
  </Sky>
);
