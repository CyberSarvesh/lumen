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

  it("leaves a film alone when both already agree, or when it can't read it", () => {
    for (const f of [film(SPS, 0), film(SPS.slice(0, 9), 0x80), new Uint8Array(text("a webm film")), new Uint8Array()]) {
      const before = [...f];
      expect(agreeOnColour(f)).toBe(false);
      expect([...f]).toEqual(before);
    }
  });
});
