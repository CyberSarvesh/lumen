// Turning a 3D drawing: drag it, or use the arrow keys. On a phone a drag up or
// down still scrolls the page, so there are buttons for looking from above.
import React, { useRef, useState } from "react";
import type { Turn } from "../lib/space";

const STEP = Math.PI / 24;
const UP = Math.PI / 2;

export function useTurn(start: Turn) {
  const [turn, setTurn] = useState(start);
  const from = useRef<{ x: number; y: number } | null>(null);
  const by = (yaw: number, pitch: number) => setTurn((t) => ({ yaw: t.yaw + yaw, pitch: Math.max(-UP, Math.min(UP, t.pitch + pitch)) }));
  const stop = () => {
    from.current = null;
  };
  const handlers: React.HTMLAttributes<Element> = {
    tabIndex: 0,
    onPointerDown: (e) => {
      from.current = { x: e.clientX, y: e.clientY };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e) => {
      if (!from.current) return;
      const [dx, dy] = [e.clientX - from.current.x, e.clientY - from.current.y];
      from.current = { x: e.clientX, y: e.clientY };
      by(-dx * 0.011, dy * 0.011);
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onKeyDown: (e) => {
      const d = ({ ArrowLeft: [STEP, 0], ArrowRight: [-STEP, 0], ArrowUp: [0, STEP], ArrowDown: [0, -STEP] } as Record<string, [number, number]>)[e.key];
      if (!d) return;
      e.preventDefault();
      by(...d);
    },
  };
  return { turn, handlers, look: setTurn, reset: () => setTurn(start) };
}
