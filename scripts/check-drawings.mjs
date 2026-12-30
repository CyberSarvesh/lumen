// Reads what `lumen-cli draw-check` saved, with the same reader the screen uses:
//   node scripts/check-drawings.mjs drawings.json [another.json ...]
import { readFileSync } from "node:fs";
import { createServer } from "vite";

const files = process.argv.slice(2);
if (files.length === 0) {
  console.log("Usage: node scripts/check-drawings.mjs drawings.json");
  process.exit(1);
}
// Vite only to load the TypeScript; nothing is served.
const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true } });
try {
  const { splitFences, fenceKind } = await vite.ssrLoadModule("/src/lib/fences.ts");
  const { normalize } = await vite.ssrLoadModule("/src/lib/visual.ts");
  for (const file of files) {
    const { model, made } = JSON.parse(readFileSync(file, "utf8"));
    const rows = made.map((m) => {
      if (m.failed) return { ...m, says: `not run: ${m.failed.slice(0, 90)}` };
      const drawings = splitFences(m.reply).filter((s) => s.kind === "fence" && fenceKind(s) === "drawing");
      if (drawings.length === 0) return { ...m, says: "drew nothing" };
      const read = drawings.map((d) => normalize(d.body, d.lang));
      const bad = read.find((r) => !r.ok);
      const types = read.filter((r) => r.ok).map((r) => r.spec.type);
      const suits = types.some((t) => m.kinds.includes(t));
      return { ...m, drew: true, valid: !bad, suits, says: bad ? `can't be read: ${bad.error.slice(0, 110)}` : `${types.join(", ")}${suits ? "" : ` (hoped for ${m.kinds.join(" or ")})`}` };
    });
    const ran = rows.filter((r) => !r.failed);
    const n = (f) => ran.filter(f).length;
    const mean = (f) => Math.round(ran.reduce((a, r) => a + f(r), 0) / Math.max(1, ran.length));
    console.log(`\n${model}  (${file})`);
    for (const r of rows) console.log(`  ${r.valid && r.suits ? "ok " : "-- "} ${r.id.padEnd(11)} ${r.says}`);
    console.log(`  drew ${n((r) => r.drew)} of ${ran.length}, readable first time ${n((r) => r.valid)}, the right kind ${n((r) => r.valid && r.suits)}`);
    console.log(`  on average ${(ran.reduce((a, r) => a + r.asked, 0) / Math.max(1, ran.length)).toFixed(1)} requests and ${mean((r) => r.read).toLocaleString("en")} tokens read`);
  }
} finally {
  await vite.close();
}
