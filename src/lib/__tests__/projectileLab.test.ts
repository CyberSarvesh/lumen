import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { act, asReplayed, at, flight, start } from "../../../components/projectile_lab/model";
import { Scene } from "../../../components/projectile_lab/drawing/Scene";
import { manifest } from "../../../components/projectile_lab/manifest";

const shot = (o: Partial<{ speed: number; angle: number; height: number; g: number }> = {}) => ({ speed: 20, angle: 45, height: 0, g: 9.81, ...o });

describe("projectile lab: the physics", () => {
  it("matches the textbook range, peak and time from level ground", () => {
    const f = flight(shot());
    expect(f.range).toBeCloseTo((20 * 20) / 9.81, 6);
    expect(f.peak).toBeCloseTo((20 * Math.SQRT1_2) ** 2 / (2 * 9.81), 6);
    expect(f.time).toBeCloseTo((2 * 20 * Math.SQRT1_2) / 9.81, 6);
  });

  it("gives the same range for complementary angles", () => {
    expect(flight(shot({ angle: 30 })).range).toBeCloseTo(flight(shot({ angle: 60 })).range, 6);
  });

  it("launches from a height", () => {
    // Flat off a 20 m cliff: falls for sqrt(2h/g).
    const f = flight(shot({ angle: 0, height: 20 }));
    expect(f.time).toBeCloseTo(Math.sqrt(40 / 9.81), 6);
    expect(f.peak).toBe(20);
  });

  it("has only sideways speed at the top, and stops at the ground", () => {
    const f = flight(shot());
    expect(at(shot(), f.tPeak).vy).toBeCloseTo(0, 6);
    const end = at(shot(), f.time + 5);
    expect(end.y).toBeCloseTo(0, 6);
    expect(end.x).toBeCloseTo(f.range, 6);
  });
});

describe("projectile lab: what the tutor and learner can do", () => {
  it("changes the launch, keeps it in range and rewinds", () => {
    const s = act({ ...start(), t: 1, playing: true }, "set_launch", { speed: 999, angle: -5 });
    expect(s.shot).toMatchObject({ speed: 40, angle: 0 });
    expect(s).toMatchObject({ t: 0, playing: false });
  });

  it("sets gravity by number or by place", () => {
    expect(act(start(), "set_gravity", { g: "moon" }).shot.g).toBe(1.62);
    expect(act(start(), "set_gravity", { g: 3.71 }).shot.g).toBe(3.71);
  });

  it("launches, pauses and jumps to a moment", () => {
    let s = act(start(), "launch", {});
    expect(s).toMatchObject({ t: 0, playing: true });
    s = act(s, "seek", { time: 1 });
    expect(s).toMatchObject({ t: 1, playing: false });
    expect(act(s, "seek", { time: 500 }).t).toBeCloseTo(flight(s.shot).time, 6);
  });

  it("keeps a shot to compare against, and drops it", () => {
    let s = act(start(), "compare", {});
    s = act(s, "set_launch", { angle: 60 });
    expect(s.ghost?.angle).toBe(45);
    expect(act(s, "clear_comparison", {}).ghost).toBeNull();
  });

  it("shows a reopened launch already landed", () => {
    const s = act(start(), asReplayed("launch"), {});
    expect(s.playing).toBe(false);
    expect(s.t).toBeCloseTo(flight(s.shot).time, 6);
  });

  it("ignores nonsense", () => {
    const s = start();
    expect(act(s, "set_launch", { speed: "fast" })).toBe(s);
    expect(act(s, "set_gravity", { g: "narnia" })).toBe(s);
    expect(act(s, "explode", {})).toBe(s);
  });

  it("draws the path, the ball and the comparison", () => {
    const one = renderToStaticMarkup(createElement(Scene, { state: start() }));
    expect(one).toContain("mx-path");
    expect(one).toContain("mx-ball");
    expect(one).not.toContain("mx-ghost");
    expect(renderToStaticMarkup(createElement(Scene, { state: act(start(), "compare", {}) }))).toContain("mx-ghost");
    // Straight up has no width at all; the drawing must still hold numbers.
    expect(renderToStaticMarkup(createElement(Scene, { state: act(start(), "set_launch", { angle: 90 }) }))).not.toContain("NaN");
  });

  it("offers the tutor only actions the instrument knows", () => {
    expect(Object.keys(manifest.actions).sort()).toEqual(["annotate", "clear_comparison", "compare", "launch", "pause", "seek", "set_gravity", "set_launch"]);
    expect(manifest.subject).toBe("physics");
  });
});
