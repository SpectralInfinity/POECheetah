#!/usr/bin/env node
// Advice review (docs/advice-review/README.md): runs every test build in
// docs/test-builds/ through the engine (src-tauri/pob-engine/examples/advice.rs),
// turns the result into the advice the app gives (src/core/adviceReview.ts) and
// writes the review sheet docs/advice-review/<date>.md. Grades live in
// docs/advice-review/grades.json; advice graded "bad" that is still given is listed
// at the end, and `--check` makes that an error.
//
// Usage: scripts/fetch-pob.sh once, then
//   npm run advice-review [-- --check] [-- build-name ...]
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createServer } from "vite";

const root = resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const check = args.includes("--check");
const only = args.filter((a) => !a.startsWith("--"));
const buildsDir = join(root, "docs/test-builds");
const reviewDir = join(root, "docs/advice-review");
const work = join(root, ".advice-review");
mkdirSync(work, { recursive: true });

if (!["pob", "pob2"].every((dir) => existsSync(join(root, "src-tauri", dir, "VERSION")))) {
  console.error("Path of Building isn't downloaded yet: run scripts/fetch-pob.sh first.");
  process.exit(1);
}

// The app's own TypeScript, loaded through Vite so imports resolve as in the app.
const vite = await createServer({ root, server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
const review = await vite.ssrLoadModule("/src/core/adviceReview.ts");
const { gameOf } = await vite.ssrLoadModule("/src/core/game.ts");
const codes = await vite.ssrLoadModule("/src/core/buildCode.ts");
const compare = await vite.ssrLoadModule("/src/core/compare.ts");

console.log("Building the engine example (first time takes a minute)…");
execFileSync("cargo", ["build", "--release", "--quiet", "--example", "advice"], { cwd: join(root, "src-tauri/pob-engine"), stdio: "inherit" });
const engine = join(root, "src-tauri/target/release/examples/advice");

const names = readdirSync(buildsDir)
  .filter((f) => f.endsWith(".txt"))
  .map((f) => f.replace(/\.txt$/, ""))
  .filter((n) => only.length === 0 || only.includes(n));
const items = [];
for (const name of names) {
  // As the app calculates it with no choice saved: the tier as saved, the main skill pinned.
  const xml = compare.applyChoice(await codes.decodeBuildCode(readFileSync(join(buildsDir, `${name}.txt`), "utf8").trim()));
  writeFileSync(join(work, `${name}.xml`), xml);
  const started = Date.now();
  execFileSync(engine, [join(work, `${name}.xml`), join(work, `${name}.json`)], { stdio: ["ignore", "ignore", "ignore"] });
  const dump = JSON.parse(readFileSync(join(work, `${name}.json`), "utf8"));
  const level = dump.conservative?.passives?.level ?? codes.readBuildSummary?.(xml)?.level ?? 100;
  const mine = review.reviewItems(name, dump, level, gameOf(xml));
  items.push(...mine);
  console.log(`${name}: ${mine.length} pieces of advice (${Math.round((Date.now() - started) / 1000)} s)`);
}

// Grades: grades.json, plus anything the owner wrote into a sheet since (newest wins).
// Collected back into grades.json, so a grade survives when its sheet is replaced.
const gradesFile = join(reviewDir, "grades.json");
mkdirSync(reviewDir, { recursive: true });
const grades = existsSync(gradesFile) ? JSON.parse(readFileSync(gradesFile, "utf8")) : {};
const sheets = readdirSync(reviewDir).filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort();
for (const f of sheets) Object.assign(grades, review.parseGrades(readFileSync(join(reviewDir, f), "utf8")));
const sorted = Object.fromEntries(Object.keys(grades).sort().map((k) => [k, grades[k]]));
writeFileSync(gradesFile, `${JSON.stringify(sorted, null, 1)}\n`);
const { stillBad, ungraded, gone } = review.checkGrades(items, grades);
const [pob, pob2] = ["pob", "pob2"].map((dir) => readFileSync(join(root, "src-tauri", dir, "VERSION"), "utf8").trim());
const app = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
const date = new Date().toISOString().slice(0, 10);
const header = [
  `# Advice review, ${date}`,
  "",
  `POE Cheetah ${app}, Path of Building ${pob} (PoE1) and ${pob2} (PoE2). ${items.length} pieces of advice for ${names.length} test builds;` +
    ` ${items.length - ungraded.length} graded, ${stillBad.length} graded bad and still given.`,
  "Grade them as described in `README.md` (next to this file).",
].join("\n");
let sheet = review.renderReview(items, grades, header);
if (stillBad.length > 0) {
  sheet += `\n## Still given, though graded bad\n\n${stillBad.map(({ item, grade }) => `- \`${item.id}\`: ${grade.note ?? ""}`).join("\n")}\n`;
}
if (gone.length > 0) {
  sheet += `\n## Graded before, not given any more\n\n${gone.map((id) => `- \`${id}\`: was ${grades[id].verdict}`).join("\n")}\n`;
}
const out = join(reviewDir, `${date}.md`);
writeFileSync(out, sheet);
writeFileSync(join(work, "items.json"), JSON.stringify(items, null, 1));
console.log(`Wrote ${out}: ${items.length} items, ${ungraded.length} not graded, ${stillBad.length} graded bad and still given.`);
await vite.close();
if (check && stillBad.length > 0) process.exit(1);
