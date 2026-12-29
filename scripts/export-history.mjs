import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dbPath = ["nfl_history.db", join("data", "nfl_history.db")].map((name) => join(root, name)).find((path) => existsSync(path));
const outPath = join(root, "data", "current", "prospect_snapshot.csv");

if (!dbPath) {
  console.log("history export: nfl_history.db is not present, keeping the saved prospect snapshot");
  process.exit(0);
}

const db = new DatabaseSync(dbPath, { readOnly: true });
const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name));

function columns(table) {
  if (!tables.has(table)) return [];
  return db.prepare(`PRAGMA table_info(${table})`).all().map((row) => row.name);
}

function pick(row, names) {
  for (const name of names) {
    if (row[name] != null && row[name] !== "") return row[name];
  }
  return "";
}

function rows(table) {
  if (!tables.has(table)) return [];
  return db.prepare(`SELECT * FROM ${table}`).all();
}

const prospects = rows("prospects_2027");
const weekly = rows("sim_snapshot_weekly");
const ages = rows("college_age_production");
const stats = rows("college_stats");

function keyOf(row) {
  return `${String(pick(row, ["player_name", "name", "player"])).toLowerCase()}|${String(pick(row, ["school", "college", "team"])).toLowerCase()}`;
}

const weeklyByKey = new Map(weekly.map((row) => [keyOf(row), row]));
const ageByKey = new Map(ages.map((row) => [keyOf(row), row]));
const statsByKey = new Map(stats.map((row) => [keyOf(row), row]));

const header = [
  "player_name", "school", "position", "age_at_draft", "games", "pass_yds", "pass_td", "pass_att",
  "rush_yds", "rush_td", "rush_att", "receptions", "rec_yds", "rec_td", "def_tackles", "def_sacks",
  "def_int", "def_tfl", "production_grade", "athletic_composite", "schools", "transfers", "awards",
];

const source = prospects.length ? prospects : weekly;
const lines = [header.join(",")];
for (const row of source) {
  const key = keyOf(row);
  const week = weeklyByKey.get(key) || {};
  const age = ageByKey.get(key) || {};
  const stat = statsByKey.get(key) || {};
  const merged = { ...stat, ...age, ...week, ...row };
  const values = [
    pick(merged, ["player_name", "name", "player"]),
    pick(merged, ["school", "college", "team"]),
    pick(merged, ["position", "pos"]),
    pick(merged, ["age_at_draft", "age"]),
    pick(merged, ["games", "g"]),
    pick(merged, ["pass_yds", "passing_yards"]),
    pick(merged, ["pass_td", "passing_tds"]),
    pick(merged, ["pass_att", "passing_att"]),
    pick(merged, ["rush_yds", "rushing_yards"]),
    pick(merged, ["rush_td", "rushing_tds"]),
    pick(merged, ["rush_att", "rushing_att"]),
    pick(merged, ["receptions", "rec"]),
    pick(merged, ["rec_yds", "receiving_yards"]),
    pick(merged, ["rec_td", "receiving_tds"]),
    pick(merged, ["def_tackles", "tackles"]),
    pick(merged, ["def_sacks", "sacks"]),
    pick(merged, ["def_int", "interceptions"]),
    pick(merged, ["def_tfl", "tfl"]),
    pick(merged, ["production_grade"]),
    pick(merged, ["athletic_composite", "ras_composite", "ras"]),
    pick(merged, ["schools", "school_history"]),
    pick(merged, ["transfers", "transfer_history"]),
    pick(merged, ["awards", "accolades"]),
  ].map((value) => {
    const text = String(value ?? "");
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  });
  if (values[0]) lines.push(values.join(","));
}

writeFileSync(outPath, `${lines.join("\n")}\n`);
console.log(`history export: ${lines.length - 1} prospect rows from ${tables.has("prospects_2027") ? "prospects_2027" : "sim_snapshot_weekly"}`);
console.log(`history columns: prospects ${columns("prospects_2027").join("|") || "missing"}; weekly ${columns("sim_snapshot_weekly").join("|") || "missing"}`);
