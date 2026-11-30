#!/usr/bin/env node
// Usage: node scripts/check-migration-conflicts.mjs <git-ref>
// Compares this tree's migrations/ with another branch's and reports (1) number collisions with different content,
// (2) tables created by both, (3) columns added to the same table by both. Read-only; never changes anything.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
const ref = process.argv[2];
if (!ref) { console.error("usage: check-migration-conflicts.mjs <git-ref>"); process.exit(2); }
const git = (...a) => execFileSync("git", a, { encoding: "utf8" });
const mine = Object.fromEntries(readdirSync("migrations").filter((f) => f.endsWith(".sql")).map((f) => [f, readFileSync(`migrations/${f}`, "utf8")]));
const theirs = Object.fromEntries(git("ls-tree", "--name-only", ref, "migrations/").split("\n").filter((f) => f.endsWith(".sql")).map((f) => [f.replace("migrations/", ""), git("show", `${ref}:${f}`)]));
const scan = (sql) => ({
  tables: [...sql.matchAll(/CREATE TABLE\s+(?:IF NOT EXISTS\s+)?(\w+)/gi)].map((m) => m[1].toLowerCase()),
  columns: [...sql.matchAll(/ALTER TABLE\s+(\w+)\s+ADD COLUMN\s+(\w+)/gi)].map((m) => `${m[1].toLowerCase()}.${m[2].toLowerCase()}`),
});
const num = (f) => f.slice(0, 4);
const out = [];
for (const f of Object.keys(theirs)) {
  const same = Object.keys(mine).find((g) => num(g) === num(f));
  if (same && mine[same] !== theirs[f]) out.push(`NUMBER COLLISION ${num(f)}: ours ${same} vs theirs ${f}`);
  if (!same) out.push(`only on ${ref}: ${f} (number ${num(f)} free here)`);
}
const mineAll = Object.values(mine).map(scan), theirsOnly = Object.entries(theirs).filter(([f, s]) => mine[f] !== s).map(([, s]) => scan(s));
for (const kind of ["tables", "columns"]) {
  const a = new Set(mineAll.flatMap((x) => x[kind]));
  for (const t of theirsOnly.flatMap((x) => x[kind])) if (a.has(t)) out.push(`DUPLICATE ${kind.slice(0, -1)} ${t}: created by both`);
}
console.log(out.join("\n") || "no conflicts"); process.exit(out.some((l) => /COLLISION|DUPLICATE/.test(l)) ? 1 : 0);
