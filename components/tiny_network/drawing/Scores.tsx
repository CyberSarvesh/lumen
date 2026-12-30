// How much it gets wrong as it trains: on its own dots, and on ones it never saw.
import React from "react";
import type { Score } from "../state";

const [W, H, L, B] = [300, 150, 34, 20];
const TOP = 0.6;

export const Scores: React.FC<{ history: Score[] }> = ({ history }) => {
  const last = history.at(-1)!;
  const most = Math.max(100, last.passes);
  const x = (p: number) => L + (p / most) * (W - L - 8);
  const y = (v: number) => H - B - (Math.min(v, TOP) / TOP) * (H - B - 10);
  const every = Math.ceil(history.length / 200);
  const kept = history.filter((_, i) => i % every === 0 || i === history.length - 1);
  const line = (of: "seen" | "unseen") => kept.filter((s) => s[of] !== null).map((s, i) => `${i ? "L" : "M"}${x(s.passes).toFixed(1)} ${y(s[of]!).toFixed(1)}`).join("");
  return (
    <svg className="tn-scores" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Share it gets wrong against passes">
      {[0, 0.25, 0.5].map((v) => (
        <g key={v}>
          <line className="tn-grid" x1={L} x2={W - 8} y1={y(v)} y2={y(v)} />
          <text className="tn-text" x={L - 6} y={y(v) + 4} textAnchor="end">
            {v * 100}%
          </text>
        </g>
      ))}
      <text className="tn-text" x={L} y={H - 4}>
        0
      </text>
      <text className="tn-text" x={W - 8} y={H - 4} textAnchor="end">
        {most} passes
      </text>
      <path className="tn-line is-new" d={line("unseen")} />
      <path className="tn-line" d={line("seen")} />
    </svg>
  );
};
