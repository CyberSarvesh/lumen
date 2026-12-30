import React, { useEffect, useRef } from "react";
import { Card, Choice, Readout, useInstrument } from "../kit";
import type { ComponentProps } from "../types";
import { act, breed, GROUNDS, hunt, MOST_ROUNDS, start, type Ground, type State } from "./model";

const [COLS, ROWS, CELL] = [12, 5, 50];
/** Bark and beetle colours: the same in every theme, since matching is the point. */
const shadeOf = (v: number) => `color-mix(in oklab, #2b211a ${Math.round(v * 100)}%, #e6d2ad)`;
const GROUND_NAMES: Record<Ground, string> = { light: "Light ground", middle: "In between", dark: "Dark ground" };

const Ground: React.FC<{ s: State }> = ({ s }) => {
  const gone = new Set(s.caught ?? []);
  return (
    <svg className="se-ground" viewBox={`0 0 ${COLS * CELL} ${ROWS * CELL}`} role="img" aria-label={`${s.beetles.length} beetles, ${s.beetles.filter((b) => Math.abs(b.shade - GROUNDS[s.ground]) < 0.2).length} of them close to the colour of the ground`}>
      <rect className="se-soil" width={COLS * CELL} height={ROWS * CELL} rx={12} style={{ fill: shadeOf(GROUNDS[s.ground]) }} />
      {s.beetles.map((b, i) => {
        // Spread about, but always in the same place.
        const [dx, dy, r] = [((i * 37) % 17) - 8, ((i * 53) % 15) - 7, (i * 71) % 360];
        return (
          <g key={b.id} className={`se-beetle${gone.has(i) ? " is-caught" : ""}`} transform={`translate(${((i % COLS) + 0.5) * CELL + dx} ${(Math.floor(i / COLS) + 0.5) * CELL + dy})`}>
            <g transform={`rotate(${r})`} style={{ fill: shadeOf(b.shade) }}>
              <ellipse rx={8} ry={11} />
              <circle cy={-12} r={4.5} />
              <path d="M0 -8V10" />
            </g>
            {b.born === 0 && s.round > 0 && <circle className="se-first" r={2.6} />}
          </g>
        );
      })}
    </svg>
  );
};

const [W, H] = [600, 92];
/** How many beetles there are of each shade. */
const Shades: React.FC<{ s: State }> = ({ s }) => {
  const N = 15;
  const bins = Array.from({ length: N }, () => 0);
  for (const b of s.beetles) bins[Math.min(N - 1, Math.floor(b.shade * N))]++;
  const most = Math.max(16, ...bins);
  const x = GROUNDS[s.ground] * W;
  return (
    <svg className="se-shades" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Average shade ${Math.round(s.means.at(-1)! * 100)} out of 100, where 100 is darkest. The ground is ${Math.round(GROUNDS[s.ground] * 100)}.`}>
      {bins.map((n, i) => (
        <rect key={i} className="se-bar" x={(i * W) / N + 2} width={W / N - 4} y={H - 18 - (n / most) * (H - 26)} height={(n / most) * (H - 26)} style={{ fill: shadeOf((i + 0.5) / N) }} />
      ))}
      <line className="se-axis" x1={0} x2={W} y1={H - 18} y2={H - 18} />
      <path className="se-mark" d={`M${x} 2V${H - 18}`} />
      <text className="se-text" x={0} y={H - 3}>
        light
      </text>
      <text className="se-text" x={x} y={H - 3} textAnchor="middle">
        the ground
      </text>
    </svg>
  );
};

const SelectionLab: React.FC<ComponentProps> = (props) => {
  const { manifest, onStateChange, onEmitEvent } = props;
  const { state, setState, latest, does, badge } = useInstrument(props, start, act);
  const { ground, birds, variety, round, left, caught, note, means } = state;
  const busy = left > 0;

  // Caught, a moment to see it, then the young. Slowly while any of the first beetles are left to watch, then quickly, and slowly again at the end.
  useEffect(() => {
    if (!busy) return;
    const id = setTimeout(() => setState((s) => (s.caught ? breed(s) : hunt(s))), (caught ? 380 : 220) * (state.beetles.some((b) => b.born === 0) ? 2 : left > 4 ? 0.25 : 1));
    return () => clearTimeout(id);
  }, [busy, caught, round, left, state.beetles, setState]);

  useEffect(() => {
    const s = latest.current;
    onStateChange(manifest.id, {
      ground: s.ground,
      birds: s.birds,
      theyDiffer: s.variety,
      generation: s.round,
      averageShade: Number(s.means.at(-1)!.toFixed(2)),
      darkest: Number(Math.max(...s.beetles.map((b) => b.shade)).toFixed(2)),
    });
  }, [ground, birds, variety, busy, busy ? 0 : round, latest, manifest.id, onStateChange]);

  const was = useRef(busy);
  useEffect(() => {
    if (was.current && !busy) onEmitEvent(manifest.id, "generations_passed", { generation: latest.current.round, averageShade: latest.current.means.at(-1) });
    was.current = busy;
  }, [busy, latest, manifest.id, onEmitEvent]);

  const change = (action: string, args: Record<string, unknown>) => {
    does(action, args);
    onEmitEvent(manifest.id, "param_changed", args);
  };
  const first = state.beetles.filter((b) => b.born === 0).length;

  return (
    <Card
      manifest={manifest}
      badge={badge}
      note={note}
      toolbar={
        <>
          <div className="preset-row" role="group" aria-label="Ground">
            {(Object.keys(GROUNDS) as Ground[]).map((g) => (
              <Choice key={g} on={ground === g} onClick={() => change("set_ground", { shade: g })}>
                {GROUND_NAMES[g]}
              </Choice>
            ))}
          </div>
          <button type="button" className="btn-ghost-sm" disabled={round === 0} onClick={() => does("new_population")}>
            Start again
          </button>
        </>
      }
      controls={
        <>
          <div className="preset-row">
            <button type="button" className="btn-primary-sm" disabled={busy || round >= MOST_ROUNDS} onClick={() => does("pass_generations", { count: 1 })}>
              Next generation
            </button>
            <button type="button" className="btn-ghost-sm" disabled={busy || round >= MOST_ROUNDS} onClick={() => does("pass_generations", { count: 10 })}>
              10 generations
            </button>
          </div>
          <label className="toggle-control">
            <input type="checkbox" checked={birds} onChange={(e) => change("set_birds", { on: e.target.checked })} /> Birds that hunt by sight
          </label>
          <label className="toggle-control">
            <input type="checkbox" checked={variety} onChange={(e) => change("set_variety", { on: e.target.checked })} /> No two quite alike
          </label>
          <div className="readout-grid three-col kit-readouts">
            <Readout label="Generation">{round}</Readout>
            <Readout label="Average shade" warm>
              {Math.round(means.at(-1)! * 100)} of 100
            </Readout>
            <Readout label="Here from the start">{first} of 60</Readout>
          </div>
          <p className="kit-foot">A white dot marks a beetle that was here from the start. It never changes colour; only the young that fill the gaps can differ.</p>
        </>
      }
    >
      <Ground s={state} />
      <Shades s={state} />
    </Card>
  );
};

export default SelectionLab;
