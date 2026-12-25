import { describe, expect, it } from "vitest";
import { agreeOnColour } from "../filmColour";

const hex = (s: string) => s.split(" ").map((x) => parseInt(x, 16));
const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
/** The header Windows' encoder wrote for a real film of the map. */
const SPS = hex("67 64 04 28 ac d1 40 44 02 af 96 6f fc 00 04 00 05 08 00 00 12 00 00 03 00 02 00 00 03 00 79 1e 11 08 cb");
const film = (sps: number[], range: number) =>
  new Uint8Array([
    ...text("....avcC"), 1, 0x64, 4, 0x28, 0xff, 0xe1, 0, sps.length, ...sps,
    ...text("....colrnclx"), 0, 1, 0, 13, 0, 1, range,
  ]);
const header = (f: Uint8Array) => [...f.slice(16, 16 + SPS.length)];

describe("the film's two colour labels", () => {
  it("copies the container's full range and colours into the H.264 header, and nothing else", () => {
    const f = film(SPS, 0x80);
    expect(agreeOnColour(f)).toBe(true);
    const want = [...SPS];
    want.splice(17, 4, 0x18, 0x08, 0x68, 0x0a);
    expect(header(f)).toEqual(want);
    expect(agreeOnColour(f)).toBe(false);
  });

  it("keeps the header readable wherever the colours fall in a byte", () => {
    const ue = (n: number) => (n + 1).toString(2).padStart(2 * (n + 1).toString(2).length - 1, "0");
    const byte = (n: number) => n.toString(2).padStart(8, "0");
    const pack = (bits: string) => {
      const out: number[] = [0x67];
      const full = bits + "1";
      for (let i = 0; i < full.length; i += 8) {
        const b = parseInt(full.slice(i, i + 8).padEnd(8, "0"), 2);
        if (b <= 3 && out.at(-1) === 0 && out.at(-2) === 0) out.push(3);
        out.push(b);
      }
      return out;
    };
    const unpack = (sps: number[]) => {
      const out: number[] = [];
      for (const b of sps) {
        if (b === 3 && out.at(-1) === 0 && out.at(-2) === 0) out.push(-1);
        else out.push(b);
      }
      return out.filter((b) => b >= 0).slice(1).map(byte).join("");
    };
    let escaped = 0;
    for (const width of [15, 31, 63, 127])
      for (const overscan of ["0", "11"]) {
        const start = byte(66) + byte(0) + byte(40) + ue(0) + ue(0) + ue(2) + ue(1) + "0" + ue(width) + ue(84) + "110" + "1" + "0" + overscan + "1" + "101";
        const tail = "0110100111000101";
        const sps = pack(start + "01" + byte(0) + byte(0) + byte(2) + tail);
        if (sps.join().includes("0,0,3")) escaped++;
        const f = film(sps, 0x80);
        expect(agreeOnColour(f)).toBe(true);
        const read = unpack([...f.slice(16, 16 + sps.length)]);
        expect(read.startsWith(start + "11")).toBe(true);
        expect(read.slice(start.length + 26)).toBe(unpack(sps).slice(start.length + 26));
        expect(["000000010000110100000001", "000000000000000000000010"]).toContain(read.slice(start.length + 2, start.length + 26));
      }
    expect(escaped).toBeGreaterThan(0);
  });

  it("leaves a film alone when both already agree, or when it can't read it", () => {
    for (const f of [film(SPS, 0), film(SPS.slice(0, 9), 0x80), new Uint8Array(text("a webm film")), new Uint8Array()]) {
      const before = [...f];
      expect(agreeOnColour(f)).toBe(false);
      expect([...f]).toEqual(before);
    }
  });
});
