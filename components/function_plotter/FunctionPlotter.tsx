import React, { useEffect, useRef, useState, useCallback } from "react";
import { useThemeVersion } from "../themeVersion";
import { rangeFill, settles } from "../rangeFill";
import type { ComponentProps } from "../types";

/** How long the point's trail takes to fade, in ms. */
const TRAIL_MS = 1500;
const X_MIN = -3.5;
const X_MAX = 3.5;

const PRESETS = [
  { label: "x²", expr: "x^2" },
  { label: "x³ − 2x", expr: "x^3 - 2*x" },
  { label: "sin(x)", expr: "sin(x)" },
  { label: "0.4x² + 1.5", expr: "0.4*x^2 + 1.5" },
];

/** Safe math expression evaluator for single-variable functions of x. */
function compileExpr(raw: string): ((x: number) => number) | null {
  try {
    const cleaned = raw
      .trim()
      .replace(/\s+/g, "")
      .replace(/(\d)([a-zA-Z(])/g, "$1*$2")
      .replace(/\)([a-zA-Z\d(])/g, ")*$1")
      .replace(/\^/g, "**")
      .replace(/\b(sin|cos|tan|exp|log|sqrt|abs)\b/g, "Math.$1")
      .replace(/\bpi\b/gi, "Math.PI");

    if (!/^[0-9xX+\-*/().,MathPIEsincoagqrtbp\s]+$/.test(cleaned)) {
      return null;
    }
    // eslint-disable-next-line no-new-func
    const fn = new Function("x", `"use strict"; return (${cleaned});`) as (x: number) => number;
    const testVal = fn(1);
    if (typeof testVal !== "number") return null;
    return fn;
  } catch {
    return null;
  }
}

export const FunctionPlotter: React.FC<ComponentProps> = ({
  manifest,
  pendingAction,
  onActionHandled,
  onStateChange,
  onEmitEvent,
}) => {
  const themeVersion = useThemeVersion();
  const [expr, setExpr] = useState<string>("x^2");
  const [exprInput, setExprInput] = useState<string>("x^2");
  const [x0, setX0] = useState<number>(1.0);
  const [showTangent, setShowTangent] = useState<boolean>(false);
  const [highlight, setHighlight] = useState<string>("none");
  const [annotation, setAnnotation] = useState<{ text: string; anchor: string } | null>(null);
  const [tutorCursor, setTutorCursor] = useState<{ label: string; active: boolean }>({
    label: "",
    active: false,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDraggingRef = useRef(false);
  const animFrameRef = useRef<number | null>(null);
  const x0Ref = useRef(x0);
  x0Ref.current = x0;

  // The trail: where the point has been lately, fading out over TRAIL_MS.
  const trailRef = useRef<{ x: number; t: number }[]>([]);
  const [, setFrame] = useState(0);
  const fadeRef = useRef<number | null>(null);
  // The slope trace: f'(x0) at every place the point has been, which draws
  // the derivative's graph as you sweep. Kept until the function changes.
  const [traceSlope, setTraceSlope] = useState(false);
  const slopeTraceRef = useRef<Map<number, number>>(new Map());

  const fn = compileExpr(expr) ?? ((x: number) => x * x);
  const y0 = fn(x0);
  const h = 1e-4;
  const slope = (fn(x0 + h) - fn(x0 - h)) / (2 * h);

  // Record each move, and keep redrawing while the trail fades.
  useEffect(() => {
    const now = performance.now();
    const trail = trailRef.current;
    const last = trail[trail.length - 1];
    if (!last || Math.abs(last.x - x0) > 1e-6) trail.push({ x: x0, t: now });
    if (trail.length > 240) trail.splice(0, trail.length - 240);
    if (traceSlope && Number.isFinite(slope)) slopeTraceRef.current.set(Math.round(x0 * 50) / 50, slope);
    if (fadeRef.current === null) {
      const tick = () => {
        const cutoff = performance.now() - TRAIL_MS;
        const t = trailRef.current;
        while (t.length && t[0].t < cutoff) t.shift();
        setFrame((f) => f + 1);
        fadeRef.current = t.length > 1 ? requestAnimationFrame(tick) : null;
      };
      fadeRef.current = requestAnimationFrame(tick);
    }
  }, [x0, slope, traceSlope]);
  useEffect(() => () => {
    if (fadeRef.current !== null) cancelAnimationFrame(fadeRef.current);
  }, []);
  // A new function starts a fresh trace.
  useEffect(() => {
    slopeTraceRef.current.clear();
    trailRef.current = [];
    setAnnotation(null);
  }, [expr]);

  // Report live state back to harness
  useEffect(() => {
    onStateChange(manifest.id, {
      expr,
      x0: Number(x0.toFixed(3)),
      f_x0: Number(y0.toFixed(3)),
      slope_f_prime_x0: Number(slope.toFixed(3)),
      showTangent,
      highlight,
      annotation,
    });
  }, [expr, x0, y0, slope, showTangent, highlight, annotation, manifest.id, onStateChange]);

  const cancelAnimation = useCallback(() => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
  }, []);

  // Smoothly animate x0 when driven by the Tutor agent
  const animateX0To = useCallback(
    (target: number) => {
      cancelAnimation();
      const start = x0Ref.current;
      const clampedTarget = Math.max(-3.8, Math.min(3.8, target));
      const startTime = performance.now();
      const duration = 520;

      const tick = (now: number) => {
        const t = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        setX0(start + (clampedTarget - start) * eased);
        if (t < 1) {
          animFrameRef.current = requestAnimationFrame(tick);
        } else {
          animFrameRef.current = null;
        }
      };
      animFrameRef.current = requestAnimationFrame(tick);
    },
    [cancelAnimation]
  );

  // Handle agent-driven component actions
  useEffect(() => {
    if (!pendingAction || pendingAction.componentId !== manifest.id) return;
    const { action, args, id } = pendingAction;

    const showCursor = (label: string) => {
      setTutorCursor({ label, active: true });
      setTimeout(() => setTutorCursor((prev) => ({ ...prev, active: false })), 1800);
    };

    if (action === "set_expr" && typeof args.expr === "string") {
      if (compileExpr(args.expr)) {
        setExpr(args.expr);
        setExprInput(args.expr);
        showCursor(`Tutor plotted f(x) = ${args.expr}`);
      }
    } else if (action === "set_point" && typeof args.x0 === "number") {
      setAnnotation(null); // it described where the point was
      animateX0To(args.x0);
      showCursor(`Tutor moved x₀ → ${args.x0.toFixed(2)}`);
    } else if (action === "show_tangent" && typeof args.visible === "boolean") {
      setShowTangent(args.visible);
      showCursor(args.visible ? "Tutor enabled tangent line" : "Tutor hid tangent line");
    } else if (action === "highlight" && typeof args.target === "string") {
      setHighlight(args.target);
      showCursor(`Tutor highlighted ${args.target}`);
    } else if (action === "annotate" && typeof args.text === "string") {
      setAnnotation({
        text: args.text,
        anchor: typeof args.anchor === "string" ? args.anchor : "point",
      });
      showCursor("Tutor added annotation");
    }

    onActionHandled(id);
  }, [pendingAction, manifest.id, onActionHandled, animateX0To]);

  // Draw 60fps canvas plot
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const W = rect.width;
    const H = rect.height;
    const styles = getComputedStyle(document.documentElement);
    const bg = styles.getPropertyValue("--canvas-bg").trim() || "#faf8f5";
    const gridColor = styles.getPropertyValue("--canvas-grid").trim() || "rgba(120,115,105,0.14)";
    const axisColor = styles.getPropertyValue("--canvas-axis").trim() || "rgba(120,115,105,0.45)";
    const textMuted = styles.getPropertyValue("--text-faint").trim() || "#6b655c";
    const curveColor = styles.getPropertyValue("--canvas-curve").trim() || "#2563eb";
    const tangentColor = styles.getPropertyValue("--canvas-tangent").trim() || "#d97706";
    const heightColor = styles.getPropertyValue("--canvas-height").trim() || "#0d9488";

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const xMin = -4.2;
    const xMax = 4.2;
    const yMin = -3.0;
    const yMax = 6.5;

    const toPxX = (x: number) => ((x - xMin) / (xMax - xMin)) * W;
    const toPxY = (y: number) => H - ((y - yMin) / (yMax - yMin)) * H;

    // Grid
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = Math.ceil(xMin); gx <= Math.floor(xMax); gx++) {
      const px = toPxX(gx);
      ctx.moveTo(px, 0);
      ctx.lineTo(px, H);
    }
    for (let gy = Math.ceil(yMin); gy <= Math.floor(yMax); gy++) {
      const py = toPxY(gy);
      ctx.moveTo(0, py);
      ctx.lineTo(W, py);
    }
    ctx.stroke();

    // Axes
    ctx.strokeStyle = axisColor;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    const ox = toPxX(0);
    const oy = toPxY(0);
    ctx.moveTo(0, oy);
    ctx.lineTo(W, oy);
    ctx.moveTo(ox, 0);
    ctx.lineTo(ox, H);
    ctx.stroke();

    // Axis ticks
    ctx.fillStyle = textMuted;
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.textAlign = "center";
    for (let gx = -4; gx <= 4; gx++) {
      if (gx === 0) continue;
      ctx.fillText(String(gx), toPxX(gx), oy + 14);
    }
    ctx.textAlign = "right";
    for (let gy = -2; gy <= 6; gy++) {
      if (gy === 0) continue;
      ctx.fillText(String(gy), ox - 6, toPxY(gy) + 4);
    }

    // Function curve
    ctx.strokeStyle = curveColor;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    let started = false;
    const samples = 260;
    for (let i = 0; i <= samples; i++) {
      const x = xMin + (i / samples) * (xMax - xMin);
      const y = fn(x);
      if (!Number.isFinite(y) || Math.abs(y) > 40) {
        started = false;
        continue;
      }
      const px = toPxX(x);
      const py = toPxY(y);
      if (!started) {
        ctx.moveTo(px, py);
        started = true;
      } else {
        ctx.lineTo(px, py);
      }
    }
    ctx.stroke();

    // Slope trace: dots at (x, f'(x)) wherever the point has been.
    if (slopeTraceRef.current.size > 0) {
      ctx.save();
      ctx.fillStyle = tangentColor;
      for (const [sx, sy] of slopeTraceRef.current) {
        if (sy < yMin - 1 || sy > yMax + 1) continue;
        ctx.beginPath();
        ctx.arc(toPxX(sx), toPxY(sy), 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Trail: the stretch of curve the point just swept, fading with age.
    const trail = trailRef.current;
    if (trail.length > 1) {
      const now = performance.now();
      ctx.save();
      ctx.lineCap = "round";
      ctx.strokeStyle = curveColor;
      ctx.shadowColor = curveColor;
      ctx.shadowBlur = 10;
      for (let i = 1; i < trail.length; i++) {
        const a = trail[i - 1];
        const b = trail[i];
        const life = 1 - (now - b.t) / TRAIL_MS;
        if (life <= 0) continue;
        ctx.globalAlpha = 0.75 * life;
        ctx.lineWidth = 3 + 5 * life;
        ctx.beginPath();
        // Follow the curve between the two positions, not a straight chord.
        const steps = Math.max(2, Math.ceil(Math.abs(b.x - a.x) / 0.03));
        for (let k = 0; k <= steps; k++) {
          const x = a.x + ((b.x - a.x) * k) / steps;
          const y = fn(x);
          if (!Number.isFinite(y)) continue;
          if (k === 0) ctx.moveTo(toPxX(x), toPxY(y));
          else ctx.lineTo(toPxX(x), toPxY(y));
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    const px0 = toPxX(x0);
    const py0 = toPxY(y0);

    // Height dashed guide f(x0)
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = highlight === "height" ? heightColor : "rgba(13, 148, 136, 0.45)";
    ctx.lineWidth = highlight === "height" ? 2.6 : 1.4;
    ctx.beginPath();
    ctx.moveTo(px0, oy);
    ctx.lineTo(px0, py0);
    ctx.stroke();
    ctx.restore();

    // Tangent line
    if (showTangent && Number.isFinite(slope)) {
      const span = 1.9;
      const x1 = x0 - span;
      const y1 = y0 + slope * (x1 - x0);
      const x2 = x0 + span;
      const y2 = y0 + slope * (x2 - x0);

      ctx.save();
      ctx.strokeStyle = tangentColor;
      ctx.lineWidth = highlight === "tangent" || highlight === "slope" ? 3.4 : 2.3;
      ctx.beginPath();
      ctx.moveTo(toPxX(x1), toPxY(y1));
      ctx.lineTo(toPxX(x2), toPxY(y2));
      ctx.stroke();

      // Rise / Run unit triangle (Δx = 1)
      const rx1 = x0;
      const rx2 = x0 + 0.8;
      const ry2 = y0 + slope * 0.8;
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = tangentColor;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(toPxX(rx1), toPxY(y0));
      ctx.lineTo(toPxX(rx2), toPxY(y0));
      ctx.lineTo(toPxX(rx2), toPxY(ry2));
      ctx.stroke();
      ctx.restore();
    }

    // Active draggable point
    ctx.beginPath();
    ctx.arc(px0, py0, highlight === "point" ? 9 : 7, 0, Math.PI * 2);
    ctx.fillStyle = curveColor;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();

    // Annotation callout
    if (annotation) {
      const ax = annotation.anchor === "top" ? W * 0.5 : Math.min(W - 140, Math.max(120, px0 + 18));
      const ay = annotation.anchor === "top" ? 28 : Math.max(32, py0 - 28);
      ctx.font = '500 12px "Source Serif 4", Georgia, serif';
      const padX = 10;
      const tw = ctx.measureText(annotation.text).width;
      const boxW = tw + padX * 2;
      const boxH = 26;
      const bx = Math.max(12, Math.min(W - boxW - 12, ax - boxW / 2));
      const by = Math.max(10, ay - boxH / 2);

      ctx.fillStyle = "rgba(18, 18, 20, 0.9)";
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 6);
      ctx.fill();

      ctx.fillStyle = "#f8fafc";
      ctx.textAlign = "left";
      ctx.fillText(annotation.text, bx + padX, by + 17);
    }
  }, [expr, fn, x0, y0, slope, showTangent, highlight, annotation, themeVersion]);

  const handlePointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    cancelAnimation(); // User input always overrides agent animation
    const rect = canvas.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const newX = Math.max(-3.8, Math.min(3.8, -4.2 + relX * 8.4));
    setAnnotation(null);
    setX0(newX);
  };

  return (
    <div className="component-card">
      <div className="component-header">
        <div>
          <span className="subject-pill subject-maths">Maths</span>
          <h3>{manifest.title}</h3>
        </div>
        {tutorCursor.active && (
          <span className="tutor-cursor-badge">✦ {tutorCursor.label}</span>
        )}
      </div>

      <div className="component-toolbar">
        <form
          className="expr-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (compileExpr(exprInput)) {
              setExpr(exprInput);
              onEmitEvent(manifest.id, "param_changed", { expr: exprInput });
            }
          }}
        >
          <label className="mono-label">f(x) =</label>
          <input
            className="mono-input"
            value={exprInput}
            onChange={(e) => setExprInput(e.target.value)}
            aria-label="Function expression"
          />
          <button type="submit" className="btn-ghost-sm">Plot</button>
        </form>

        <div className="preset-row">
          {PRESETS.map((p) => (
            <button
              key={p.expr}
              type="button"
              className={`chip-btn ${expr === p.expr ? "active" : ""}`}
              onClick={() => {
                setExpr(p.expr);
                setExprInput(p.expr);
                onEmitEvent(manifest.id, "param_changed", { expr: p.expr });
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="canvas-wrap">
        <canvas
          ref={canvasRef}
          className="interactive-canvas"
          role="img"
          aria-label={`The curve of ${expr}. At x = ${x0.toFixed(2)} it is ${y0.toFixed(2)} high, with a slope of ${slope.toFixed(2)}. The Point slider moves along it.`}
          onPointerDown={(e) => {
            isDraggingRef.current = true;
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
            handlePointer(e);
          }}
          onPointerMove={(e) => {
            if (isDraggingRef.current) handlePointer(e);
          }}
          onPointerUp={() => {
            if (isDraggingRef.current) {
              isDraggingRef.current = false;
              onEmitEvent(manifest.id, "point_moved", {
                x0: Number(x0Ref.current.toFixed(2)),
                f_x0: Number(fn(x0Ref.current).toFixed(2)),
                slope: Number(((fn(x0Ref.current + h) - fn(x0Ref.current - h)) / (2 * h)).toFixed(2)),
              });
            }
          }}
        />
      </div>

      <div className="component-controls">
        <div className="slider-group">
          <label>
            Point <span className="mono">x₀ = {x0.toFixed(2)}</span>
          </label>
          <input
            type="range"
            min={X_MIN}
            max={X_MAX}
            step={0.05}
            aria-label="Point, x"
            value={x0}
            style={rangeFill(x0, X_MIN, X_MAX)}
            onChange={(e) => {
              cancelAnimation();
              setAnnotation(null);
              setX0(parseFloat(e.target.value));
            }}
            {...settles(() =>
              onEmitEvent(manifest.id, "point_moved", {
                x0: Number(x0.toFixed(2)),
                f_x0: Number(y0.toFixed(2)),
                slope: Number(slope.toFixed(2)),
              }))}
          />
        </div>

        <label className="toggle-control">
          <input
            type="checkbox"
            checked={showTangent}
            onChange={(e) => {
              setShowTangent(e.target.checked);
              onEmitEvent(manifest.id, "param_changed", { showTangent: e.target.checked });
            }}
          />
          <span>Show Tangent Line</span>
        </label>

        <label className="toggle-control">
          <input
            type="checkbox"
            checked={traceSlope}
            onChange={(e) => {
              setTraceSlope(e.target.checked);
              if (!e.target.checked) slopeTraceRef.current.clear();
              onEmitEvent(manifest.id, "param_changed", { traceSlope: e.target.checked });
            }}
          />
          <span>Trace the slope</span>
        </label>

        <div className="readout-grid">
          <div className={`readout-box ${highlight === "height" ? "emphasized" : ""}`}>
            <span className="readout-label">Height f(x₀)</span>
            <span className="readout-value mono">{y0.toFixed(2)}</span>
          </div>
          <div className={`readout-box warm ${highlight === "slope" || highlight === "tangent" ? "emphasized" : ""}`}>
            <span className="readout-label">Slope f&apos;(x₀)</span>
            <span className="readout-value mono">{showTangent || traceSlope ? slope.toFixed(2) : "—"}</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default FunctionPlotter;
