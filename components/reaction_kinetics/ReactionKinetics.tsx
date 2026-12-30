import React, { useCallback, useEffect, useRef, useState } from "react";
import katex from "katex";
import "katex/contrib/mhchem";
import { useThemeVersion } from "../themeVersion";
import { rangeFill, settles } from "../rangeFill";
import type { ComponentProps } from "../types";
import {
  advance,
  atEquilibrium,
  equilibriumConstant,
  equilibriumMix,
  halfLife,
  rates,
  T_MAX,
  T_MIN,
  type Conditions,
  type Mix,
} from "./model";

const WINDOW = 60; // seconds of reaction the graph shows
const SPEED = 5; // reaction seconds per real second
const SUBSTEP = 0.02; // integration step, s
const SAMPLE = 0.1; // graph resolution, s
const PER_MOLAR = 36; // particles drawn per mol/L
const MAX_PARTICLES = 150;
const A0_MIN = 0.4;
const A0_MAX = 2.0;

interface Sample {
  t: number;
  a: number;
  b: number;
}
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  isB: boolean;
  /** 1 just after it changed, fading to 0. */
  flash: number;
}

const tex = (s: string) => katex.renderToString(s, { throwOnError: false });
/** Rounding noise (a net rate of 1e-16 at balance) reads as 0. */
const fmt = (v: number) => (Math.abs(v) < 5e-5 ? "0" : Math.abs(v) >= 10 ? v.toFixed(1) : Math.abs(v) >= 0.1 ? v.toFixed(2) : v.toPrecision(2));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function newParticle(isB = false): Particle {
  const ang = Math.random() * Math.PI * 2;
  return {
    x: 0.05 + Math.random() * 0.9,
    y: 0.05 + Math.random() * 0.9,
    vx: Math.cos(ang),
    vy: Math.sin(ang),
    isB,
    flash: 0,
  };
}

export const ReactionKinetics: React.FC<ComponentProps> = ({
  manifest,
  pendingAction,
  onActionHandled,
  onStateChange,
  onEmitEvent,
}) => {
  const themeVersion = useThemeVersion();
  const [T, setT] = useState(300);
  const [catalyst, setCatalyst] = useState(false);
  const [reversible, setReversible] = useState(true);
  const [a0, setA0] = useState(1.0);
  const [playing, setPlaying] = useState(false);
  const [annotation, setAnnotation] = useState<string | null>(null);
  const [tutorCursor, setTutorCursor] = useState<{ label: string; active: boolean }>({ label: "", active: false });
  const [, setFrame] = useState(0);

  const cond: Conditions = { T, catalyst, reversible };
  const condRef = useRef(cond);
  condRef.current = cond;
  const playingRef = useRef(playing);
  playingRef.current = playing;

  const sim = useRef({
    t: 0,
    mix: { a: 1, b: 0 } as Mix,
    history: [{ t: 0, a: 1, b: 0 }] as Sample[],
    ghost: null as Sample[] | null,
    lastSample: 0,
    settled: false,
  });
  const particles = useRef<Particle[]>([]);
  const boxRef = useRef<HTMLCanvasElement | null>(null);
  const graphRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const visible = useRef(true);
  const lastReport = useRef(0);

  // ------------------------------------------------------------ particles

  /** Match the particles to the mixture: count to the total, colour to [B]. */
  const syncParticles = useCallback(() => {
    const { a, b } = sim.current.mix;
    const ps = particles.current;
    const n = clamp(Math.round(PER_MOLAR * (a + b)), 6, MAX_PARTICLES);
    while (ps.length < n) ps.push(newParticle(false));
    while (ps.length > n) ps.pop();
    const wantB = Math.round((n * b) / Math.max(a + b, 1e-9));
    let haveB = ps.reduce((k, p) => k + (p.isB ? 1 : 0), 0);
    let guard = 0;
    while (haveB !== wantB && guard++ < 400) {
      const p = ps[Math.floor(Math.random() * ps.length)];
      if (haveB < wantB && !p.isB) {
        p.isB = true;
        p.flash = 1;
        haveB++;
      } else if (haveB > wantB && p.isB) {
        p.isB = false;
        p.flash = 1;
        haveB--;
      }
    }
  }, []);

  /**
   * At equilibrium the counts stand still while the reaction doesn't: as many
   * turn back as turn over. Swap that many, so the balance is seen to be busy.
   */
  const owed = useRef(0); // whole swaps still to make, and the fraction left over
  const churn = (dt: number) => {
    owed.current += rates(sim.current.mix, condRef.current).reverse * PER_MOLAR * dt * SPEED;
    while (owed.current >= 1) {
      owed.current -= 1;
      const pick = (isB: boolean) => {
        const of = particles.current.filter((p) => p.isB === isB);
        return of[Math.floor(Math.random() * of.length)];
      };
      const [a, b] = [pick(false), pick(true)];
      if (!a || !b) return;
      [a.isB, b.isB] = [true, false];
      a.flash = b.flash = 1;
    }
  };

  const moveParticles = (dt: number) => {
    // Hotter particles move faster: speed goes as the square root of T.
    const speed = 0.16 * Math.sqrt(condRef.current.T / 300);
    for (const p of particles.current) {
      p.x += p.vx * speed * dt;
      p.y += p.vy * speed * dt;
      if (p.x < 0.03 || p.x > 0.97) {
        p.vx = -p.vx;
        p.x = clamp(p.x, 0.03, 0.97);
      }
      if (p.y < 0.03 || p.y > 0.97) {
        p.vy = -p.vy;
        p.y = clamp(p.y, 0.03, 0.97);
      }
      p.flash = Math.max(0, p.flash - dt * 1.6);
    }
  };

  // ------------------------------------------------------------ the run

  const restart = useCallback(
    (start: number) => {
      const s = sim.current;
      if (s.history.length > 2) s.ghost = s.history;
      s.t = 0;
      s.mix = { a: start, b: 0 };
      s.history = [{ t: 0, a: start, b: 0 }];
      s.lastSample = 0;
      s.settled = false;
      particles.current = [];
      syncParticles();
      setFrame((f) => f + 1);
    },
    [syncParticles]
  );

  const addA = useCallback(
    (amount: number) => {
      const s = sim.current;
      const add = clamp(amount, 0.05, 1.0);
      s.mix = { a: s.mix.a + add, b: s.mix.b };
      s.history.push({ t: s.t, a: s.mix.a, b: s.mix.b });
      s.settled = false;
      syncParticles();
      setFrame((f) => f + 1);
      onEmitEvent(manifest.id, "reactant_added", { amount: add, time: Number(s.t.toFixed(1)), A: Number(s.mix.a.toFixed(3)) });
    },
    [manifest.id, onEmitEvent, syncParticles]
  );

  /** Advance the reaction by `real` seconds of wall time. */
  const stepSim = (real: number) => {
    const s = sim.current;
    let left = real * SPEED;
    while (left > 1e-9 && s.t < WINDOW) {
      const h = Math.min(SUBSTEP, left, WINDOW - s.t);
      s.mix = advance(s.mix, condRef.current, h);
      s.t += h;
      left -= h;
      if (s.t - s.lastSample >= SAMPLE - 1e-9) {
        s.history.push({ t: s.t, a: s.mix.a, b: s.mix.b });
        s.lastSample = s.t;
      }
    }
    if (!s.settled && s.t > 0.5 && atEquilibrium(s.mix, condRef.current)) {
      s.settled = true;
      onEmitEvent(manifest.id, "reached_equilibrium", {
        time: Number(s.t.toFixed(1)),
        A: Number(s.mix.a.toFixed(3)),
        B: Number(s.mix.b.toFixed(3)),
        temperature: condRef.current.T,
        catalyst: condRef.current.catalyst,
      });
    }
    if (s.t >= WINDOW) {
      setPlaying(false);
      onEmitEvent(manifest.id, "run_finished", { A: Number(s.mix.a.toFixed(3)), B: Number(s.mix.b.toFixed(3)) });
    }
  };

  // ------------------------------------------------------------ drawing

  const draw = useCallback(() => {
    const styles = getComputedStyle(document.documentElement);
    const v = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;
    const bg = v("--canvas-bg", "#0e0e0f");
    const grid = v("--canvas-grid", "rgba(236,230,220,0.06)");
    const axis = v("--canvas-axis", "rgba(236,230,220,0.32)");
    const faint = v("--text-faint", "#6b655c");
    const colA = v("--canvas-curve", "#9fb4ff");
    const colB = v("--canvas-height", "#6fd3c1");
    const colRate = v("--canvas-tangent", "#f08c3c");
    const c = condRef.current;
    const s = sim.current;

    const prep = (canvas: HTMLCanvasElement | null) => {
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      const dpr = window.devicePixelRatio || 1;
      const w = Math.round(rect.width * dpr);
      const h = Math.round(rect.height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, rect.width, rect.height);
      return { ctx, W: rect.width, H: rect.height };
    };

    // The box of particles.
    const box = prep(boxRef.current);
    if (box) {
      const { ctx, W, H } = box;
      const pad = 10;
      ctx.strokeStyle = axis;
      ctx.lineWidth = 1;
      ctx.strokeRect(pad + 0.5, pad + 0.5, W - 2 * pad - 1, H - 2 * pad - 1);
      const bw = W - 2 * pad;
      const bh = H - 2 * pad;
      for (const p of particles.current) {
        const x = pad + p.x * bw;
        const y = pad + p.y * bh;
        if (p.flash > 0) {
          ctx.globalAlpha = p.flash * 0.8;
          ctx.strokeStyle = colRate;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(x, y, 4.5 + (1 - p.flash) * 9, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        ctx.fillStyle = p.isB ? colB : colA;
        ctx.beginPath();
        ctx.arc(x, y, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.font = '11px "JetBrains Mono", monospace';
      // The labels sit on a patch of the background, so no particle covers or joins them.
      const conditions = `${c.T} K${c.catalyst ? " · catalyst" : ""}`;
      const patch = (x: number, y: number, w: number) => {
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.roundRect(x, y, w, 20, 5);
        ctx.fill();
      };
      const cw = ctx.measureText(conditions).width;
      patch(pad + 5, pad + 5, 72);
      patch(W - pad - 14 - cw, H - pad - 22, cw + 12);
      ctx.textAlign = "left";
      const legend = (x: number, col: string, label: string) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(x, pad + 15, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = faint;
        ctx.fillText(label, x + 8, pad + 19);
      };
      legend(pad + 14, colA, "A");
      legend(pad + 46, colB, "B");
      ctx.textAlign = "right";
      ctx.fillStyle = faint;
      ctx.fillText(conditions, W - pad - 8, H - pad - 8);
    }

    // The concentration graph.
    const g = prep(graphRef.current);
    if (g) {
      const { ctx, W, H } = g;
      const m = { l: 40, r: 14, t: 16, b: 26 };
      const pw = W - m.l - m.r;
      const ph = H - m.t - m.b;
      let top = 0;
      for (const p of s.history) top = Math.max(top, p.a + p.b);
      for (const p of s.ghost ?? []) top = Math.max(top, p.a + p.b);
      const yMax = Math.max(1, Math.ceil((top * 1.08) / 0.5) * 0.5);
      const X = (t: number) => m.l + (t / WINDOW) * pw;
      const Y = (y: number) => m.t + ph - (y / yMax) * ph;

      ctx.strokeStyle = grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let t = 0; t <= WINDOW; t += 10) {
        ctx.moveTo(X(t), m.t);
        ctx.lineTo(X(t), m.t + ph);
      }
      for (let y = 0; y <= yMax + 1e-9; y += 0.5) {
        ctx.moveTo(m.l, Y(y));
        ctx.lineTo(m.l + pw, Y(y));
      }
      ctx.stroke();
      ctx.strokeStyle = axis;
      ctx.beginPath();
      ctx.moveTo(m.l, m.t);
      ctx.lineTo(m.l, m.t + ph);
      ctx.lineTo(m.l + pw, m.t + ph);
      ctx.stroke();
      ctx.fillStyle = faint;
      ctx.font = '10.5px "JetBrains Mono", monospace';
      ctx.textAlign = "center";
      for (let t = 0; t <= WINDOW; t += 10) ctx.fillText(t === WINDOW ? `${t} s` : String(t), X(t), m.t + ph + 15);
      ctx.textAlign = "right";
      for (let y = 0; y <= yMax + 1e-9; y += 0.5) ctx.fillText(y.toFixed(1), m.l - 6, Y(y) + 3.5);
      ctx.textAlign = "left";
      ctx.fillText("mol/L", m.l + 6, m.t + 9);

      // Where it is heading: the equilibrium for the mixture as it is now.
      const eq = equilibriumMix(s.mix, c);
      ctx.save();
      ctx.setLineDash([2, 4]);
      ctx.lineWidth = 1.2;
      for (const [y, col] of [
        [eq.a, colA],
        [eq.b, colB],
      ] as const) {
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.moveTo(m.l, Y(y));
        ctx.lineTo(m.l + pw, Y(y));
        ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle = faint;
      ctx.textAlign = "right";
      ctx.fillText("equilibrium", m.l + pw - 2, Y(Math.max(eq.a, eq.b)) - 5);

      const curve = (pts: Sample[], key: "a" | "b", col: string, width: number, dash: number[], alpha: number) => {
        if (pts.length < 2) return;
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = width;
        ctx.globalAlpha = alpha;
        ctx.setLineDash(dash);
        ctx.lineJoin = "round";
        ctx.beginPath();
        pts.forEach((p, i) => (i === 0 ? ctx.moveTo(X(p.t), Y(p[key])) : ctx.lineTo(X(p.t), Y(p[key]))));
        ctx.stroke();
        ctx.restore();
      };
      // The last run, faint, to compare against.
      if (s.ghost) {
        curve(s.ghost, "a", colA, 1.4, [4, 4], 0.4);
        curve(s.ghost, "b", colB, 1.4, [4, 4], 0.4);
      }
      const live = [...s.history, { t: s.t, a: s.mix.a, b: s.mix.b }];
      curve(live, "a", colA, 2.4, [], 1);
      curve(live, "b", colB, 2.4, [], 1);

      // The rate is the slope of [A]: draw the tangent at the present moment.
      const net = rates(s.mix, c).net;
      const span = 7;
      const t1 = Math.max(0, s.t - span);
      const t2 = Math.min(WINDOW, s.t + span);
      ctx.save();
      ctx.strokeStyle = colRate;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(X(t1), Y(s.mix.a - net * (t1 - s.t)));
      ctx.lineTo(X(t2), Y(s.mix.a - net * (t2 - s.t)));
      ctx.stroke();
      ctx.restore();

      for (const [y, col] of [
        [s.mix.a, colA],
        [s.mix.b, colB],
      ] as const) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(X(s.t), Y(y), 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = bg;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Label the slope beside the point.
      const label = `rate = −d[A]/dt = ${fmt(net)} mol/(L·s)`;
      ctx.font = '11px "JetBrains Mono", monospace';
      const tw = ctx.measureText(label).width;
      const lx = clamp(X(s.t) + 12, m.l + 4, m.l + pw - tw - 4);
      const ly = clamp(Y(s.mix.a) - 12, m.t + 24, m.t + ph - 8);
      ctx.fillStyle = colRate;
      ctx.textAlign = "left";
      ctx.fillText(label, lx, ly);

      if (annotation) {
        ctx.font = '500 12.5px "Source Serif 4", Georgia, serif';
        const w = Math.min(pw - 16, ctx.measureText(annotation).width + 22);
        ctx.fillStyle = "rgba(18, 18, 20, 0.9)";
        ctx.beginPath();
        ctx.roundRect(m.l + 8, m.t + 14, w, 28, 7);
        ctx.fill();
        ctx.fillStyle = "#f8fafc";
        ctx.fillText(annotation, m.l + 19, m.t + 32, w - 20);
      }
    }
  }, [annotation]);

  // One loop: the particles always drift (so it never looks frozen), and the
  // reaction advances while running. It sleeps while scrolled out of view.
  const drawRef = useRef(draw);
  drawRef.current = draw;
  useEffect(() => {
    syncParticles();
    let id = 0;
    let last = performance.now();
    const tick = (now: number) => {
      // Slow frames catch up (up to 0.25 s), so the reaction keeps its pace on
      // a busy machine; a longer gap means the tab was away, so don't jump.
      const gap = (now - last) / 1000;
      last = now;
      if (visible.current) {
        if (playingRef.current) {
          stepSim(Math.min(0.25, gap));
          syncParticles();
          setFrame((f) => f + 1);
        }
        // The graph ends, but a balanced mixture carries on.
        if (playingRef.current || (sim.current.settled && sim.current.t >= WINDOW)) churn(Math.min(0.25, gap));
        moveParticles(Math.min(0.05, gap));
        drawRef.current();
        if (now - lastReport.current > 1000) {
          lastReport.current = now;
          report();
        }
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    const io = new IntersectionObserver(([e]) => (visible.current = e.isIntersecting));
    if (wrapRef.current) io.observe(wrapRef.current);
    return () => {
      cancelAnimationFrame(id);
      io.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    draw();
  }, [draw, themeVersion, T, catalyst, reversible]);

  // ------------------------------------------------------------ the tutor

  const report = () => {
    const s = sim.current;
    const c = condRef.current;
    const r = rates(s.mix, c);
    const K = equilibriumConstant(c);
    onStateChange(manifest.id, {
      temperature: c.T,
      catalyst: c.catalyst,
      reversible: c.reversible,
      startConcentration: a0Ref.current,
      time: Number(s.t.toFixed(1)),
      A: Number(s.mix.a.toFixed(3)),
      B: Number(s.mix.b.toFixed(3)),
      rateForward: Number(r.forward.toPrecision(3)),
      rateReverse: Number(r.reverse.toPrecision(3)),
      K: isFinite(K) ? Number(K.toPrecision(3)) : "infinite (one-way)",
      Q: s.mix.a > 0 ? Number((s.mix.b / s.mix.a).toPrecision(3)) : "infinite",
      halfLifeSeconds: Number(halfLife(c).toPrecision(3)),
      atEquilibrium: atEquilibrium(s.mix, c),
      running: playingRef.current,
    });
  };
  const a0Ref = useRef(a0);
  a0Ref.current = a0;
  useEffect(() => {
    report();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [T, catalyst, reversible, a0, playing]);

  useEffect(() => {
    if (!pendingAction || pendingAction.componentId !== manifest.id) return;
    const { action, args, id } = pendingAction;
    const say = (label: string) => {
      setTutorCursor({ label, active: true });
      setTimeout(() => setTutorCursor((p) => ({ ...p, active: false })), 1800);
    };
    if (action === "set_temperature" && typeof args.kelvin === "number") {
      const k = Math.round(clamp(args.kelvin, T_MIN, T_MAX) / 5) * 5;
      setT(k);
      say(`Tutor set ${k} K`);
    } else if (action === "set_catalyst" && typeof args.on === "boolean") {
      setCatalyst(args.on);
      say(args.on ? "Tutor added a catalyst" : "Tutor removed the catalyst");
    } else if (action === "set_reversible" && typeof args.on === "boolean") {
      setReversible(args.on);
      say(args.on ? "Tutor let B turn back into A" : "Tutor made it one-way");
    } else if (action === "set_start" && typeof args.concentration === "number") {
      const v = Math.round(clamp(args.concentration, A0_MIN, A0_MAX) * 10) / 10;
      setA0(v);
      setPlaying(false);
      restart(v);
      say(`Tutor restarted with [A] = ${v} mol/L`);
    } else if (action === "run") {
      if (sim.current.t >= WINDOW) restart(a0Ref.current);
      setPlaying(true);
      say("Tutor started the reaction");
    } else if (action === "pause") {
      setPlaying(false);
      say("Tutor paused");
    } else if (action === "reset") {
      setPlaying(false);
      restart(a0Ref.current);
      say("Tutor reset the run");
    } else if (action === "add_reactant") {
      const amt = typeof args.amount === "number" ? args.amount : 0.5;
      addA(amt);
      say(`Tutor added ${fmt(clamp(amt, 0.05, 1))} mol/L of A`);
    } else if (action === "annotate" && typeof args.text === "string") {
      setAnnotation(args.text);
      say("Tutor added a note");
    }
    onActionHandled(id);
  }, [pendingAction, manifest.id, onActionHandled, restart, addA]);

  // ------------------------------------------------------------ view

  const s = sim.current;
  const r = rates(s.mix, cond);
  const K = equilibriumConstant(cond);
  const Q = s.mix.a > 0 ? s.mix.b / s.mix.a : Infinity;
  const settled = atEquilibrium(s.mix, cond);
  const finished = s.t >= WINDOW;
  const changed = (what: Record<string, unknown>) => onEmitEvent(manifest.id, "param_changed", what);

  return (
    <div className="component-card rx" ref={wrapRef}>
      <div className="component-header">
        <div>
          <span className="subject-pill subject-chemistry">Chemistry</span>
          <h3>{manifest.title}</h3>
        </div>
        {tutorCursor.active && <span className="tutor-cursor-badge">✦ {tutorCursor.label}</span>}
      </div>

      <div className="component-toolbar">
        <p className="rx-equation">
          <span dangerouslySetInnerHTML={{ __html: tex(reversible ? "\\ce{A <=> B}" : "\\ce{A -> B}") }} />
          <span className="rx-dh" dangerouslySetInnerHTML={{ __html: tex("\\Delta H = \\pu{-6 kJ mol-1}") }} />
        </p>
        <div className="preset-row">
          <button
            type="button"
            className="btn-primary-sm"
            onClick={() => {
              if (finished) restart(a0);
              setPlaying((p) => !p);
            }}
          >
            {playing ? "Pause" : finished ? "Run again" : s.t > 0 ? "Resume" : "Run"}
          </button>
          <button
            type="button"
            className="btn-ghost-sm"
            onClick={() => {
              setPlaying(false);
              restart(a0);
            }}
          >
            Reset
          </button>
          <button type="button" className="chip-btn" onClick={() => addA(0.5)} disabled={finished} title="Add 0.5 mol/L of A to the mixture now">
            + Add A
          </button>
        </div>
      </div>

      <div className="rx-stage">
        <canvas ref={boxRef} className="interactive-canvas rx-box" role="img" aria-label="Particles of A and B in the flask" />
        <canvas ref={graphRef} className="interactive-canvas rx-graph" role="img" aria-label="Concentration of A and B over time, with the rate as the slope" />
      </div>

      <div className="component-controls">
        <div className="slider-group">
          <label>
            Temperature <span className="mono">{T} K · t½ {fmt(halfLife(cond))} s</span>
          </label>
          <input
            type="range"
            min={T_MIN}
            max={T_MAX}
            step={5}
            value={T}
            style={rangeFill(T, T_MIN, T_MAX)}
            onChange={(e) => setT(parseFloat(e.target.value))}
            {...settles(() => changed({ temperature: condRef.current.T }))}
            aria-label="Temperature in kelvin"
          />
        </div>
        <div className="slider-group">
          <label>
            Starting [A] <span className="mono">{a0.toFixed(1)} mol/L</span>
          </label>
          <input
            type="range"
            min={A0_MIN}
            max={A0_MAX}
            step={0.1}
            value={a0}
            style={rangeFill(a0, A0_MIN, A0_MAX)}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              setA0(v);
              setPlaying(false);
              restart(v);
            }}
            {...settles(() => changed({ startConcentration: a0Ref.current }))}
            aria-label="Starting concentration of A"
          />
        </div>

        <label className="toggle-control">
          <input
            type="checkbox"
            checked={catalyst}
            onChange={(e) => {
              setCatalyst(e.target.checked);
              changed({ catalyst: e.target.checked });
            }}
          />
          <span>Catalyst</span>
        </label>
        <label className="toggle-control">
          <input
            type="checkbox"
            checked={reversible}
            onChange={(e) => {
              setReversible(e.target.checked);
              changed({ reversible: e.target.checked });
            }}
          />
          <span>B can turn back into A</span>
        </label>

        <div className="readout-grid rx-readouts">
          <div className="readout-box">
            <span className="readout-label">[A]</span>
            <span className="readout-value mono">{s.mix.a.toFixed(3)}</span>
          </div>
          <div className="readout-box">
            <span className="readout-label">[B]</span>
            <span className="readout-value mono">{s.mix.b.toFixed(3)}</span>
          </div>
          <div className="readout-box warm">
            <span className="readout-label">Rate → / ←</span>
            <span className="readout-value mono rx-small">
              {fmt(r.forward)} / {fmt(r.reverse)}
            </span>
          </div>
          <div className={`readout-box ${settled ? "emphasized" : ""}`}>
            <span className="readout-label">{settled ? (reversible ? "At equilibrium" : "Complete") : "Q = [B]/[A] → K"}</span>
            <span className="readout-value mono rx-small">
              {isFinite(Q) ? fmt(Q) : "∞"} → {isFinite(K) ? fmt(K) : "∞"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ReactionKinetics;
