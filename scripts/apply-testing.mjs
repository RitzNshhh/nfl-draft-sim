#!/usr/bin/env node
// Loads a 2027 combine or pro day testing file and reruns the athletic score, the Ritz Algorithm,
// Modified Consensus, and the comparisons for every ranking source.
//
//   node scripts/apply-testing.mjs path/to/testing.csv [--dry-run]
//
// The testing file is a CSV with a header. Required: a player column (player, player_name, or name).
// Optional: school (or college), ht_in (or height, ht), wt_lbs (or weight, wt), forty, ten_split,
// bench, vertical, broad_jump, shuttle, cone. Heights may be inches (76) or feet-inches (6-4).
// Rows are matched to board players by name and school. Later rows for the same player replace earlier drills.
// Real testing only: blank drills stay blank, and nothing is predicted.
import { readFileSync, writeFileSync, existsSync, copyFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const input = args.find((a) => !a.startsWith("--"));
if (!input) {
  console.error("Usage: node scripts/apply-testing.mjs path/to/testing.csv [--dry-run]");
  process.exit(1);
}

function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((v) => v.trim() !== ""));
}

const plain = (v) => String(v || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const nameKey = (v) => plain(v).replace(/[^a-z0-9 ]/g, "").replace(/\b(jr|sr|ii|iii|iv|v)\b/g, " ").replace(/\s+/g, " ").trim();
const schoolKey = (v) => plain(v).replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9 ]/g, " ").replace(/\bst\b/g, "state").replace(/\s+/g, " ").trim()
  .replace(/^ole miss$/, "mississippi").replace(/^miami (fl|florida)$/, "miami");

function height(v) {
  const s = String(v || "").trim();
  if (!s) return null;
  const fi = s.match(/^(\d)\s*[-' ]\s*(\d+(?:\.\d+)?)"?$/);
  if (fi) return Number(fi[1]) * 12 + Number(fi[2]);
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}
function number(v) {
  const s = String(v ?? "").trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const COLS = {
  name: ["player", "player_name", "name"],
  school: ["school", "college"],
  heightIn: ["ht_in", "height", "ht", "height_in"],
  weightLbs: ["wt_lbs", "weight", "wt", "weight_lbs"],
  forty: ["forty", "40", "forty_yard"],
  tenSplit: ["ten_split", "10_split", "split", "ten"],
  bench: ["bench", "bench_press"],
  vertical: ["vertical", "vert", "vertical_jump"],
  broadJump: ["broad_jump", "broad", "broad jump"],
  shuttle: ["shuttle", "short_shuttle", "20_shuttle"],
  cone: ["cone", "3_cone", "three_cone", "3-cone"],
};

const table = parseCsv(readFileSync(resolve(input), "utf8").replace(/^\uFEFF/, ""));
if (table.length < 2) throw new Error("The testing file has no rows.");
const header = table[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
const colIndex = {};
for (const [key, names] of Object.entries(COLS)) {
  const i = header.findIndex((h) => names.includes(h));
  if (i >= 0) colIndex[key] = i;
}
if (colIndex.name == null) throw new Error("The testing file needs a player column (player, player_name, or name).");

const board = JSON.parse(readFileSync(join(root, "data", "board.json"), "utf8")).players;
const testingPath = join(root, "data", "current", "testing_2027.json");
const saved = existsSync(testingPath) ? JSON.parse(readFileSync(testingPath, "utf8")) : { players: {} };
const players = { ...(saved.players || {}) };
const unmatched = [], ambiguous = [];
let matched = 0;
for (const row of table.slice(1)) {
  const get = (key) => (colIndex[key] == null ? "" : row[colIndex[key]]);
  const name = get("name");
  const school = get("school");
  let hits = board.filter((p) => nameKey(p.name) === nameKey(name));
  if (school && hits.length !== 1) {
    const bySchool = hits.filter((p) => schoolKey(p.college) === schoolKey(school) || schoolKey(p.college).startsWith(schoolKey(school)) || schoolKey(school).startsWith(schoolKey(p.college)));
    if (bySchool.length) hits = bySchool;
  }
  if (hits.length === 0) { unmatched.push(school ? name + " (" + school + ")" : name); continue; }
  if (hits.length > 1) { ambiguous.push(name + ": " + hits.map((p) => p.college).join(", ")); continue; }
  const id = hits[0].id;
  const next = { ...(players[id] || {}), name: hits[0].name, college: hits[0].college };
  const h = height(get("heightIn"));
  if (h != null) next.heightIn = h;
  for (const key of ["weightLbs", "forty", "tenSplit", "vertical", "broadJump", "cone", "shuttle", "bench"]) {
    const n = number(get(key));
    if (n != null) next[key] = n;
  }
  players[id] = next;
  matched++;
}
console.log("testing: matched " + matched + " rows, " + unmatched.length + " unmatched, " + ambiguous.length + " ambiguous");
if (unmatched.length) console.log("testing: unmatched: " + unmatched.join("; "));
if (ambiguous.length) console.log("testing: ambiguous, add the school: " + ambiguous.join("; "));
if (dryRun) {
  console.log("testing: dry run, nothing written");
  process.exit(0);
}
writeFileSync(testingPath, JSON.stringify({ note: "Real 2027 combine or pro day testing loaded with scripts/apply-testing.mjs.", updatedAt: new Date().toISOString(), players }, null, 1));

function run(cmd, cmdArgs, env = {}) {
  const res = spawnSync(cmd, cmdArgs, { cwd: root, stdio: "inherit", env: { ...process.env, ...env } });
  if (res.status !== 0) throw new Error(cmd + " " + cmdArgs.join(" ") + " failed");
}
run("node", ["scripts/build-profiles.mjs"]);
const modelDir = process.env.DRAFT_MODEL_DIR || resolve(root, "..", "draft-eligibility");
if (existsSync(join(modelDir, "own_board", "data_enriched.pkl"))) {
  run("python3", [join(root, "scripts", "rerun-ranking-model.py")], { DRAFT_MODEL_DIR: modelDir });
} else {
  console.log("testing: the offline ranking model was not found (set DRAFT_MODEL_DIR). Athletic scores are updated, but the Ritz Algorithm, Modified Consensus, and comparisons were not rerun.");
}
run("node", ["scripts/build-rankings.mjs"]);
console.log("testing: done");
