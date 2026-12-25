// An mp4 names its colours twice: in the container (`colr`) and in the H.264
// header (the SPS inside `avcC`). Windows' encoder is handed full-range colour
// and says so in the first but not in the second, so players that believe the
// second show the film too dark and too harsh. This copies the first onto the
// second, and leaves anything it doesn't recognise alone.

const find = (b: Uint8Array, name: string, end = Math.min(b.length, 65536)) => {
  for (let i = 0; i + 4 <= end; i++) if ([...name].every((c, k) => b[i + k] === c.charCodeAt(0))) return i + 4;
  return -1;
};

/** Edits the film in place; true when its header was changed. */
export function agreeOnColour(film: Uint8Array): boolean {
  const colr = find(film, "colr");
  const avcC = find(film, "avcC");
  if (colr < 0 || avcC < 0 || find(film.subarray(colr, colr + 4), "nclx") < 0) return false;
  const said = { primaries: film[colr + 5], transfer: film[colr + 7], matrix: film[colr + 9], full: film[colr + 10] >> 7 };

  // The header's bytes, without the 3s put in to keep start codes out.
  const from = avcC + 8;
  const size = (film[avcC + 6] << 8) | film[avcC + 7];
  const plain = () => {
    const where: number[] = [];
    for (let i = from, zeros = 0; i < from + size; i++) {
      if (zeros >= 2 && film[i] === 3) {
        zeros = 0;
        continue;
      }
      if (zeros >= 2 && film[i] < 3) return null; // reads as the start of something else
      where.push(i);
      zeros = film[i] === 0 ? zeros + 1 : 0;
    }
    return where;
  };
  const at = plain();
  if (!at) return false;
  let p = 8;
  const bit = () => {
    if (p >= at.length * 8) throw new RangeError("header ended early");
    const v = (film[at[p >> 3]] >> (7 - (p & 7))) & 1;
    p++;
    return v;
  };
  const bits = (n: number) => {
    let v = 0;
    while (n--) v = v * 2 + bit();
    return v;
  };
  const ue = () => {
    let n = 0;
    while (!bit()) n++;
    return 2 ** n - 1 + bits(n);
  };
  const put = (v: number, n: number) => {
    for (; n--; p++) {
      const mask = 1 << (7 - (p & 7));
      if ((v >> n) & 1) film[at[p >> 3]] |= mask;
      else film[at[p >> 3]] &= ~mask;
    }
  };

  try {
    const profile = bits(8);
    bits(16);
    ue();
    if ([100, 110, 122, 244].includes(profile)) {
      if (ue() === 3) bit();
      ue();
      ue();
      bit();
      if (bit()) return false; // its own scaling tables
    }
    ue();
    const order = ue();
    if (order === 0) ue();
    else if (order === 1) return false;
    ue();
    bit();
    ue();
    ue();
    if (!bit()) bit();
    bit();
    if (bit()) for (let i = 0; i < 4; i++) ue();
    if (!bit()) return false; // no colour section at all
    if (bit() && bits(8) === 255) bits(32);
    if (bit()) bit();
    if (!bit()) return false;
    bits(3);
    if (bit() === said.full) return false;
    // New colours can leave one of those 3s where none belongs. Then change
    // only the range, which is what shows; if even that won't fit, nothing.
    const flag = p - 1;
    const before = film.slice(from, from + size);
    for (const colours of [true, false]) {
      p = flag;
      put(said.full, 1);
      if (bit() && colours) {
        put(said.primaries, 8);
        put(said.transfer, 8);
        put(said.matrix, 8);
      }
      const now = plain();
      if (now?.length === at.length && now.every((x, i) => x === at[i])) return true;
      film.set(before, from);
    }
    return false;
  } catch {
    return false;
  }
}
