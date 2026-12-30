import React, { useEffect, useRef } from "react";
import { Card, Choice, Readout, useFrames, useInstrument } from "../kit";
import type { ComponentProps } from "../types";
import { act, advance, chanceOf, FACES, KIND_NAMES, KINDS, MOST, RUN, start, type State } from "./model";

const percent = (v: number) => `${(v * 100).toFixed(1)}%`;
const [W, H, L, B] = [640, 190, 42, 24];

/** Share of heads against flips, each ten times as many taking the same room. */
const Share: React.FC<{ s: State }> = ({ s }) => {
  const most = Math.max(100, s.thrown);
  const x = (n: number) => L + (Math.log10(n) / Math.log10(most)) * (W - L - 10);
  const y = (v: number) => 10 + (1 - v) * (H - B - 10);
  const ticks = [1, 10, 100, 1000, 10_000, 100_000].filter((n) => n <= most);
  return (
    <svg className="ch-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={s.thrown ? `${percent((s.counts[1] ?? 0) / s.thrown)} heads after ${s.thrown} flips` : "No flips yet"}>
      {[0, 0.5, 1].map((v) => (
        <g key={v}>
          <line className={v === 0.5 ? "ch-half" : "ch-grid"} x1={L} x2={W - 10} y1={y(v)} y2={y(v)} />
          <text className="ch-text" x={L - 7} y={y(v) + 4} textAnchor="end">
            {v * 100}%
          </text>
        </g>
      ))}
      {ticks.map((n) => (
        <text key={n} className="ch-text" x={x(n)} y={H - 6} textAnchor={n === most ? "end" : "middle"}>
          {n.toLocaleString("en")}
        </text>
      ))}
      <path className="ch-line" d={s.shares.map((p, i) => `${i ? "L" : "M"}${x(p.n).toFixed(1)} ${y(p.share).toFixed(1)}`).join("")} />
      {s.shares.length > 0 && <circle className="ch-now" cx={x(s.shares.at(-1)!.n)} cy={y(s.shares.at(-1)!.share)} r={4} />}
    </svg>
  );
};

/** How often each total came up, with a mark where it should be. */
const Bars: React.FC<{ s: State }> = ({ s }) => {
  const faces = FACES[s.kind];
  const room = (W - 20) / faces.length;
  const share = (f: number) => (s.thrown ? (s.counts[f] ?? 0) / s.thrown : 0);
  const top = Math.max(...faces.map((f) => Math.max(chanceOf(s.kind, f), s.thrown >= 20 ? share(f) : 0))) * 1.15;
  const y = (v: number) => H - B - (Math.min(v, top) / top) * (H - B - 14);
  return (
    <svg className="ch-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`How often each came up: ${faces.map((f) => `${f}, ${percent(share(f))}`).join("; ")}`}>
      {faces.map((f, i) => {
        const at = 10 + room * i;
        const should = y(chanceOf(s.kind, f));
        return (
          <g key={f}>
            <rect className="ch-bar" x={at + room * 0.14} width={room * 0.72} y={y(share(f))} height={H - B - y(share(f))} rx={3} />
            <line className="ch-should" x1={at + room * 0.06} x2={at + room * 0.94} y1={should} y2={should} />
            <text className="ch-text" x={at + room / 2} y={H - 6} textAnchor="middle">
              {f}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

/** The newest throws. A ring marks a flip that came right after five heads. */
const Last: React.FC<{ s: State }> = ({ s }) => {
  const { kind, last } = s;
  return (
    <ol className="ch-last" aria-label="The newest throws, the last one at the end">
      {last.map((f, i) => {
        const after = kind === "coin" && i >= RUN && last.slice(i - RUN, i).every((v) => v === 1);
        return (
          <li key={s.thrown - last.length + i} className={`${kind === "coin" ? (f ? "is-heads" : "is-tails") : "is-die"}${after ? " is-after" : ""}`} title={after ? "Right after five heads" : undefined}>
            {kind === "coin" ? (f ? "H" : "T") : f}
          </li>
        );
      })}
    </ol>
  );
};

const ChanceLab: React.FC<ComponentProps> = (props) => {
  const { manifest, onStateChange, onEmitEvent } = props;
  const { state, setState, latest, does, badge } = useInstrument(props, start, act);
  const { kind, thrown, counts, after, left, note } = state;
  const busy = left > 0;
  useFrames(busy, (dt) => setState((s) => advance(s, dt)));

  useEffect(() => {
    const s = latest.current;
    onStateChange(manifest.id, {
      experiment: s.kind,
      thrown: s.thrown,
      counts: s.kind === "coin" ? { heads: s.counts[1] ?? 0, tails: s.counts[0] ?? 0 } : s.counts,
      shareOfHeads: s.kind === "coin" && s.thrown ? Number(((s.counts[1] ?? 0) / s.thrown).toFixed(4)) : null,
      afterFiveHeads: s.kind === "coin" ? s.after : null,
    });
  }, [kind, busy, busy ? 0 : thrown, latest, manifest.id, onStateChange]);

  const was = useRef(busy);
  useEffect(() => {
    if (was.current && !busy) onEmitEvent(manifest.id, "thrown", { experiment: latest.current.kind, thrown: latest.current.thrown });
    was.current = busy;
  }, [busy, latest, manifest.id, onEmitEvent]);

  const since = after.heads + after.tails;
  const verb = kind === "coin" ? "Flip" : "Throw";
  return (
    <Card
      manifest={manifest}
      badge={badge}
      note={note}
      toolbar={
        <>
          <div className="preset-row" role="group" aria-label="What to throw">
            {KINDS.map((k) => (
              <Choice key={k} on={kind === k} onClick={() => does("set_experiment", { kind: k })}>
                {KIND_NAMES[k]}
              </Choice>
            ))}
          </div>
          <button type="button" className="btn-ghost-sm" disabled={!thrown} onClick={() => does("clear_throws")}>
            Start again
          </button>
        </>
      }
      controls={
        <>
          <div className="preset-row">
            {[1, 10, 100, 1000].map((n, i) => (
              <button key={n} type="button" className={i === 0 ? "btn-primary-sm" : "btn-ghost-sm"} disabled={busy || thrown >= MOST} onClick={() => does("throw_it", { times: n })}>
                {n === 1 ? `${verb} once` : `${n.toLocaleString("en")} times`}
              </button>
            ))}
          </div>
          {kind === "coin" ? (
            <div className="readout-grid three-col kit-readouts">
              <Readout label="Flips">{thrown.toLocaleString("en")}</Readout>
              <Readout label="Heads">{thrown ? percent((counts[1] ?? 0) / thrown) : "–"}</Readout>
              <Readout label="Right after five heads" warm>
                {since ? `${after.heads} H, ${after.tails} T` : "none yet"}
              </Readout>
            </div>
          ) : (
            <p className="kit-foot">
              {thrown.toLocaleString("en")} {thrown === 1 ? "throw" : "throws"}. The marks show how often each should come up in the long run.
            </p>
          )}
        </>
      }
    >
      <Last s={state} />
      {kind === "coin" ? <Share s={state} /> : <Bars s={state} />}
    </Card>
  );
};

export default ChanceLab;
