// The map's history as a short film, recorded from a canvas on this computer.
import type { ConceptNode } from "../types/lumen";
import { agreeOnColour } from "./filmColour";
import { dayLabel, stepMs, type Growth } from "./growth";
import { SHAPES, countLit, drawPicture, type PictureShape, type Scene } from "./skyPicture";

const OPEN_MS = 700;
const HOLD_MS = 2600;
const FLARE_MS = 700;

/** The first film format this browser can write: mp4 plays everywhere, webm is the fallback. */
export function filmType(can: (t: string) => boolean = (t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)): string | null {
  return ["video/mp4;codecs=avc1.640028", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find(can) ?? null;
}

export const filmMs = (g: Growth) => OPEN_MS + g.steps.length * stepMs(g.steps.length) + HOLD_MS;

interface FilmOptions {
  shape: PictureShape;
  subject?: string | null;
  name?: string;
  today: string;
  signal: AbortSignal;
  onProgress: (done: number) => void;
}

/** Plays the whole history once into a canvas and resolves with the film. */
export function recordFilm(canvas: HTMLCanvasElement, scene: Scene, g: Growth, o: FilmOptions): Promise<Blob> {
  const type = filmType();
  if (!type) return Promise.reject(new Error("This computer can't write a video. Save a picture instead."));
  const { w, h } = SHAPES[o.shape];
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const each = stepMs(g.steps.length);
  const total = filmMs(g);
  const shown = new Map(scene.concepts.map((c) => [c.id, g.start.get(c.id) ?? 0]));
  const target = new Map(shown);
  const flared = new Map<string, number>();
  let next = 0;
  let last = 0;

  const paint = (t: number) => {
    while (next < g.steps.length && t >= OPEN_MS + next * each) {
      const s = g.steps[next++];
      target.set(s.id, s.mastery);
      flared.set(s.id, t);
    }
    // The last beat is the map as it stands: what has faded since dims again.
    const now = t > OPEN_MS + g.steps.length * each + 500;
    if (now) for (const c of scene.concepts) target.set(c.id, c.mastery);
    const ease = 1 - Math.pow(0.86, Math.max(0, t - last) / 16.7);
    last = t;
    for (const [id, to] of target) shown.set(id, shown.get(id)! + (to - shown.get(id)!) * ease);
    const flare = new Map<string, number>();
    for (const [id, at] of flared) {
      const left = 1 - (t - at) / FLARE_MS;
      if (left > 0) flare.set(id, left * (0.35 + 0.65 * target.get(id)!));
    }
    const step = g.steps[Math.max(0, next - 1)];
    drawPicture(ctx, scene, {
      shape: o.shape,
      subject: o.subject,
      name: o.name,
      mastery: (c: ConceptNode) => shown.get(c.id) ?? c.mastery,
      // Counted from where each idea is going: an eased value never quite arrives.
      lit: countLit(target.values()),
      flare,
      caption: now || !step ? o.today : dayLabel(step.at),
    });
  };

  return new Promise((resolve, reject) => {
    paint(0);
    const stream = canvas.captureStream(30);
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 9_000_000 });
    const parts: Blob[] = [];
    let raf = 0;
    const end = () => {
      cancelAnimationFrame(raf);
      if (rec.state !== "inactive") rec.stop();
      stream.getTracks().forEach((t) => t.stop());
    };
    rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    rec.onerror = () => {
      end();
      reject(new Error("The video couldn't be recorded. Save a picture instead."));
    };
    rec.onstop = async () => {
      if (o.signal.aborted) return reject(new DOMException("Stopped", "AbortError"));
      const film = new Uint8Array(await new Blob(parts).arrayBuffer());
      if (!film.length) return reject(new Error("The video came out empty. Save a picture instead."));
      agreeOnColour(film);
      resolve(new Blob([film], { type: type.split(";")[0] }));
    };
    o.signal.addEventListener("abort", end, { once: true });
    const began = performance.now();
    const frame = (now: number) => {
      const t = Math.max(0, now - began);
      paint(t);
      o.onProgress(Math.min(1, t / total));
      if (t >= total) end();
      else raf = requestAnimationFrame(frame);
    };
    rec.start(500);
    raf = requestAnimationFrame(frame);
  });
}
