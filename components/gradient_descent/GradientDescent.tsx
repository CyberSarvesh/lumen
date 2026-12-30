import React, { useEffect, useRef, useState, useCallback } from "react";
import { useThemeVersion } from "../themeVersion";
import { rangeFill, settles } from "../rangeFill";
import type { ComponentProps } from "../types";

type Mode = "1d" | "2d";
type Surface = "quadratic" | "nonconvex";

function loss1D(x: number, surface: Surface): number {
  if (surface === "nonconvex") {
    return 0.18 * x * x * x * x - 1.1 * x * x + 0.35 * x + 2.5;
  }
  return x * x;
}

function grad1D(x: number, surface: Surface): number {
  if (surface === "nonconvex") {
    return 0.72 * x * x * x - 2.2 * x + 0.35;
  }
  return 2 * x;
}

function loss2D(x: number, y: number, surface: Surface): number {
  if (surface === "nonconvex") {
    return 0.25 * (x * x + y * y) + 0.9 * Math.sin(1.4 * x) * Math.cos(1.4 * y) + 1.2;
  }
  return 0.6 * x * x + 2.2 * y * y;
}

function grad2D(x: number, y: number, surface: Surface): [number, number] {
  if (surface === "nonconvex") {
    const gx = 0.5 * x + 0.9 * 1.4 * Math.cos(1.4 * x) * Math.cos(1.4 * y);
    const gy = 0.5 * y - 0.9 * 1.4 * Math.sin(1.4 * x) * Math.sin(1.4 * y);
    return [gx, gy];
  }
  return [1.2 * x, 4.4 * y];
}

export const GradientDescent: React.FC<ComponentProps> = ({
  manifest,
  pendingAction,
  onActionHandled,
  onStateChange,
  onEmitEvent,
}) => {
  const themeVersion = useThemeVersion();
  const [mode, setMode] = useState<Mode>("1d");
  const [surface, setSurface] = useState<Surface>("quadratic");
  const [lr, setLr] = useState<number>(0.15);
  const [startPos, setStartPos] = useState<[number, number]>([2.5, 1.4]);
  const [trail, setTrail] = useState<[number, number][]>([[2.5, 1.4]]);
  const [playing, setPlaying] = useState<boolean>(false);
  const [annotation, setAnnotation] = useState<string | null>(null);
  const [tutorCursor, setTutorCursor] = useState<{ label: string; active: boolean }>({
    label: "",
    active: false,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const current = trail[trail.length - 1] ?? startPos;
  const currentLoss =
    mode === "1d"
      ? loss1D(current[0], surface)
      : loss2D(current[0], current[1], surface);
  const currentGrad: [number, number] =
    mode === "1d"
      ? [grad1D(current[0], surface), 0]
      : grad2D(current[0], current[1], surface);

  const takeStep = useCallback(() => {
    setTrail((prev) => {
      const last = prev[prev.length - 1] ?? startPos;
      if (mode === "1d") {
        const g = grad1D(last[0], surface);
        const nextX = Math.max(-5.5, Math.min(5.5, last[0] - lr * g));
        return [...prev.slice(-60), [nextX, last[1]]];
      } else {
        const [gx, gy] = grad2D(last[0], last[1], surface);
        const nx = Math.max(-3.8, Math.min(3.8, last[0] - lr * gx));
        const ny = Math.max(-3.8, Math.min(3.8, last[1] - lr * gy));
        return [...prev.slice(-60), [nx, ny]];
      }
    });
  }, [mode, surface, lr, startPos]);

  /** Steps the tutor asked for that haven't been taken yet. */
  const toCome = useRef<number[]>([]);
  const stopSteps = useCallback(() => {
    toCome.current.forEach((t) => window.clearTimeout(t));
    toCome.current = [];
  }, []);
  useEffect(() => stopSteps, [stopSteps]);

  // Auto-play loop
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      takeStep();
    }, 260);
    return () => window.clearInterval(id);
  }, [playing, takeStep]);

  // Report live state to harness
  useEffect(() => {
    onStateChange(manifest.id, {
      mode,
      surface,
      learningRate: lr,
      theta: mode === "1d" ? Number(current[0].toFixed(3)) : [Number(current[0].toFixed(3)), Number(current[1].toFixed(3))],
      loss: Number(currentLoss.toFixed(4)),
      gradient: mode === "1d" ? Number(currentGrad[0].toFixed(3)) : [Number(currentGrad[0].toFixed(3)), Number(currentGrad[1].toFixed(3))],
      stepCount: trail.length - 1,
    });
  }, [mode, surface, lr, current, currentLoss, currentGrad, trail.length, manifest.id, onStateChange]);

  // Handle Tutor agent actions
  useEffect(() => {
    if (!pendingAction || pendingAction.componentId !== manifest.id) return;
    const { action, args, id } = pendingAction;

    const showCursor = (label: string) => {
      setTutorCursor({ label, active: true });
      setTimeout(() => setTutorCursor((p) => ({ ...p, active: false })), 1800);
    };

    // Steps still to come belong to what was there before.
    if (["set_mode", "set_surface", "set_start", "reset"].includes(action)) stopSteps();

    if (action === "set_mode" && (args.mode === "1d" || args.mode === "2d")) {
      setPlaying(false);
      setMode(args.mode);
      setTrail([startPos]);
      showCursor(`Tutor switched to ${args.mode.toUpperCase()} surface`);
    } else if (
      action === "set_surface" &&
      (args.surface === "quadratic" || args.surface === "nonconvex")
    ) {
      setPlaying(false);
      setSurface(args.surface);
      setTrail([startPos]);
      showCursor(`Tutor loaded ${args.surface} loss`);
    } else if (action === "set_learning_rate" && typeof args.lr === "number") {
      const clamped = Math.max(0.01, Math.min(1.2, args.lr));
      setLr(clamped);
      showCursor(`Tutor set η = ${clamped.toFixed(2)}`);
    } else if (action === "set_start" && typeof args.x === "number") {
      const ny = typeof args.y === "number" ? args.y : 1.4;
      setPlaying(false);
      setStartPos([args.x, ny]);
      setTrail([[args.x, ny]]);
      showCursor(`Tutor placed θ₀ = ${args.x.toFixed(2)}`);
    } else if (action === "step") {
      const count = Math.max(1, Math.min(15, Number(args.count ?? 1)));
      for (let i = 0; i < count; i++) {
        // A reopened lesson shows where they ended.
        if (pendingAction.replay) takeStep();
        else toCome.current.push(window.setTimeout(() => takeStep(), i * 240));
      }
      showCursor(`Tutor ran ${count} gradient step${count > 1 ? "s" : ""}`);
    } else if (action === "reset") {
      setPlaying(false);
      setTrail([startPos]);
      showCursor("Tutor reset trajectory");
    } else if (action === "annotate" && typeof args.text === "string") {
      setAnnotation(args.text);
      showCursor("Tutor added note");
    }

    onActionHandled(id);
  }, [pendingAction, manifest.id, onActionHandled, startPos, takeStep]);

  // 60fps Canvas Render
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
    const primary = styles.getPropertyValue("--canvas-curve").trim() || "#2563eb";
    const warm = styles.getPropertyValue("--canvas-tangent").trim() || "#d97706";
    const teal = styles.getPropertyValue("--canvas-height").trim() || "#0d9488";

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    if (mode === "1d") {
      const xMin = -3.8;
      const xMax = 3.8;
      const yMin = -0.6;
      const yMax = 10.0;
      const toX = (x: number) => ((x - xMin) / (xMax - xMin)) * W;
      const toY = (y: number) => H - ((y - yMin) / (yMax - yMin)) * H;

      // Grid
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = -3; gx <= 3; gx++) {
        ctx.moveTo(toX(gx), 0);
        ctx.lineTo(toX(gx), H);
      }
      for (let gy = 0; gy <= 9; gy += 2) {
        ctx.moveTo(0, toY(gy));
        ctx.lineTo(W, toY(gy));
      }
      ctx.stroke();

      // Axis
      ctx.strokeStyle = axisColor;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, toY(0));
      ctx.lineTo(W, toY(0));
      ctx.moveTo(toX(0), 0);
      ctx.lineTo(toX(0), H);
      ctx.stroke();

      // Loss curve
      ctx.strokeStyle = primary;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let i = 0; i <= 240; i++) {
        const x = xMin + (i / 240) * (xMax - xMin);
        const y = loss1D(x, surface);
        if (i === 0) ctx.moveTo(toX(x), toY(y));
        else ctx.lineTo(toX(x), toY(y));
      }
      ctx.stroke();

      // Trajectory steps
      for (let i = 0; i < trail.length - 1; i++) {
        const [ax] = trail[i];
        const [bx] = trail[i + 1];
        ctx.strokeStyle = "rgba(217, 119, 6, 0.55)";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(toX(ax), toY(loss1D(ax, surface)));
        ctx.lineTo(toX(bx), toY(loss1D(bx, surface)));
        ctx.stroke();

        ctx.fillStyle = "rgba(217, 119, 6, 0.45)";
        ctx.beginPath();
        ctx.arc(toX(ax), toY(loss1D(ax, surface)), 3.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Tangent slope line at current θ (explicit visual bridge from Function Plotter!)
      const cx = current[0];
      const cy = loss1D(cx, surface);
      const g = grad1D(cx, surface);
      ctx.save();
      ctx.strokeStyle = warm;
      ctx.lineWidth = 2.0;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(toX(cx - 1.0), toY(cy - g));
      ctx.lineTo(toX(cx + 1.0), toY(cy + g));
      ctx.stroke();
      ctx.restore();

      // Negative gradient step arrow (-η * g)
      const nextX = Math.max(xMin, Math.min(xMax, cx - lr * g));
      ctx.strokeStyle = teal;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(toX(cx), toY(cy));
      ctx.lineTo(toX(nextX), toY(cy));
      ctx.stroke();

      // Current ball
      ctx.beginPath();
      ctx.arc(toX(cx), toY(cy), 8, 0, Math.PI * 2);
      ctx.fillStyle = warm;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
    } else {
      // 2D Contour Surface
      const range = 3.2;
      const toX = (x: number) => ((x + range) / (2 * range)) * W;
      const toY = (y: number) => H - ((y + range) / (2 * range)) * H;

      // Soft heatmap grid
      const cols = 48;
      const rows = 36;
      const cw = W / cols;
      const ch = H / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = -range + ((c + 0.5) / cols) * 2 * range;
          const y = range - ((r + 0.5) / rows) * 2 * range;
          const v = loss2D(x, y, surface);
          const norm = Math.min(1, Math.max(0, v / 12));
          const hue = 215 - norm * 165;
          ctx.fillStyle = `hsla(${hue}, 62%, 52%, 0.24)`;
          ctx.fillRect(c * cw, r * ch, cw + 0.5, ch + 0.5);
        }
      }

      // Contour lines for any surface (marching squares), packed closer near
      // the bottom so the valleys and the local minima read as rings.
      {
        const gx = 96;
        const gy = 72;
        const vals: number[] = new Array((gx + 1) * (gy + 1));
        let lo = Infinity;
        let hi = -Infinity;
        for (let j = 0; j <= gy; j++)
          for (let i = 0; i <= gx; i++) {
            const v = loss2D(-range + (i / gx) * 2 * range, range - (j / gy) * 2 * range, surface);
            vals[j * (gx + 1) + i] = v;
            if (v < lo) lo = v;
            if (v > hi) hi = v;
          }
        const at = (i: number, j: number) => vals[j * (gx + 1) + i];
        const sx = W / gx;
        const sy = H / gy;
        // Light lines on the night card, dark ones in daylight: cream on a pale
        // card all but vanished.
        const day = document.documentElement.getAttribute("data-theme") === "day";
        ctx.strokeStyle = day ? "rgba(40, 46, 70, 0.38)" : "rgba(232, 222, 200, 0.4)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        const N = 10;
        for (let n = 1; n <= N; n++) {
          const level = lo + (hi - lo) * 0.7 * (n / N) ** 2;
          for (let j = 0; j < gy; j++)
            for (let i = 0; i < gx; i++) {
              const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
              const pts: [number, number][] = [];
              const edge = (v1: number, v2: number, x1: number, y1: number, x2: number, y2: number) => {
                if ((v1 < level) !== (v2 < level)) {
                  const t = (level - v1) / (v2 - v1);
                  pts.push([(x1 + (x2 - x1) * t) * sx, (y1 + (y2 - y1) * t) * sy]);
                }
              };
              edge(a, b, i, j, i + 1, j);
              edge(b, c, i + 1, j, i + 1, j + 1);
              edge(c, d, i + 1, j + 1, i, j + 1);
              edge(d, a, i, j + 1, i, j);
              for (let k = 0; k + 1 < pts.length; k += 2) {
                ctx.moveTo(pts[k][0], pts[k][1]);
                ctx.lineTo(pts[k + 1][0], pts[k + 1][1]);
              }
            }
        }
        ctx.stroke();
      }

      // Trajectory path
      if (trail.length > 1) {
        ctx.strokeStyle = warm;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        trail.forEach(([tx, ty], idx) => {
          if (idx === 0) ctx.moveTo(toX(tx), toY(ty));
          else ctx.lineTo(toX(tx), toY(ty));
        });
        ctx.stroke();
      }

      // Current point
      ctx.beginPath();
      ctx.arc(toX(current[0]), toY(current[1]), 8, 0, Math.PI * 2);
      ctx.fillStyle = warm;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
    }

    if (annotation) {
      ctx.font = '500 12px "Source Serif 4", Georgia, serif';
      const tw = ctx.measureText(annotation).width;
      const boxW = Math.min(W - 24, tw + 22);
      ctx.fillStyle = "rgba(18, 18, 20, 0.9)";
      ctx.beginPath();
      ctx.roundRect(12, 12, boxW, 28, 6);
      ctx.fill();
      ctx.fillStyle = "#f8fafc";
      ctx.fillText(annotation, 22, 30, boxW - 20);
    }
  }, [mode, surface, lr, trail, current, annotation, themeVersion]);

  return (
    <div className="component-card">
      <div className="component-header">
        <div>
          <span className="subject-pill subject-ai">AI / ML</span>
          <h3>{manifest.title}</h3>
        </div>
        {tutorCursor.active && (
          <span className="tutor-cursor-badge">✦ {tutorCursor.label}</span>
        )}
      </div>

      <div className="component-toolbar">
        <div className="preset-row">
          <button
            type="button"
            className={`chip-btn ${mode === "1d" ? "active" : ""}`}
            onClick={() => {
              setPlaying(false);
              setMode("1d");
              setTrail([startPos]);
              onEmitEvent(manifest.id, "param_changed", { mode: "1d" });
            }}
          >
            1D Loss Curve
          </button>
          <button
            type="button"
            className={`chip-btn ${mode === "2d" ? "active" : ""}`}
            onClick={() => {
              setPlaying(false);
              setMode("2d");
              setTrail([startPos]);
              onEmitEvent(manifest.id, "param_changed", { mode: "2d" });
            }}
          >
            2D Contours
          </button>
          <button
            type="button"
            className={`chip-btn ${surface === "quadratic" ? "active" : ""}`}
            onClick={() => {
              setPlaying(false);
              setSurface("quadratic");
              setTrail([startPos]);
            }}
          >
            Convex Bowl
          </button>
          <button
            type="button"
            className={`chip-btn ${surface === "nonconvex" ? "active" : ""}`}
            onClick={() => {
              setPlaying(false);
              setSurface("nonconvex");
              setTrail([startPos]);
            }}
          >
            Local Minima
          </button>
        </div>

        <div className="preset-row">
          <button
            type="button"
            className="btn-primary-sm"
            onClick={() => {
              takeStep();
              onEmitEvent(manifest.id, "step_taken", {
                step: trail.length,
                lr,
                theta: current,
                loss: Number(currentLoss.toFixed(3)),
              });
            }}
          >
            Step
          </button>
          <button
            type="button"
            className="btn-ghost-sm"
            onClick={() => setPlaying((p) => !p)}
          >
            {playing ? "Pause" : "Run"}
          </button>
          <button
            type="button"
            className="btn-ghost-sm"
            onClick={() => {
              setPlaying(false);
              setTrail([startPos]);
              onEmitEvent(manifest.id, "reset", { startPos });
            }}
          >
            Reset
          </button>
        </div>
      </div>

      <div className="canvas-wrap">
        <canvas
          ref={canvasRef}
          className="interactive-canvas"
          role="application"
          tabIndex={0}
          aria-label={`The ball is at ${mode === "1d" ? current[0].toFixed(2) : `${current[0].toFixed(2)}, ${current[1].toFixed(2)}`}, with a loss of ${currentLoss.toFixed(2)}. Use the arrow keys to put it somewhere else.`}
          onKeyDown={(e) => {
            const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
            if (!by || (mode === "1d" && by[0] === 0)) return;
            e.preventDefault();
            setPlaying(false);
            const edge = mode === "1d" ? 3.8 : 3.2;
            const move = (v: number, d: number) => Math.max(-edge, Math.min(edge, v + d * 0.1));
            const to: [number, number] = [move(current[0], by[0]), mode === "1d" ? startPos[1] : move(current[1], by[1])];
            setStartPos(to);
            setTrail([to]);
          }}
          onClick={(e) => {
            const canvas = canvasRef.current;
            if (!canvas) return;
            setPlaying(false);
            const rect = canvas.getBoundingClientRect();
            const rx = (e.clientX - rect.left) / rect.width;
            const ry = (e.clientY - rect.top) / rect.height;
            if (mode === "1d") {
              const x = -3.8 + rx * 7.6;
              setStartPos([x, startPos[1]]);
              setTrail([[x, startPos[1]]]);
            } else {
              const x = -3.2 + rx * 6.4;
              const y = 3.2 - ry * 6.4;
              setStartPos([x, y]);
              setTrail([[x, y]]);
            }
          }}
        />
      </div>

      <div className="component-controls">
        <div className="slider-group">
          <label>
            Learning Rate <span className="mono">η = {lr.toFixed(2)}</span>
          </label>
          <input
            type="range"
            min={0.02}
            max={1.15}
            step={0.01}
            aria-label="Learning rate"
            value={lr}
            style={rangeFill(lr, 0.02, 1.15)}
            onChange={(e) => setLr(parseFloat(e.target.value))}
            {...settles(() =>
              onEmitEvent(manifest.id, "param_changed", { learningRate: lr }))}
          />
        </div>

        <div className="readout-grid three-col">
          <div className="readout-box">
            <span className="readout-label">Step</span>
            <span className="readout-value mono">{trail.length - 1}</span>
          </div>
          <div className="readout-box">
            <span className="readout-label">Loss L(θ)</span>
            <span className="readout-value mono">{currentLoss.toFixed(3)}</span>
          </div>
          <div className="readout-box warm">
            <span className="readout-label">Gradient ∇L</span>
            <span className="readout-value mono">
              {mode === "1d"
                ? currentGrad[0].toFixed(2)
                : `[${currentGrad[0].toFixed(1)}, ${currentGrad[1].toFixed(1)}]`}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default GradientDescent;
