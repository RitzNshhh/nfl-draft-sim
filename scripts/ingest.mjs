import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const current = join(root, "data", "current");
const outDir = join(root, "data", "generated");
mkdirSync(outDir, { recursive: true });

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell.replace(/\r$/, ""));
    rows.push(row);
  }
  if (!rows.length) return [];
  const header = rows[0].map((h) => h.trim());
  return rows.slice(1).filter((r) => r.some((c) => c !== "")).map((r) => {
    const obj = {};
    header.forEach((h, i) => {
      obj[h] = (r[i] ?? "").trim();
    });
    return obj;
  });
}

function readCsv(name) {
  const path = join(current, name);
  if (!existsSync(path)) return [];
  return parseCsv(readFileSync(path, "utf8"));
}

function num(value) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function normName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\b(jr|sr|ii|iii|iv|v)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const SCHOOL_ALIASES = {
  "ole miss": "mississippi",
  mississippi: "mississippi",
  "miami fl": "miami",
  "miami florida": "miami",
  miami: "miami",
  "ohio st": "ohio state",
  "ohio state": "ohio state",
  "penn st": "penn state",
  "penn state": "penn state",
  "florida st": "florida state",
  "florida state": "florida state",
  "michigan st": "michigan state",
  "michigan state": "michigan state",
  "mississippi st": "mississippi state",
  "mississippi state": "mississippi state",
  "arizona st": "arizona state",
  "arizona state": "arizona state",
  "oklahoma st": "oklahoma state",
  "oklahoma state": "oklahoma state",
  "texas tech": "texas tech",
  "texas a m": "texas a&m",
  "nc state": "north carolina state",
  "north carolina state": "north carolina state",
  pitt: "pittsburgh",
  pittsburgh: "pittsburgh",
  usc: "usc",
  "southern california": "usc",
  lsu: "lsu",
  "louisiana state": "lsu",
  "miss state": "mississippi state",
  "miami fla": "miami",
  ucla: "ucla",
  smu: "smu",
  tcu: "tcu",
  byu: "byu",
  ucf: "ucf",
};

function normSchool(school) {
  const raw = String(school || "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return SCHOOL_ALIASES[raw] || raw;
}

function playerKey(name, school) {
  return `${normName(name)}|${normSchool(school)}`;
}

function posGroup(pos) {
  const p = String(pos || "").toUpperCase();
  if (p === "QB") return "QB";
  if (p === "RB" || p === "FB" || p === "HB") return "RB";
  if (p === "WR") return "WR";
  if (p === "TE") return "TE";
  if (["OT", "T", "G", "OG", "C", "OL", "IOL"].includes(p)) return p === "OT" || p === "T" ? "OT" : p === "OL" ? "OL" : "IOL";
  if (["EDGE", "DE", "OLB"].includes(p)) return "EDGE";
  if (["DL", "DT", "NT"].includes(p)) return "DL";
  if (["LB", "ILB", "MLB"].includes(p)) return "LB";
  if (["CB", "DB"].includes(p)) return "CB";
  if (["S", "SAF", "FS", "SS"].includes(p)) return "S";
  if (p === "K" || p === "PK") return "K";
  if (p === "P") return "P";
  return p || "ATH";
}

function letter(score) {
  if (score == null) return null;
  if (score >= 93) return "A";
  if (score >= 87) return "A-";
  if (score >= 80) return "B+";
  if (score >= 73) return "B";
  if (score >= 67) return "B-";
  if (score >= 60) return "C+";
  if (score >= 53) return "C";
  if (score >= 47) return "C-";
  if (score >= 40) return "D";
  return "F";
}

function percentileRank(values, value) {
  if (value == null || !values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  let below = 0;
  for (const v of sorted) if (v < value) below++;
  return Math.round((below / sorted.length) * 1000) / 10;
}

const franchises = readCsv("franchises.csv");
const picks = readCsv("draft_picks_history.csv");
const combine = readCsv("combine_pro_day.csv");
const prospects = readCsv("prospect_candidates_2027.csv");
const seasons = readCsv("team_seasons_recent.csv");
const family = readCsv("player_family.csv");
const pedigree = readCsv("prospect_pedigree.csv");
const context = readCsv("prospect_context.csv");
const measurables = readCsv("prospect_measurables.csv");

const chartRows = picks.filter((r) => r.season === "2026" && num(r.pick) != null);
const jj = {};
const rh = {};
for (const row of chartRows) {
  const pick = num(row.pick);
  if (num(row.jj_value) != null) jj[pick] = num(row.jj_value);
  if (num(row.rh_value) != null) rh[pick] = num(row.rh_value);
}

const combineByMaster = new Map();
for (const row of combine) {
  if (row.master_player_id) combineByMaster.set(row.master_player_id, row);
}

const mature = picks.filter((r) => {
  const season = num(r.season);
  return season != null && season >= 2000 && season <= 2019 && num(r.pick) != null;
});

function isStarter(row) {
  return (num(row.seasons_started) || 0) >= 3;
}
function isProBowl(row) {
  return (num(row.probowls) || 0) >= 1;
}

function rate(rows) {
  if (!rows.length) return { n: 0, starter: null, proBowl: null };
  return {
    n: rows.length,
    starter: Math.round((rows.filter(isStarter).length / rows.length) * 1000) / 1000,
    proBowl: Math.round((rows.filter(isProBowl).length / rows.length) * 1000) / 1000,
  };
}

const slotBuckets = [
  [1, 5],
  [6, 15],
  [16, 32],
  [33, 50],
  [51, 75],
  [76, 110],
  [111, 160],
  [161, 220],
  [221, 270],
];

const hitBySlot = slotBuckets.map(([lo, hi]) => ({
  lo,
  hi,
  ...rate(mature.filter((r) => num(r.pick) >= lo && num(r.pick) <= hi)),
}));

const positions = [...new Set(mature.map((r) => posGroup(r.category || r.position)))];
const hitByPosSlot = [];
for (const pos of positions) {
  for (const [lo, hi] of slotBuckets) {
    const rows = mature.filter((r) => posGroup(r.category || r.position) === pos && num(r.pick) >= lo && num(r.pick) <= hi);
    if (rows.length >= 8) hitByPosSlot.push({ pos, lo, hi, ...rate(rows) });
  }
}

const athleticScoreBuckets = [
  [0, 4],
  [4, 6],
  [6, 8],
  [8, 10.01],
];
const hitByAthleticScore = [];
for (const [lo, hi] of athleticScoreBuckets) {
  const rows = mature.filter((r) => {
    const c = combineByMaster.get(r.master_player_id);
    const athleticScore = c ? num(c.athletic_score) : null;
    return athleticScore != null && athleticScore >= lo && athleticScore < hi;
  });
  hitByAthleticScore.push({ lo, hi, ...rate(rows) });
}

const ageBuckets = [
  [0, 21.5],
  [21.5, 22.5],
  [22.5, 23.5],
  [23.5, 30],
];
const hitByAge = ageBuckets.map(([lo, hi]) => ({
  lo,
  hi,
  ...rate(mature.filter((r) => {
    const age = num(r.age_at_draft);
    return age != null && age >= lo && age < hi;
  })),
}));

const comps = mature
  .filter((r) => num(r.season) >= 2008)
  .map((r) => {
    const c = combineByMaster.get(r.master_player_id);
    return {
      name: r.player_name,
      year: num(r.season),
      pos: posGroup(r.category || r.position),
      pick: num(r.pick),
      college: r.college,
      age: num(r.age_at_draft),
      athleticScore: c ? num(c.athletic_score) : null,
      started: num(r.seasons_started),
      proBowls: num(r.probowls) || 0,
      av: num(r.w_av),
    };
  });

const namedProspects = prospects.filter((r) => r.player_name && r.player_name !== "Team" && r.position);
const productionRows = namedProspects.map((r) => {
  const group = posGroup(r.position);
  const games = Math.max(num(r.games) || 0, 1);
  let raw = 0;
  if (group === "QB") raw = (num(r.pass_yds) || 0) / games + (num(r.pass_td) || 0) * 8;
  else if (group === "RB") raw = ((num(r.rush_yds) || 0) + (num(r.rec_yds) || 0)) / games + ((num(r.rush_td) || 0) + (num(r.rec_td) || 0)) * 6;
  else if (group === "WR" || group === "TE") raw = (num(r.rec_yds) || 0) / games + (num(r.rec_td) || 0) * 7 + (num(r.dominator_rating) || 0) * 40;
  else if (group === "OT" || group === "IOL" || group === "OL" || group === "K" || group === "P") raw = null;
  else raw = (num(r.def_tackles) || 0) / games + (num(r.def_sacks) || 0) * 3 + (num(r.def_int) || 0) * 4;
  return { row: r, group, raw };
});

const rawByGroup = new Map();
for (const item of productionRows) {
  if (item.raw == null) continue;
  if (!rawByGroup.has(item.group)) rawByGroup.set(item.group, []);
  rawByGroup.get(item.group).push(item.raw);
}

const measurableByKey = new Map();
const measurableById = new Map();
for (const row of measurables) {
  if (row.master_player_id) measurableById.set(row.master_player_id, row);
  measurableByKey.set(playerKey(row.player_name, row.college), row);
}

const pedigreeByKey = new Map();
const pedigreeById = new Map();
for (const row of pedigree) {
  if (row.master_player_id) pedigreeById.set(row.master_player_id, row);
  pedigreeByKey.set(playerKey(row.player_name, row.college), row);
}
const familyByKey = new Map();
for (const row of family) {
  const key = row.master_player_id || playerKey(row.player_name, row.college);
  if (!familyByKey.has(key)) familyByKey.set(key, []);
  familyByKey.get(key).push(row);
}
const contextByKey = new Map();
const contextById = new Map();
for (const row of context) {
  if (row.master_player_id) contextById.set(row.master_player_id, row);
  contextByKey.set(playerKey(row.player_name, row.college), row);
}

const prospectIndex = productionRows.map(({ row, group, raw }) => {
  const key = playerKey(row.player_name, row.school);
  const meas = measurableById.get(row.master_player_id) || measurableByKey.get(key) || null;
  const ped = pedigreeById.get(row.master_player_id) || pedigreeByKey.get(key) || null;
  const ctx = contextById.get(row.master_player_id) || contextByKey.get(key) || null;
  const productionScore = raw == null ? null : percentileRank(rawByGroup.get(group) || [], raw);
  return {
    id: row.master_player_id,
    name: row.player_name,
    position: row.position,
    posGroup: group,
    college: row.school,
    conference: row.conference,
    classYear: row.class_year,
    key,
    productionScore,
    productionGrade: letter(productionScore),
    age: meas ? num(meas.age) : null,
    heightIn: meas ? num(meas.ht_in) : null,
    weightLbs: meas ? num(meas.wt_lbs) : null,
    forty: meas ? num(meas.forty) : null,
    tenSplit: meas ? num(meas.ten_split) : null,
    vertical: meas ? num(meas.vertical) : null,
    broadJump: meas ? num(meas.broad_jump) : null,
    cone: meas ? num(meas.cone) : null,
    shuttle: meas ? num(meas.shuttle) : null,
    bench: meas ? num(meas.bench) : null,
    athleticScore: meas ? num(meas.athletic_score) : null,
    pedigreeScore: ped ? num(ped.pedigree_score) : null,
    familyCount: (familyByKey.get(row.master_player_id) || familyByKey.get(key) || []).length,
    context: ctx
      ? {
          draftedTotal: num(ctx.college_teammates_drafted_total),
          r1: num(ctx.college_teammates_drafted_r1),
          r2: num(ctx.college_teammates_drafted_r2),
        }
      : null,
  };
});

const athleticScoreValuesByGroup = new Map();
for (const p of prospectIndex) {
  if (p.athleticScore == null) continue;
  if (!athleticScoreValuesByGroup.has(p.posGroup)) athleticScoreValuesByGroup.set(p.posGroup, []);
  athleticScoreValuesByGroup.get(p.posGroup).push(p.athleticScore);
}
for (const p of prospectIndex) {
  if (p.athleticScore == null) {
    p.athleticismScore = null;
    p.athleticismGrade = null;
  } else {
    const pct = percentileRank(athleticScoreValuesByGroup.get(p.posGroup) || [], p.athleticScore);
    p.athleticismScore = pct;
    p.athleticismGrade = letter(pct);
  }
}

const latestSeason = Math.max(...seasons.map((r) => num(r.season) || 0));
const teamSeasons = seasons
  .filter((r) => num(r.season) === latestSeason)
  .map((r) => ({
    team: r.franchise_id || r.team,
    wins: num(r.wins),
    losses: num(r.losses),
    ties: num(r.ties),
    games: num(r.games),
    pointDiff: num(r.point_diff),
  }));

const model = {
  generatedAt: new Date().toISOString(),
  snapshot: existsSync(join(current, "manifest.json"))
    ? JSON.parse(readFileSync(join(current, "manifest.json"), "utf8")).snapshot
    : null,
  draftYear: 2027,
  franchises: franchises.map((f) => ({ id: f.franchise_id, name: f.current_name })),
  charts: { jimmyJohnson: jj, richHill: rh },
  hitRates: {
    starterDefinition: "3 or more seasons started",
    sample: "Draft classes 2000 through 2019",
    bySlot: hitBySlot,
    byPosSlot: hitByPosSlot,
    byAthleticScore: hitByAthleticScore,
    byAge: hitByAge,
  },
  comps,
  prospects: prospectIndex,
  teamSeasons,
  pedigreeLoaded: pedigree.length > 0 || family.length > 0,
  contextLoaded: context.length > 0,
  measurablesLoaded: measurables.length > 0,
};

writeFileSync(join(outDir, "model.json"), JSON.stringify(model));
console.log(
  `ingest: ${prospectIndex.length} prospects, ${comps.length} comps, charts ${Object.keys(jj).length}, snapshot ${model.snapshot}`,
);
