// Geometry: points, segments, lines, polygons, circles and angles on a plane
// with equal scale. Points marked draggable can be moved, and the lengths,
// angles and areas shown update as you drag.

import React, { useMemo, useRef, useState } from "react";
import { angleDeg, dist, equalView, polygonArea, type GeometrySpec } from "../lib/shapes";
import { Axes, COLORS, W, X, Y, fmt, invX, svgPoint, type Frame } from "./visualKit";

type P = [number, number];

export const GeometryVisual: React.FC<{ spec: GeometrySpec }> = ({ spec }) => {
  const [pts, setPts] = useState<Record<string, P>>(spec.points);
  const [drag, setDrag] = useState<string | null>(null);
  const svg = useRef<SVGSVGElement | null>(null);

  const frame: Frame = useMemo(() => {
    let view = spec.view;
    if (!view) {
      const all = Object.values(spec.points);
      let x0 = Math.min(...all.map((p) => p[0]));
      let x1 = Math.max(...all.map((p) => p[0]));
      let y0 = Math.min(...all.map((p) => p[1]));
      let y1 = Math.max(...all.map((p) => p[1]));
      for (const s of spec.shapes) {
        if (s.kind !== "circle") continue;
        const c = spec.points[s.center];
        const r = s.radius ?? dist(c, spec.points[s.through!]);
        (x0 = Math.min(x0, c[0] - r)), (x1 = Math.max(x1, c[0] + r)), (y0 = Math.min(y0, c[1] - r)), (y1 = Math.max(y1, c[1] + r));
      }
      // Room to drag a point around.
      const grow = spec.draggable.length ? 0.35 : 0;
      const w = x1 - x0 || 2;
      const h = y1 - y0 || 2;
      view = equalView({ x0: x0 - w * grow, x1: x1 + w * grow, y0: y0 - h * grow, y1: y1 + h * grow });
    }
    const aspect = (view.x[1] - view.x[0]) / (view.y[1] - view.y[0]);
    const H = Math.round(Math.min(460, Math.max(220, (W - 20) / aspect)));
    return { x0: view.x[0], x1: view.x[1], y0: view.y[0], y1: view.y[1], h: H, m: { l: 10, r: 10, t: 10, b: 10 } };
  }, [spec]);

  const px = (p: P) => X(frame, p[0]);
  const py = (p: P) => Y(frame, p[1]);
  const scale = (W - frame.m.l - frame.m.r) / (frame.x1 - frame.x0);
  const world = (e: React.PointerEvent): P => {
    const q = svgPoint(svg.current!, e);
    const x = invX(frame, q.x);
    const y = frame.y1 - ((q.y - frame.m.t) / (frame.h - frame.m.t - frame.m.b)) * (frame.y1 - frame.y0);
    return [x, y];
  };
  const snap = (v: number) => Math.round(v * 20) / 20;

  const measures: string[] = [];
  const shapeEls = spec.shapes.map((s, i) => {
    const c = COLORS[i % COLORS.length];
    if (s.kind === "segment" || s.kind === "line") {
      const a = pts[s.a];
      const b = pts[s.b];
      let a2 = a;
      let b2 = b;
      if (s.kind === "line") {
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const L = (frame.x1 - frame.x0 + frame.y1 - frame.y0) * 2;
        const n = Math.hypot(dx, dy) || 1;
        a2 = [a[0] - (dx / n) * L, a[1] - (dy / n) * L];
        b2 = [a[0] + (dx / n) * L, a[1] + (dy / n) * L];
      }
      const len = dist(a, b);
      if (s.kind === "segment" && spec.measure) measures.push(`${s.label || `${s.a}${s.b}`} = ${fmt(len)}`);
      return (
        <g key={i}>
          <line className="lv-geo-line" x1={px(a2)} y1={py(a2)} x2={px(b2)} y2={py(b2)} style={{ stroke: c }} />
          {s.label && s.kind === "segment" && (
            <text className="lv-point-label" x={(px(a) + px(b)) / 2 + 6} y={(py(a) + py(b)) / 2 - 6}>
              {s.label}
            </text>
          )}
        </g>
      );
    }
    if (s.kind === "polygon") {
      const ps = s.ids.map((id) => pts[id]);
      const area = polygonArea(ps);
      if (spec.measure) measures.push(`${s.label || "area"} = ${fmt(area)}`);
      return <polygon key={i} className="lv-geo-fill" points={ps.map((p) => `${px(p)},${py(p)}`).join(" ")} style={{ stroke: c, fill: c }} />;
    }
    if (s.kind === "circle") {
      const ctr = pts[s.center];
      const r = s.radius ?? dist(ctr, pts[s.through!]);
      if (spec.measure) measures.push(`r${s.label ? ` (${s.label})` : ""} = ${fmt(r)}`);
      return <circle key={i} className="lv-geo-circle" cx={px(ctr)} cy={py(ctr)} r={Math.max(1, r * scale)} style={{ stroke: c, fill: c }} />;
    }
    // angle: a wedge at the vertex between the two rays
    const v = pts[s.vertex];
    const a = pts[s.a];
    const b = pts[s.b];
    const deg = angleDeg(a, v, b);
    if (spec.measure) measures.push(`∠${s.a}${s.vertex}${s.b} = ${deg.toFixed(1)}°`);
    const r = 26;
    const a1 = Math.atan2(-(a[1] - v[1]), a[0] - v[0]);
    const a2 = Math.atan2(-(b[1] - v[1]), b[0] - v[0]);
    let sweep = a2 - a1;
    while (sweep > Math.PI) sweep -= 2 * Math.PI;
    while (sweep < -Math.PI) sweep += 2 * Math.PI;
    const sx = px(v) + r * Math.cos(a1);
    const sy = py(v) + r * Math.sin(a1);
    const ex = px(v) + r * Math.cos(a1 + sweep);
    const ey = py(v) + r * Math.sin(a1 + sweep);
    const mid = a1 + sweep / 2;
    const right = Math.abs(deg - 90) < 0.5;
    return (
      <g key={i}>
        {right ? (
          <path className="lv-geo-angle" d={`M${px(v) + 12 * Math.cos(a1)},${py(v) + 12 * Math.sin(a1)} l${12 * Math.cos(a1 + sweep)},${12 * Math.sin(a1 + sweep)} l${-12 * Math.cos(a1)},${-12 * Math.sin(a1)}`} style={{ stroke: c }} />
        ) : (
          <path className="lv-geo-angle" d={`M${sx},${sy} A${r},${r} 0 0 ${sweep > 0 ? 1 : 0} ${ex},${ey}`} style={{ stroke: c }} />
        )}
        <text className="lv-point-label" x={px(v) + (r + 14) * Math.cos(mid) - 12} y={py(v) + (r + 14) * Math.sin(mid) + 4}>
          {s.label || `${deg.toFixed(0)}°`}
        </text>
      </g>
    );
  });

  return (
    <>
      <svg
        ref={svg}
        className="lv-svg"
        viewBox={`0 0 ${W} ${frame.h}`}
        role="img"
        aria-label={`Geometry: ${Object.keys(spec.points).join(", ")}`}
        onPointerMove={(e) => {
          if (!drag) return;
          const [x, y] = world(e);
          setPts((p) => ({ ...p, [drag]: [snap(x), snap(y)] }));
        }}
        onPointerUp={() => setDrag(null)}
        onPointerLeave={() => setDrag(null)}
      >
        {spec.view && <Axes f={frame} />}
        {shapeEls}
        {Object.entries(pts).map(([id, p]) => {
          const movable = spec.draggable.includes(id);
          return (
            <g key={id}>
              <circle
                className={movable ? "lv-geo-point is-draggable" : "lv-geo-point"}
                cx={px(p)}
                cy={py(p)}
                r={movable ? 7 : 4.5}
                onPointerDown={movable ? (e) => (e.currentTarget.setPointerCapture(e.pointerId), setDrag(id)) : undefined}
                tabIndex={movable ? 0 : undefined}
                aria-label={movable ? `Drag point ${id}` : undefined}
                onKeyDown={
                  movable
                    ? (e) => {
                        const step = (frame.x1 - frame.x0) / 40;
                        const d: Record<string, P> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
                        if (d[e.key]) {
                          e.preventDefault();
                          setPts((q) => ({ ...q, [id]: [snap(q[id][0] + d[e.key][0]), snap(q[id][1] + d[e.key][1])] }));
                        }
                      }
                    : undefined
                }
              />
              <text className="lv-point-label lv-geo-name" x={px(p) + 9} y={py(p) - 9}>
                {id}
              </text>
            </g>
          );
        })}
      </svg>
      {spec.measure && measures.length > 0 && (
        <div className="lv-readout" aria-live="polite">
          {measures.map((m) => (
            <span key={m}>{m} · </span>
          ))}
        </div>
      )}
      {spec.draggable.length > 0 && <p className="lv-note">Drag {spec.draggable.join(", ")} to change the shape.</p>}
    </>
  );
};
