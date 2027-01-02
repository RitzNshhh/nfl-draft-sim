// Builds the compact, committed comparison data used by build-profiles.mjs.
// Reads nfl_history.db (never committed) and writes:
//   data/current/comp_history.json     drafted players 1999-2023 with college style features, size, testing, slot, outcome
//   data/current/prospect_college.json 2027 board prospects with the same college features (career across schools)
// Usage: node scripts/export-comp-features.mjs [path/to/nfl_history.db]
import { existsSync, statSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const candidates = [process.argv[2], join(root, "nfl_history.db"), "/workspace/shared/sports/cam_ward_engine/nfl_history.db"].filter(Boolean);
const dbPath = candidates.find((p) => existsSync(p) && statSync(p).size > 0);
if (!dbPath) {
  console.log("comp features: nfl_history.db not found, keeping committed files");
  process.exit(0);
}
const db = new DatabaseSync(dbPath, { readOnly: true });
const all = (sql, ...args) => db.prepare(sql).all(...args);
const LAST_NFL_SEASON = 2026;

const normName = (n) => String(n || "").toLowerCase().replace(/['’.]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\b(jr|sr|ii|iii|iv|v)\b/g, " ").replace(/\s+/g, " ").trim();
const ALIAS = {
  olemiss: "mississippi", uconn: "connecticut", appstate: "appalachianstate", ncstate: "northcarolinastate",
  ucf: "centralflorida", pitt: "pittsburgh", usc: "southerncalifornia", southerncal: "southerncalifornia",
  lsu: "louisianastate", smu: "southernmethodist", tcu: "texaschristian", byu: "brighamyoung",
  miamifl: "miami", miamifla: "miami", miamioh: "miamiohio", ulmonroe: "louisianamonroe",
  ullafayette: "louisianalafayette", louisiana: "louisianalafayette", umass: "massachusetts",
  utep: "texaselpaso", utsa: "texassanantonio", missst: "mississippistate", mississippist: "mississippistate",
  southernmiss: "southernmississippi", samhoustonst: "samhouston",
};
function normSchool(s) {
  let x = String(s || "").toLowerCase().replace(/&/g, "").replace(/\bst\b\.?/g, "state").replace(/[^a-z0-9]/g, "");
  if (x.startsWith("the")) x = x.slice(3);
  return ALIAS[x] || x;
}
function schoolMatch(a, b) {
  const x = normSchool(a), y = normSchool(b);
  if (!x || !y) return false;
  return x === y || x.includes(y) || y.includes(x);
}

const GROUP = { QB: "QB", RB: "RB", FB: "RB", HB: "RB", WR: "WR", TE: "TE", T: "OT", OT: "OT", G: "IOL", OG: "IOL", C: "IOL", OL: "IOL", IOL: "IOL", DE: "EDGE", OLB: "EDGE", EDGE: "EDGE", DT: "DL", NT: "DL", DL: "DL", LB: "LB", ILB: "LB", MLB: "LB", CB: "CB", DB: "DB", S: "S", SAF: "S", FS: "S", SS: "S" };
const grp = (p) => GROUP[String(p || "").toUpperCase()] || String(p || "").toUpperCase();
function compat(group, collegePositions) {
  const cgs = new Set(collegePositions.filter(Boolean).map(grp));
  if (!cgs.size) return true;
  if (cgs.has(group)) return true;
  if (["CB", "S", "DB"].includes(group) && [...cgs].some((g) => ["CB", "S", "DB"].includes(g))) return true;
  if (["EDGE", "DL", "LB"].includes(group) && [...cgs].some((g) => ["EDGE", "DL", "LB"].includes(g))) return true;
  if (["OT", "IOL"].includes(group) && [...cgs].some((g) => ["OT", "IOL"].includes(g))) return true;
  return false;
}

const college = all("SELECT * FROM college_stats");
// College targets are not recorded. Share of the team's catches and receiving share stands in for target share.
const teamTotals = new Map();
{
  const unique = new Map();
  for (const r of college) {
    const k = [r.master_player_id, r.season, r.school].join("|");
    if (!unique.has(k) || (Number(r.receptions) || 0) > (Number(unique.get(k).receptions) || 0)) unique.set(k, r);
  }
  for (const r of unique.values()) {
    const k = r.season + "|" + r.school;
    const t = teamTotals.get(k) || { rec: 0, yds: 0, td: 0 };
    t.rec += Number(r.receptions) || 0;
    t.yds += Number(r.rec_yds) || 0;
    t.td += Number(r.rec_td) || 0;
    teamTotals.set(k, t);
  }
}
for (const r of college) {
  const t = teamTotals.get(r.season + "|" + r.school);
  if (t && t.rec >= 50 && r.receptions != null) r.catch_share = Math.min(1, r.receptions / t.rec);
}
const byId = new Map();
const byName = new Map();
for (const r of college) {
  if (!byId.has(r.master_player_id)) byId.set(r.master_player_id, []);
  byId.get(r.master_player_id).push(r);
  const k = normName(r.player_name);
  if (!byName.has(k)) byName.set(k, []);
  byName.get(k).push(r);
}
const n0 = (x) => (x == null ? 0 : Number(x) || 0);
const volume = (d) => n0(d.pass_att) + n0(d.rush_att) + n0(d.receptions) + n0(d.def_tackles) + n0(d.games) * 0.1;
function dedupe(rows) {
  const best = new Map();
  for (const d of rows) {
    const k = d.season + "|" + d.school;
    if (!best.has(k) || volume(d) > volume(best.get(k))) best.set(k, d);
  }
  // one row per season: keep the larger if a player shows two schools in one season
  const perSeason = new Map();
  for (const d of best.values()) {
    if (!perSeason.has(d.season) || volume(d) > volume(perSeason.get(d.season))) perSeason.set(d.season, d);
  }
  return [...perSeason.values()].sort((a, b) => a.season - b.season);
}

function historyCollege(mid, name, school, year, group) {
  const lo = year - 6, hi = year - 1;
  const own = (byId.get(mid) || []).filter((d) => d.season >= lo && d.season <= hi);
  if (own.length) return dedupe(own);
  const cands = (byName.get(normName(name)) || []).filter((d) => d.season >= lo && d.season <= hi);
  const ids = new Map();
  for (const d of cands) {
    if (!ids.has(d.master_player_id)) ids.set(d.master_player_id, []);
    ids.get(d.master_player_id).push(d);
  }
  const good = [...ids.values()].filter((v) => v.some((d) => schoolMatch(school, d.school)) && compat(group, v.map((d) => d.position)));
  if (!good.length) return [];
  return dedupe(good.flat());
}

const r2 = (x, p = 2) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10 ** p) / 10 ** p);

function isStarter(d, group) {
  if (group === "QB") return n0(d.pass_att) >= 150;
  if (group === "RB") return n0(d.rush_att) >= 70 || n0(d.rush_att) + n0(d.receptions) >= 90;
  if (group === "WR" || group === "TE") return n0(d.receptions) >= 15;
  return n0(d.games) >= 6 || n0(d.def_tackles) >= 20;
}

// Returns { last, career } feature objects for a position group.
function features(rows, group) {
  if (!rows.length) return null;
  let ss = rows.filter((d) => isStarter(d, group));
  if (!ss.length && group === "QB") ss = rows.filter((d) => n0(d.pass_att) >= 60);
  if (!ss.length) ss = rows.filter((d) => volume(d) > 3);
  if (!ss.length) return null;
  const last = ss[ss.length - 1];
  const sum = (sel, k) => sel.reduce((a, d) => a + n0(d[k]), 0);
  const games = (sel) => sel.reduce((a, d) => a + Math.max(n0(d.games), 1), 0);
  const build = (sel) => {
    const g = games(sel);
    const f = { n: sel.length, g };
    if (group === "QB") {
      const pa = sum(sel, "pass_att"), py = sum(sel, "pass_yds"), ry = sum(sel, "rush_yds");
      Object.assign(f, {
        ratt_pg: sum(sel, "rush_att") / g, ryds_pg: ry / g, rush_share: ry / Math.max(py + Math.max(ry, 0), 1),
        ypa: pa ? py / pa : null, cmp: pa ? sum(sel, "pass_cmp") / pa : null,
        td_rate: pa ? sum(sel, "pass_td") / pa : null, int_rate: pa ? sum(sel, "pass_int") / pa : null,
        pass_ypg: py / g, pa,
      });
    } else if (group === "RB") {
      const ra = sum(sel, "rush_att"), ry = sum(sel, "rush_yds"), rec = sum(sel, "receptions"), recy = sum(sel, "rec_yds");
      Object.assign(f, {
        ypc: ra ? ry / ra : null, rec_pg: rec / g, rec_share: rec / Math.max(rec + ra, 1),
        recyds_share: recy / Math.max(recy + Math.max(ry, 0), 1), scrim_ypg: (ry + recy) / g, rush_ypg: ry / g,
      });
    } else if (group === "WR" || group === "TE") {
      const rec = sum(sel, "receptions"), recy = sum(sel, "rec_yds");
      const ms = sel.filter((d) => d.market_share_yds != null);
      const mt = sel.filter((d) => d.market_share_td != null);
      Object.assign(f, {
        ypr: rec ? recy / rec : null, rec_pg: rec / g, recyds_pg: recy / g,
        td_share: rec ? sum(sel, "rec_td") / rec : null,
        mkt: ms.length ? ms.reduce((a, d) => a + d.market_share_yds, 0) / ms.length : null,
        catch_share: sel.some((d) => d.catch_share != null) ? sum(sel.filter((d) => d.catch_share != null), "receptions") / Math.max(1, sel.filter((d) => d.catch_share != null).reduce((a, d) => a + (d.catch_share > 0 ? d.receptions / d.catch_share : 0), 0)) : null,
        rush_rec_pg: sum(sel, "rush_att") / g,
        mkt_td: mt.length ? mt.reduce((a, d) => a + d.market_share_td, 0) / mt.length : null,
        rec, recy, td: sum(sel, "rec_td"),
      });
    } else {
      const withDef = sel.filter((d) => d.def_tackles != null || d.def_sacks != null);
      const gd = games(withDef);
      Object.assign(f, {
        def_known: withDef.length > 0,
        tkl_pg: withDef.length ? sum(withDef, "def_tackles") / gd : null,
        sack_pg: withDef.length ? sum(withDef, "def_sacks") / gd : null,
        tfl_pg: withDef.length ? sum(withDef, "def_tfl") / gd : null,
        pd_pg: withDef.length ? sum(withDef, "def_pd") / gd : null,
        int_pg: sel.some((d) => d.def_int != null) ? sum(sel, "def_int") / g : null,
        sacks: withDef.length ? sum(withDef, "def_sacks") : null,
        tfl: withDef.length ? sum(withDef, "def_tfl") : null,
      });
    }
    for (const k of Object.keys(f)) if (typeof f[k] === "number") f[k] = r2(f[k], 3);
    return f;
  };
  return { last: { season: last.season, school: last.school, ...build([last]) }, career: build(ss), schools: [...new Set(rows.map((d) => d.school).filter(Boolean))] };
}

// Seasons not covered by college_stats (Division II and similar), from public season totals.
const SUPPLEMENT = {
  // Trinidad Chambliss, Ferris State (D2). Source: footballdb career stats. 2024 games from FloFootball (14).
  "trinidad chambliss": [
    { season: 2023, school: "Ferris State", games: 8, pass_cmp: 21, pass_att: 33, pass_yds: 354, pass_td: 5, pass_int: 1, rush_att: 41, rush_yds: 304 },
    { season: 2024, school: "Ferris State", games: 14, pass_cmp: 225, pass_att: 366, pass_yds: 2901, pass_td: 26, pass_int: 6, rush_att: 171, rush_yds: 1019 },
  ],
};

// ---------- historical drafted players ----------
const combine = new Map();
for (const c of all("SELECT * FROM combine_pro_day")) {
  const prev = combine.get(c.master_player_id);
  if (!prev || (prev.ht_in == null && c.ht_in != null)) combine.set(c.master_player_id, c);
}
const master = new Map(all("SELECT master_player_id, height_in, weight_lbs, last_season FROM player_master").map((r) => [r.master_player_id, r]));

// Early NFL production describes style when a drafted player's college seasons are missing.
const nfl = new Map(all(`
  SELECT d.draft_pick_id, COUNT(*) AS games,
    SUM(COALESCE(p.attempts,0)) AS pass_att, SUM(COALESCE(p.completions,0)) AS pass_cmp,
    SUM(COALESCE(p.passing_yards,0)) AS pass_yds, SUM(COALESCE(p.passing_tds,0)) AS pass_td,
    SUM(COALESCE(p.interceptions,0)) AS pass_int,
    SUM(COALESCE(p.carries,0)) AS rush_att, SUM(COALESCE(p.rushing_yards,0)) AS rush_yds,
    SUM(COALESCE(p.receptions,0)) AS receptions, SUM(COALESCE(p.receiving_yards,0)) AS rec_yds,
    SUM(COALESCE(p.receiving_tds,0)) AS rec_td, SUM(COALESCE(p.targets,0)) AS targets,
    AVG(p.target_share) AS target_share,
    SUM(COALESCE(p.def_tackles_total,0)) AS def_tackles, SUM(COALESCE(p.def_sacks,0)) AS def_sacks,
    SUM(COALESCE(p.def_tackles_for_loss,0)) AS def_tfl, SUM(COALESCE(p.def_pass_defended,0)) AS def_pd,
    SUM(COALESCE(p.def_interceptions,0)) AS def_int,
    (SELECT q.position FROM player_games q WHERE q.player_id=d.gsis_id AND q.season_type='REG' GROUP BY q.position ORDER BY COUNT(*) DESC LIMIT 1) AS nfl_pos
  FROM draft_picks d JOIN player_games p ON p.player_id=d.gsis_id
  WHERE d.season BETWEEN 1999 AND 2023 AND p.season_type='REG' AND p.season BETWEEN d.season AND d.season+5
  GROUP BY d.draft_pick_id
`).map((r) => [r.draft_pick_id, r]));
const outcomes = new Map(all("SELECT draft_pick_id, exp_w_av FROM draft_pick_outcomes").map((r) => [r.draft_pick_id, r]));

function dbGroup(draftPos, category, combineRow, rows, wt, ht) {
  const cp = combineRow ? String(combineRow.pos || "").toUpperCase() : "";
  const dp = String(draftPos || "").toUpperCase();
  const cat = String(category || "").toUpperCase();
  if (cat === "DB" || dp === "DB" || dp === "CB" || dp === "S") {
    if (dp === "CB" || dp === "S") return dp;
    if (cp === "CB" || cp === "S") return cp;
    const col = rows.map((d) => String(d.position || "").toUpperCase()).filter((p) => p === "CB" || p === "S");
    if (col.length) return col[col.length - 1];
    return "DB";
  }
  if (cat === "OL" || ["OL", "T", "OT", "G", "OG", "C"].includes(dp)) {
    if (dp === "T" || dp === "OT") return "OT";
    if (dp === "G" || dp === "OG" || dp === "C") return "IOL";
    if (cp === "OT") return "OT";
    if (["OG", "C"].includes(cp)) return "IOL";
    return "OL";
  }
  if (cat === "DL" || ["DE", "DT", "NT", "DL"].includes(dp)) {
    if (dp === "DE") return ["DT", "DL"].includes(cp) && wt != null && wt >= 290 ? "DL" : "EDGE";
    if (dp === "DL" && ["DE", "EDGE", "OLB"].includes(cp) && (wt == null || wt < 285)) return "EDGE";
    return "DL";
  }
  if (cat === "LB" || ["LB", "OLB", "ILB"].includes(dp)) {
    if (dp === "ILB") return "LB";
    if (["EDGE", "DE"].includes(cp)) return "EDGE";
    if (dp === "OLB") return wt != null && wt <= 238 ? "LB" : "EDGE";
    if (cp === "OLB") return wt != null && wt >= 250 ? "EDGE" : "LB";
    return "LB";
  }
  return grp(dp);
}

const history = [];
const coverage = {};
for (const d of all("SELECT * FROM draft_picks WHERE season BETWEEN 1999 AND 2023 AND player_name IS NOT NULL")) {
  const c = combine.get(d.master_player_id);
  const prelim = grp(d.position);
  const rows = historyCollege(d.master_player_id, d.player_name, d.college, d.season, prelim === "DB" ? "DB" : prelim);
  const pm = master.get(d.master_player_id) || {};
  let group = dbGroup(d.position, d.category, c, rows, c && c.wt_lbs != null ? c.wt_lbs : pm.weight_lbs, c && c.ht_in != null ? c.ht_in : pm.height_in);
  const pro = nfl.get(d.draft_pick_id);
  const proPos = String(pro?.nfl_pos || "").toUpperCase();
  if (group === "DB") {
    if (proPos === "CB") group = "CB";
    else if (["S", "SS", "FS", "SAF"].includes(proPos)) group = "S";
  }
  if (group === "OL") {
    if (proPos === "OT" || proPos === "T") group = "OT";
    else if (["G", "OG", "C"].includes(proPos)) group = "IOL";
  }
  if (["K", "P", "LS", ""].includes(group)) continue;
  const ht = c && c.ht_in != null ? c.ht_in : pm.height_in;
  const wt = c && c.wt_lbs != null ? c.wt_lbs : pm.weight_lbs;
  const featGroup = group === "DB" ? "CB" : group;
  const f = features(rows, featGroup);
  let seasons = LAST_NFL_SEASON - d.season + 1;
  // Retired players should not be penalized for every year after retirement.
  if (d.season < 2011) {
    const span = pm.last_season && pm.last_season >= d.season ? pm.last_season - d.season + 1 : 12;
    seasons = Math.min(seasons, Math.max(10, span));
  }
  let proStyle = null;
  if (pro && pro.games >= 8 && !["OT", "IOL", "OL"].includes(group) &&
      (!f || (["EDGE", "DL", "LB", "CB", "S", "DB"].includes(group) && !f.career.def_known))) {
    const row = { ...pro, season: d.season, school: null };
    const g = d.season;
    if (group === "WR" || group === "TE") {
      row.market_share_yds = pro.target_share ?? null;
      if (pro.targets >= 10) row.catch_share = null;
    }
    const pf = features([row], featGroup);
    if (pf) {
      proStyle = pf.career;
      if ((group === "WR" || group === "TE") && pro.targets >= 10) proStyle.catch_rate = r2(pro.receptions / pro.targets, 3);
    }
  }
  coverage[group] = coverage[group] || { total: 0, college: 0 };
  coverage[group].total++;
  if (f) coverage[group].college++;
  history.push({
    name: d.player_name, year: d.season, college: d.college, pos: group, pick: d.pick, round: d.round,
    ht: ht ?? null, wt: wt ?? null, forty: c ? c.forty : null, athleticScore: c ? r2(c.athletic_score) : null,
    ...(c ? { test: Object.fromEntries(Object.entries({ ten: c.ten_split, cone: c.cone, shuttle: c.shuttle, vertical: c.vertical, broad: c.broad_jump, bench: c.bench, speed: r2(c.speed_score) }).filter(([, v]) => v != null)) } : {}),
    wav: d.w_av ?? 0, pb: d.probowls ?? 0, ap: d.allpro ?? 0, starts: d.seasons_started ?? 0, seasons,
    hof: d.hof ?? 0,
    f: f ? { last: f.last, career: f.career } : null,
    ...(proStyle ? { pro: proStyle } : {}),
    ...(pro && group === "EDGE" && pro.games >= 24 &&
        (["LB", "ILB", "MLB", "OLB"].includes(proPos) && pro.def_sacks / pro.games < 0.23 && pro.def_tackles / pro.games >= 4.2)
        ? { role: "LB" } : {}),
  });
}

// ---------- prospects ----------
const board = JSON.parse(readFileSync(join(root, "data", "board.json"), "utf8"));
const prospects = {};
const prospectMiss = [];
for (const p of board.players) {
  const group = grp(p.posGroup || p.position);
  let cands = (byName.get(normName(p.name)) || []).filter((d) => d.season >= 2021 && d.season <= 2026);
  if (!cands.length) {
    const key = normName(p.name);
    const parts = key.split(" ");
    if (parts.length >= 2) {
      const last = parts[parts.length - 1];
      const hits = new Map();
      for (const [k, v] of byName) {
        const kp = k.split(" ");
        if (kp[kp.length - 1] === last && (k.startsWith(parts[0].slice(0, 4)) || parts[0].startsWith(kp[0].slice(0, 4)))) {
          for (const d of v) if (d.season >= 2023) {
            if (!hits.has(d.master_player_id)) hits.set(d.master_player_id, []);
            hits.get(d.master_player_id).push(d);
          }
        }
      }
      const ok = [...hits.values()].filter((v) => v.some((d) => [p.college, ...(p.schools || [])].some((sc) => schoolMatch(sc, d.school))));
      if (ok.length === 1) cands = ok[0];
    }
  }
  const ids = new Map();
  for (const d of cands) {
    if (!ids.has(d.master_player_id)) ids.set(d.master_player_id, []);
    ids.get(d.master_player_id).push(d);
  }
  const schools = [p.college, ...(p.schools || [])];
  let options = [...ids.values()].filter((v) => compat(group === "DB" ? "DB" : group, v.map((d) => d.position)));
  const schoolHits = options.filter((v) => v.some((d) => schools.some((s) => schoolMatch(s, d.school))));
  if (schoolHits.length) options = schoolHits;
  else if (options.length > 1 || (options.length === 1 && !["OT", "IOL"].includes(group))) {
    // no school match: only accept if the single candidate played recently and group matches
    options = options.filter((v) => v.some((d) => d.season >= 2025));
    if (options.length !== 1) options = [];
  }
  if (!options.length) { prospectMiss.push(p.name + " (" + p.position + ", " + p.college + ")"); continue; }
  options.sort((a, b) => Math.max(...b.map((d) => d.season)) - Math.max(...a.map((d) => d.season)));
  const rows = dedupe(options[0]);
  // Lower-division seasons missing from college_stats (FBS/FCS only). Public season totals, added so career style is complete.
  for (const extra of SUPPLEMENT[normName(p.name)] || []) {
    if (!rows.some((d) => d.season === extra.season && d.school === extra.school)) rows.push(extra);
  }
  rows.sort((a, b) => a.season - b.season);
  const f = features(rows, group === "DB" ? "CB" : group);
  if (!f) { prospectMiss.push(p.name + " (no usable rows)"); continue; }
  prospects[p.id] = { name: p.name, pos: group, seasons: rows.map((d) => ({ season: d.season, school: d.school, g: d.games, pa: d.pass_att, py: d.pass_yds, ra: d.rush_att, ry: d.rush_yds, rec: d.receptions, recy: d.rec_yds })), f: { last: f.last, career: f.career }, schools: f.schools };
}

const outHist = { generatedFrom: "college_stats, draft_picks, combine_pro_day, player_master", draftYears: [1999, 2023], players: history };
// Measurements for prospects whose board entry is missing height or weight.
const sizes = {};
{
  const p27 = all("SELECT player_name, school, height_in, weight_lbs FROM prospects_2027");
  for (const p of board.players) {
    if (p.heightIn != null && p.weightLbs != null) continue;
    const hits = p27.filter((r) => normName(r.player_name) === normName(p.name) && schoolMatch(r.school, p.college));
    if (hits.length === 1) sizes[p.id] = { ht: hits[0].height_in ?? null, wt: hits[0].weight_lbs ?? null };
  }
}
const compact = (k, v) => (v === null && !["f", "ht", "wt"].includes(k) ? undefined : v);
writeFileSync(join(root, "data", "current", "comp_history.json"), JSON.stringify(outHist, compact));
writeFileSync(join(root, "data", "current", "prospect_college.json"), JSON.stringify({ prospects, sizes }, compact));
console.log("history players", history.length, JSON.stringify(coverage));
console.log("prospects with college features", Object.keys(prospects).length, "missing", prospectMiss.length);
console.log(prospectMiss.join("; "));
