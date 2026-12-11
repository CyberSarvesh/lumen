// Look inside Lumen's Relate store with the Relate CLI.
//
//   npm run inspect                 # the store in data/learner.rl
//   npm run inspect -- path/to.rl   # any other store
//
// It works on a COPY of the file, so your learner's store is never touched,
// and the app does not need to be closed. Needs the `relate` CLI on PATH:
// https://relatedb.ai/docs/get-started/install
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = resolve(process.argv[2] ?? process.env.LUMEN_STORE ?? join(root, "data", "learner.rl"));

if (!existsSync(source)) {
  console.error(`No store at ${source}. Run the app once, or \`npm run seed\`.`);
  process.exit(1);
}

const queries = [
  [
    "What the graph holds",
    "MATCH (c:Concept) RETURN c.subject AS subject, count(*) AS ideas ORDER BY subject",
  ],
  [
    "What is each unresolved mix-up holding back?",
    `MATCH (root:Concept)-[:HAS_MISCONCEPTION]->(m:Misconception {resolved: false})
     OPTIONAL MATCH (root)-[:PREREQUISITE_OF*1..4]->(b:Concept)
     RETURN root.name AS mixup_on, count(DISTINCT b) AS ideas_in_shadow`,
  ],
  [
    "Where else does Derivative show up?",
    `MATCH (d:Concept {name: 'Derivative'})-[:PREREQUISITE_OF|APPLIES_TO]->(n:Concept)
     WHERE n.subject <> d.subject
     RETURN n.subject AS subject, collect(DISTINCT n.name) AS ideas ORDER BY subject`,
  ],
  [
    "What should be shored up before Gradient Descent?",
    `MATCH path = (c:Concept)-[:PREREQUISITE_OF*1..5]->(:Concept {id: 'gradient-descent'})
     WHERE c.mastery < 0.6
     RETURN c.name AS idea, c.subject AS subject, c.mastery AS mastery, min(length(path)) AS steps_away
     ORDER BY steps_away DESC, mastery`,
  ],
];

const dir = mkdtempSync(join(tmpdir(), "lumen-inspect-"));
const copy = join(dir, "look.rl");
copyFileSync(source, copy);

console.log(`Store: ${source} (read from a copy)\n`);
try {
  for (const [title, cypher] of queries) {
    console.log(`## ${title}\n`);
    const q = cypher.replace(/\s+/g, " ").trim();
    const out = execFileSync("relate", ["query", "-d", copy, "--markdown", q], { encoding: "utf8" });
    console.log(out.trim() + "\n");
  }
} catch (e) {
  if (e.code === "ENOENT") {
    console.error("The `relate` CLI is not on your PATH. Install it from https://relatedb.ai/docs/get-started/install");
  } else {
    console.error(String(e.stderr || e.message));
  }
  process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
