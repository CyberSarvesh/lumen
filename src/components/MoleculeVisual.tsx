// A molecule as balls and sticks you can turn, with the pairs of electrons that
// aren't in a bond, and which end the electrons lean to.
import React, { useMemo, useState } from "react";
import { polarity, type MoleculeSpec } from "../lib/molecule";
import { ELEMENTS } from "../lib/smiles";
import { add, project, size, unit, type V3 } from "../lib/space";
import { useTurn } from "./turning";
import { W } from "./visualKit";

const H = 360;
/** The usual colours, near enough; the letters say it too. (Iodine is teal: violet means a mix-up here.) */
const BALL: Record<string, string> = {
  H: "#e9edf4", C: "#7d828d", N: "#5b8def", O: "#e5645a", F: "#9ad9a0", Cl: "#55b56a", Br: "#b5643c", I: "#3f9d99",
  S: "#e6c84f", P: "#e8943a", B: "#e2ab9b", Si: "#c9b08a", Xe: "#76c7d6",
};
const DARK_LETTERS = new Set(["H", "F", "S", "P", "B", "Si", "Xe"]);

/** H2O with its small numbers, and a charge raised. */
const Formula: React.FC<{ text: string }> = ({ text }) => {
  const m = text.match(/^(.*?)(?:[\s^]+(\d*[+-])|([+-]))?$/)!;
  return (
    <>
      {m[1].split(/(\d+)/).map((p, i) => (i % 2 ? <sub key={i}>{p}</sub> : p))}
      {(m[2] || m[3]) && <sup>{(m[2] || m[3]).replace("-", "−")}</sup>}
    </>
  );
};

export const MoleculeVisual: React.FC<{ spec: MoleculeSpec }> = ({ spec }) => {
  const { atoms, bonds, at, lone, centre } = spec.built;
  const { turn, handlers, reset } = useTurn({ yaw: 0.45, pitch: 0.32 });
  const lean = useMemo(() => polarity(spec.built), [spec]);
  const pairs = lone.reduce((n, l) => n + l.length, 0);
  const [showPairs, setShowPairs] = useState(atoms.length <= 8 && pairs > 0);
  const [showLean, setShowLean] = useState(false);
  const k = Math.min(78, (H / 2 - 38) / Math.max(0.6, ...at.map(size)));
  const flat = (p: V3) => {
    const s = project(p, turn);
    return { x: W / 2 + s.u * k, y: H / 2 - s.v * k, near: s.near };
  };
  const spot = at.map(flat);
  const RADIUS = (el: string) => (el === "H" ? 0.27 : 0.4);
  const ball = (el: string) => k * RADIUS(el);

  const things: { near: number; el: React.ReactNode }[] = [];
  bonds.forEach((b, i) => {
    // From the skin of one ball to the skin of the other, so no stick runs over a letter.
    const d = unit(add(at[b.b], at[b.a], -1));
    const [p, q] = [flat(add(at[b.a], d, RADIUS(atoms[b.a].el) * 0.93)), flat(add(at[b.b], d, -RADIUS(atoms[b.b].el) * 0.93))];
    const n = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const [ox, oy] = [(-(q.y - p.y) / n) * k * 0.1, ((q.x - p.x) / n) * k * 0.1];
    const lines = b.order >= 3 ? [-1.7, 0, 1.7] : b.order > 1 ? [-1, 1] : [0];
    things.push({
      near: (p.near + q.near) / 2,
      el: (
        <g key={`b${i}`} className="mo-bond" style={{ strokeWidth: Math.max(3, k * (b.order > 1 ? 0.085 : 0.12)) }}>
          {lines.map((l) => (
            // The half bond of an aromatic ring is the dashed one.
            <line key={l} x1={p.x + ox * l} y1={p.y + oy * l} x2={q.x + ox * l} y2={q.y + oy * l} strokeDasharray={b.order === 1.5 && l > 0 ? `${k * 0.1} ${k * 0.13}` : undefined} />
          ))}
        </g>
      ),
    });
  });
  atoms.forEach((a, i) => {
    const s = spot[i];
    const r = ball(a.el);
    things.push({
      near: s.near,
      el: (
        <g key={`a${i}`}>
          <circle cx={s.x} cy={s.y} r={r} className="mo-ball" style={{ fill: BALL[a.el] }} />
          <circle cx={s.x - r * 0.32} cy={s.y - r * 0.36} r={r * 0.3} className="mo-shine" />
          <text x={s.x} y={s.y} className="mo-letter" style={{ fontSize: Math.max(9, r * 0.95), fill: DARK_LETTERS.has(a.el) ? "#1d2230" : "#ffffff" }}>
            {a.el}
            {a.charge !== 0 && <tspan dy={-r * 0.4} style={{ fontSize: r * 0.75 }}>{a.charge > 0 ? "+" : "−"}</tspan>}
          </text>
        </g>
      ),
    });
    if (!showPairs) return;
    lone[i].forEach((d, j) => {
      const c = flat(add(at[i], d, 0.72));
      const n = Math.hypot(c.x - s.x, c.y - s.y) || 1;
      const [ox, oy] = [(-(c.y - s.y) / n) * k * 0.09, ((c.x - s.x) / n) * k * 0.09];
      things.push({
        near: c.near,
        el: (
          <g key={`l${i}-${j}`} className="mo-pair">
            <ellipse cx={(c.x + s.x) / 2 + (c.x - s.x) * 0.12} cy={(c.y + s.y) / 2 + (c.y - s.y) * 0.12} rx={Math.max(n * 0.62, k * 0.19)} ry={k * 0.19} transform={`rotate(${(Math.atan2(c.y - s.y, c.x - s.x) * 180) / Math.PI} ${(c.x + s.x) / 2 + (c.x - s.x) * 0.12} ${(c.y + s.y) / 2 + (c.y - s.y) * 0.12})`} />
            <circle cx={c.x + ox} cy={c.y + oy} r={Math.max(2, k * 0.045)} />
            <circle cx={c.x - ox} cy={c.y - oy} r={Math.max(2, k * 0.045)} />
          </g>
        ),
      });
    });
  });
  things.sort((a, b) => a.near - b.near);

  const kinds = [...new Set(atoms.map((a) => a.el))];
  const arrow = lean && lean.size > 0 && showLean ? [flat([0, 0, 0]), flat(add([0, 0, 0], lean.dir, (H / 2 - 22) / k))] : null;
  const about = centre
    ? `${centre.shape[0].toUpperCase()}${centre.shape.slice(1)}, with about ${centre.angles.map((a) => `${a}°`).join(" and ")} between its bonds.${
        lone[centre.atom].length ? ` ${lone[centre.atom].length === 1 ? "One pair" : `${lone[centre.atom].length} pairs`} of electrons not in a bond ${lone[centre.atom].length === 1 ? "pushes" : "push"} them out of the way.` : ""
      }`
    : "";
  const polar = !lean ? "" : lean.size === 0 ? (kinds.length > 1 ? "The pulls on the electrons cancel out, so it isn't polar." : "Both ends pull the same, so it isn't polar.") : `The electrons lean one way, so it is ${lean.size < 0.3 ? "slightly " : ""}polar.`;

  return (
    <>
      <svg className="lv-svg sf-canvas" viewBox={`0 0 ${W} ${H}`} role="application" aria-label={`${spec.name || "Molecule"}, ${spec.formula}, as balls and sticks. ${about} Use the arrow keys to turn it.`} {...handlers}>
        {things.map((t) => t.el)}
        {arrow && (
          <g className="mo-lean">
            <line x1={arrow[0].x} y1={arrow[0].y} x2={arrow[1].x} y2={arrow[1].y} />
            <circle cx={arrow[1].x} cy={arrow[1].y} r={6} />
            <text x={arrow[1].x} y={arrow[1].y - 13}>
              δ−
            </text>
          </g>
        )}
      </svg>
      <p className="mo-name">
        {spec.name && <b>{spec.name[0].toUpperCase() + spec.name.slice(1)} </b>}
        <Formula text={spec.formula} />
        <span>{kinds.map((e) => `${e} ${ELEMENTS[e].name}`).join(", ")}</span>
      </p>
      <div className="lv-sim-bar">
        <button type="button" className="btn lv-sim-btn" onClick={reset}>
          Turn it back
        </button>
        {pairs > 0 && (
          <label className="lv-check">
            <input type="checkbox" checked={showPairs} onChange={(e) => setShowPairs(e.target.checked)} /> Electrons not in a bond
          </label>
        )}
        {lean && lean.size > 0 && (
          <label className="lv-check">
            <input type="checkbox" checked={showLean} onChange={(e) => setShowLean(e.target.checked)} /> Which end they lean to
          </label>
        )}
      </div>
      {(about || polar) && (
        <p className="lv-readout">
          {about} {polar}
        </p>
      )}
      <p className="lv-note">Drag to turn it. The shape is worked out from the electron pairs, so lengths and angles are close, not exact.{spec.built.handed && " It doesn't tell cis from trans, or left-handed from right-handed."}</p>
    </>
  );
};
