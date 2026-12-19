// Animal and plant cells, drawn as schematic SVG. Not to scale.

import React from "react";
import { findPart, type CellKind } from "../model";

type Point = [number, number];

/** Where things sit in each cell, on a 640 x 440 board. */
const PLACE = {
  animal: {
    nucleus: [265, 215] as Point,
    golgi: [475, 150] as Point,
    smooth: [385, 335] as Point,
    mito: [[150, 115, -30], [455, 285, 35], [125, 290, 70]],
    chloroplast: [] as number[][],
    ribosomes: [[200, 85], [320, 70], [420, 90], [520, 200], [530, 290], [300, 375], [205, 300], [105, 200], [180, 165], [430, 215], [495, 335], [265, 325]],
  },
  plant: {
    nucleus: [165, 160] as Point,
    golgi: [390, 90] as Point,
    smooth: [200, 325] as Point,
    mito: [[292, 80, 12], [425, 378, -10], [95, 260, 80]],
    chloroplast: [[510, 90, 20], [105, 350, -35], [320, 378, 5], [555, 330, 75]],
    ribosomes: [[95, 80], [200, 65], [440, 70], [90, 215], [245, 270], [265, 370], [480, 385], [570, 250], [560, 160], [150, 280]],
  },
};

const ANIMAL_EDGE =
  "M320 24 C440 20 590 80 596 190 C604 300 530 410 370 414 C250 420 96 400 56 296 C20 200 66 84 170 50 C220 34 270 26 320 24 Z";
const PLANT_EDGE = "M84 42 H556 Q586 42 586 72 V368 Q586 398 556 398 H84 Q54 398 54 368 V72 Q54 42 84 42 Z";
const PLANT_WALL = "M76 22 H564 Q606 22 606 64 V376 Q606 418 564 418 H76 Q34 418 34 376 V64 Q34 22 76 22 Z";

/** Where the name of a part is written when it is selected. */
function anchor(kind: CellKind, id: string): Point {
  const p = PLACE[kind];
  const [nx, ny] = p.nucleus;
  const at: Record<string, Point> = {
    wall: [320, 24],
    membrane: [320, kind === "plant" ? 44 : 26],
    cytoplasm: kind === "plant" ? [150, 245] : [150, 215],
    nucleus: [nx, ny - 74],
    mitochondrion: [p.mito[0][0], p.mito[0][1] - 30],
    chloroplast: [510, 58],
    vacuole: [410, 240],
    "rough-er": [nx + 85, ny - 92],
    "smooth-er": [p.smooth[0] + 20, p.smooth[1] - 34],
    golgi: [p.golgi[0], p.golgi[1] - 38],
    ribosome: [p.ribosomes[1][0], p.ribosomes[1][1] - 14],
    lysosome: [515, 212],
    centrioles: [362, 68],
  };
  return at[id] ?? [320, 220];
}

interface Props {
  kind: CellKind;
  selected: string | null;
  lit: string[];
  onPick: (id: string) => void;
}

export const CellDiagram: React.FC<Props> = ({ kind, selected, lit, onPick }) => {
  const p = PLACE[kind];
  const [nx, ny] = p.nucleus;
  const plant = kind === "plant";
  const edge = plant ? PLANT_EDGE : ANIMAL_EDGE;

  const part = (id: string, children: React.ReactNode) => (
    <g
      data-part={id}
      className={`cx-part${selected === id || lit.includes(id) ? " is-lit" : ""}`}
      role="button"
      tabIndex={0}
      aria-label={findPart(id)?.name}
      aria-pressed={selected === id}
      onClick={() => onPick(id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onPick(id);
        }
      }}
    >
      {children}
    </g>
  );

  const arc = (r: number, from: number, to: number) => {
    const at = (deg: number) => `${nx + r * Math.cos((deg * Math.PI) / 180)} ${ny + r * Math.sin((deg * Math.PI) / 180)}`;
    return `M${at(from)} A${r} ${r} 0 0 1 ${at(to)}`;
  };

  return (
    <svg className={`cx-svg${lit.length || selected ? " has-lit" : ""}`} viewBox="0 0 640 440" role="group" aria-label={`A ${kind} cell`}>
      {plant && part("wall", <path d={PLANT_WALL} fill="none" stroke="#7a9e4f" strokeWidth={15} />)}
      {part("cytoplasm", <path d={edge} fill="#d9b98a" fillOpacity={0.13} />)}
      {part(
        "membrane",
        <>
          <path d={edge} fill="none" stroke="transparent" strokeWidth={14} />
          <path d={edge} fill="none" stroke="#d08a5c" strokeWidth={4.5} />
        </>,
      )}

      {plant &&
        part("vacuole", <path d="M300 130 C370 105 510 120 530 190 C550 260 505 335 420 340 C340 350 275 315 275 250 C262 195 265 148 300 130 Z" fill="#5ba7d6" fillOpacity={0.26} stroke="#5ba7d6" strokeWidth={2.5} />)}

      {part(
        "rough-er",
        <g fill="none" stroke="#5fb3a3" strokeWidth={5} strokeLinecap="round">
          {[78, 93, 108].map((r, i) => (
            <path key={r} d={arc(r, -58 + i * 6, 52 - i * 6)} />
          ))}
          {[78, 93, 108].flatMap((r, i) =>
            [-40, -18, 4, 28].map((deg) => (
              <circle
                key={`${r}:${deg}`}
                cx={nx + (r + 5) * Math.cos(((deg + i * 5) * Math.PI) / 180)}
                cy={ny + (r + 5) * Math.sin(((deg + i * 5) * Math.PI) / 180)}
                r={2.6}
                fill="#b06ab3"
                stroke="none"
              />
            )),
          )}
        </g>,
      )}

      {part(
        "nucleus",
        <>
          <circle cx={nx} cy={ny} r={plant ? 58 : 68} fill="#7d7fd1" fillOpacity={0.38} stroke="#7d7fd1" strokeWidth={4} />
          <circle cx={nx - 16} cy={ny - 10} r={19} fill="#5457b0" />
        </>,
      )}

      {part(
        "smooth-er",
        <g transform={`translate(${p.smooth[0]} ${p.smooth[1]})`} fill="none" stroke="#4f98c4" strokeWidth={7} strokeLinecap="round">
          <path d="M-46 0 C-30 -28 -12 26 4 -2 S38 -22 52 4" />
          <path d="M-34 20 C-16 2 2 40 22 18 S44 14 54 28" />
        </g>,
      )}

      {part(
        "golgi",
        <g transform={`translate(${p.golgi[0]} ${p.golgi[1]})`} fill="none" stroke="#e0a13c" strokeWidth={7} strokeLinecap="round">
          <path d="M-36 -18 Q0 -34 36 -18" />
          <path d="M-42 -4 Q0 -20 42 -4" />
          <path d="M-38 10 Q0 -6 38 10" />
          <path d="M-30 24 Q0 10 30 24" />
          <circle cx={50} cy={16} r={6} fill="#e0a13c" stroke="none" />
          <circle cx={-48} cy={22} r={4.5} fill="#e0a13c" stroke="none" />
        </g>,
      )}

      {part(
        "mitochondrion",
        <>
          {p.mito.map(([x, y, turn]) => (
            <g key={`${x}:${y}`} transform={`translate(${x} ${y}) rotate(${turn})`}>
              <ellipse rx={38} ry={19} fill="#d9604f" fillOpacity={0.34} stroke="#d9604f" strokeWidth={3} />
              <path d="M-28 0 L-20 -10 L-11 9 L-2 -10 L7 10 L16 -10 L25 6" fill="none" stroke="#d9604f" strokeWidth={2.5} strokeLinejoin="round" />
            </g>
          ))}
        </>,
      )}

      {plant &&
        part(
          "chloroplast",
          <>
            {p.chloroplast.map(([x, y, turn]) => (
              <g key={`${x}:${y}`} transform={`translate(${x} ${y}) rotate(${turn})`}>
                <ellipse rx={36} ry={20} fill="#4fa35a" fillOpacity={0.42} stroke="#4fa35a" strokeWidth={3} />
                {[-18, 0, 18].map((dx) => (
                  <path key={dx} d={`M${dx - 6} -7 h12 M${dx - 6} 0 h12 M${dx - 6} 7 h12`} stroke="#3f8a49" strokeWidth={4} strokeLinecap="round" />
                ))}
              </g>
            ))}
          </>,
        )}

      {!plant &&
        part(
          "lysosome",
          <>
            {[[515, 235], [215, 350]].map(([x, y]) => (
              <g key={x}>
                <circle cx={x} cy={y} r={17} fill="#c65d8e" fillOpacity={0.4} stroke="#c65d8e" strokeWidth={3} />
                <path d={`M${x - 7} ${y - 3}h1 M${x + 5} ${y - 6}h1 M${x + 1} ${y + 7}h1 M${x + 8} ${y + 3}h1`} stroke="#c65d8e" strokeWidth={4} strokeLinecap="round" />
              </g>
            ))}
          </>,
        )}

      {!plant &&
        part(
          "centrioles",
          <g stroke="#8a8f9c" strokeWidth={4} fill="none">
            <rect x={336} y={96} width={36} height={16} rx={3} />
            <path d="M345 96v16 M354 96v16 M363 96v16" strokeWidth={2} />
            <rect x={376} y={78} width={16} height={36} rx={3} />
            <path d="M376 87h16 M376 96h16 M376 105h16" strokeWidth={2} />
          </g>,
        )}

      {part(
        "ribosome",
        <>
          {p.ribosomes.map(([x, y]) => (
            <g key={`${x}:${y}`}>
              <circle cx={x} cy={y} r={9} fill="transparent" />
              <circle cx={x} cy={y} r={4} fill="#b06ab3" />
            </g>
          ))}
        </>,
      )}

      {selected && (
        <text className="cx-label" x={anchor(kind, selected)[0]} y={Math.max(16, anchor(kind, selected)[1])} textAnchor="middle">
          {findPart(selected)?.name}
        </text>
      )}
    </svg>
  );
};
