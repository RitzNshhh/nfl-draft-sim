import { readFileSync, writeFileSync } from "node:fs";
import { mergeAdditionalProspects } from "./additional-prospects.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { archetypeFor, createComparer, ratingGroup, testForProspect } from "./comparisons.mjs";
import { athGroup, athleticScore, athleticTip, archetypeTip, productionTip, rankTip, durabilityTip } from "./profile-tips.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = join(root, "data");

function readCsv(path) {
  const text = readFileSync(path, "utf8").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const header = rows.shift() || [];
  return rows.filter((item) => item.some(Boolean)).map((item) => Object.fromEntries(header.map((key, i) => [key, item[i] || ""])));
}

function num(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function normName(name) {
  return String(name || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\b(jr|sr|ii|iii|iv|v)\b/g, " ").replace(/\s+/g, " ").trim();
}

function normSchool(school) {
  return String(school || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
}

function historicalGroup(row, meas) {
  const combinePos = String(meas?.pos || "").toUpperCase();
  const historyPos = String(row.position || row.category || "").toUpperCase();
  if (!combinePos || combinePos === "DB") {
    if (historyPos === "S" || historyPos === "FS" || historyPos === "SS") return "S";
    if (historyPos === "CB") return "CB";
  }
  return posGroup(combinePos || historyPos);
}

function posGroup(position) {
  const pos = String(position || "").toUpperCase();
  if (pos === "QB") return "QB";
  if (pos === "RB" || pos === "FB" || pos === "HB") return "RB";
  if (pos === "WR") return "WR";
  if (pos === "TE") return "TE";
  if (pos === "OT" || pos === "T") return "OT";
  if (pos === "OG" || pos === "G" || pos === "C" || pos === "IOL" || pos === "OL") return "IOL";
  if (pos === "EDGE" || pos === "OLB" || pos === "DE") return "EDGE";
  if (pos === "DT" || pos === "DL" || pos === "NT") return "DL";
  if (pos === "LB" || pos === "ILB" || pos === "MLB") return "LB";
  if (pos === "CB") return "CB";
  if (pos === "S" || pos === "FS" || pos === "SS") return "S";
  if (pos === "DB" || pos === "S/CB") return "CB";
  if (pos === "LB/EDGE") return "EDGE";
  return pos || "ATH";
}

const POWER = new Set(["SEC", "Big Ten", "Big 12", "ACC", "Pac-12"]);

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
  for (const item of sorted) if (item < value) below++;
  return Math.round((below / sorted.length) * 1000) / 10;
}

function bmi(height, weight) {
  if (height == null || weight == null || height <= 0) return null;
  return (weight / (height * height)) * 703;
}

function perGame(total, games) {
  if (total == null) return null;
  return total / Math.max(games || 0, 1);
}

function archetype(player) {
  const group = player.posGroup;
  const height = player.heightIn;
  const weight = player.weightLbs;
  const games = player.games;
  if (group === "QB") {
    const rushYpg = perGame(player.rushYds, games);
    const rushApg = player.rushAtt != null ? perGame(player.rushAtt, games) : null;
    const rushTd = player.rushTd || 0;
    const rushShare = player.rushYds != null && player.passYds != null
      ? player.rushYds / Math.max(player.passYds + Math.max(player.rushYds, 0), 1)
      : null;
    const ypa = player.passAtt ? (player.passYds || 0) / player.passAtt : null;
    if ((rushYpg != null && rushYpg >= 30) || rushTd >= 6 || (rushApg != null && rushApg >= 8) || (rushShare != null && rushShare >= 0.12)) {
      return "Dual-threat quarterback";
    }
    if ((rushYpg != null && rushYpg >= 12) || (rushApg != null && rushApg >= 4) || (rushShare != null && rushShare >= 0.05)) {
      return "Mobile passer";
    }
    if (rushYpg != null || ypa != null) return "Pocket passer";
    if (weight != null && weight <= 212) return "Mobile passer";
    return "Pocket passer";
  }
  if (group === "RB") {
    const recShare = player.receptions != null && player.rushAtt
      ? player.receptions / Math.max(player.receptions + player.rushAtt, 1)
      : null;
    if ((player.receptions || 0) >= 30 || (recShare != null && recShare >= 0.18)) return "Receiving back";
    if (weight != null && weight >= 220) return "Power back";
    return "Early-down back";
  }
  if (group === "WR") {
    const ypr = player.receptions ? (player.recYds || 0) / player.receptions : null;
    if (height != null && height <= 71) return "Slot receiver";
    if (ypr != null && ypr >= 16) return "Deep threat";
    if ((player.receptions || 0) >= 70) return "Volume receiver";
    if (height != null && height >= 75) return "Deep threat";
    return "Receiver";
  }
  if (group === "TE") {
    if ((player.receptions || 0) >= 35) return "Receiving tight end";
    if (weight != null && weight >= 255) return "Inline tight end";
    return "Move tight end";
  }
  if (group === "OT") return weight != null && weight >= 320 ? "Power tackle" : "Pass-protection tackle";
  if (group === "IOL") return weight != null && weight >= 320 ? "Power interior lineman" : "Interior offensive line";
  if (group === "EDGE") {
    if (weight != null && weight >= 265) return "Power edge rusher";
    if ((player.defSacks || 0) >= 8 || (weight != null && weight <= 255)) return "Speed edge rusher";
    return "Edge rusher";
  }
  if (group === "DL") {
    if (weight != null && weight >= 315) return "Nose tackle";
    if ((player.defSacks || 0) >= 5 || (player.defTfl || 0) >= 10 || (weight != null && weight <= 295)) return "Penetrating defensive lineman";
    return "Defensive lineman";
  }
  if (group === "LB") {
    if ((player.defInt || 0) >= 2) return "Coverage linebacker";
    if ((player.defSacks || 0) >= 4 || (player.defTfl || 0) >= 12) return "Pressure linebacker";
    return "Off-ball linebacker";
  }
  if (group === "CB") return height != null && height <= 71 ? "Slot corner" : "Boundary corner";
  if (group === "S") return weight != null && weight >= 210 ? "Box safety" : "Free safety";
  return player.position || "Prospect";
}

function historicalArchetype(comp) {
  const group = comp.pos;
  if (group === "QB") {
    if (comp.forty != null && comp.forty <= 4.62) return "Dual-threat quarterback";
    if (comp.forty != null && comp.forty <= 4.74) return "Mobile passer";
    if (comp.weight != null && comp.weight <= 212 && (comp.forty == null || comp.forty <= 4.78)) return "Mobile passer";
    return "Pocket passer";
  }
  if (group === "RB") {
    if (comp.weight != null && comp.weight >= 220) return "Power back";
    if (comp.weight != null && comp.weight <= 208) return "Receiving back";
    return "Early-down back";
  }
  if (group === "WR") {
    if (comp.height != null && comp.height <= 71) return "Slot receiver";
    if (comp.height != null && comp.height >= 75) return "Deep threat";
    return "Receiver";
  }
  if (group === "TE") return comp.weight != null && comp.weight >= 255 ? "Inline tight end" : "Receiving tight end";
  if (group === "OT") return comp.weight != null && comp.weight >= 320 ? "Power tackle" : "Pass-protection tackle";
  if (group === "IOL") return comp.weight != null && comp.weight >= 320 ? "Power interior lineman" : "Interior offensive line";
  if (group === "EDGE") {
    if (comp.weight != null && comp.weight >= 265) return "Power edge rusher";
    if (comp.weight != null && comp.weight <= 255) return "Speed edge rusher";
    return "Edge rusher";
  }
  if (group === "DL") {
    if (comp.weight != null && comp.weight >= 315) return "Nose tackle";
    if (comp.weight != null && comp.weight <= 295) return "Penetrating defensive lineman";
    return "Defensive lineman";
  }
  if (group === "LB") {
    if (comp.forty != null && comp.forty <= 4.55 && (comp.weight == null || comp.weight <= 236)) return "Coverage linebacker";
    if (comp.weight != null && comp.weight >= 240) return "Pressure linebacker";
    return "Off-ball linebacker";
  }
  if (group === "CB") return comp.height != null && comp.height <= 71 ? "Slot corner" : "Boundary corner";
  if (group === "S") return comp.weight != null && comp.weight >= 210 ? "Box safety" : "Free safety";
  return group;
}

function styleFamily(label) {
  if (label === "Deep threat" || label === "Outside receiver") return "Deep threat";
  if (label === "Volume receiver") return "Receiver";
  if (label === "Move tight end") return "Receiving tight end";
  if (label === "Edge rusher") return "Speed edge rusher";
  return label || "";
}

function outcome(row) {
  return (num(row.w_av) || 0) + (num(row.probowls) || 0) * 6 + (num(row.allpro) || 0) * 4 + (num(row.seasons_started) || 0);
}

function expectedProduction(pick) {
  if (pick <= 16) return 92;
  if (pick <= 32) return 84;
  if (pick <= 64) return 74;
  if (pick <= 100) return 64;
  return 52;
}

function similarity(player, comp) {
  let score = 0;
  if (player.archetype && comp.archetype && styleFamily(player.archetype) !== styleFamily(comp.archetype)) score += 18;
  const rank = player.aggregatedRank ?? player.averageRank ?? 180;
  score += Math.min(90, Math.abs(rank - (comp.pick || 180))) * 0.45;
  if (player.heightIn != null && comp.height != null) score += Math.abs(player.heightIn - comp.height) * 2.6;
  else score += 5;
  if (player.weightLbs != null && comp.weight != null) score += Math.abs(player.weightLbs - comp.weight) * 0.28;
  else score += 4;
  const playerBmi = bmi(player.heightIn, player.weightLbs);
  const compBmi = bmi(comp.height, comp.weight);
  if (playerBmi != null && compBmi != null) score += Math.abs(playerBmi - compBmi) * 1.8;
  if (player.forty != null && comp.forty != null) score += Math.abs(player.forty - comp.forty) * 8;
  if (player.athleticScore != null && comp.athleticScore != null) score += Math.abs(player.athleticScore - comp.athleticScore) * 2.2;
  if (player.productionScore != null) score += Math.abs(player.productionScore - expectedProduction(comp.pick || 180)) * 0.22;
  if (player.conference && POWER.has(player.conference) && (comp.pick || 180) > 120) score += 3;
  return score;
}

function closeComps(player, groupPool) {
  const family = styleFamily(player.archetype);
  const sameStyle = groupPool.filter((comp) => !family || !comp.archetype || styleFamily(comp.archetype) === family);
  const sources = sameStyle.length >= 4 ? [sameStyle, groupPool] : [groupPool];
  const windows = [[2, 16], [3, 22], [4, 32]];
  for (const source of sources) {
    for (const [heightTol, weightTol] of windows) {
      const scored = source
        .filter((comp) => player.heightIn == null || comp.height == null || Math.abs(player.heightIn - comp.height) <= heightTol)
        .filter((comp) => player.weightLbs == null || comp.weight == null || Math.abs(player.weightLbs - comp.weight) <= weightTol)
        .map((comp) => ({ comp, score: similarity(player, comp) }))
        .sort((a, b) => a.score - b.score);
      if (scored.length < 4) continue;
      const best = scored[0]?.score ?? 0;
      const band = scored.filter((item) => item.score <= best + 10).slice(0, 10);
      return (band.length >= 4 ? band : scored.slice(0, 8)).map((item) => item.comp);
    }
  }
  return groupPool
    .map((comp) => ({ comp, score: similarity(player, comp) }))
    .sort((a, b) => a.score - b.score)
    .slice(0, 8)
    .map((item) => item.comp);
}

function readOptionalCsv(path) {
  try {
    return readCsv(path);
  } catch {
    return [];
  }
}


// ---------- style-based comparisons (college production + body type + draft range) ----------
// "Boise St." and "Boise State" used to split into two ids; older derived files still use the short form.
const legacyId = (id) => String(id || "").replace(/\|boise state$/, "|boise st");
const compHistory = JSON.parse(readFileSync(join(dataDir, "current", "comp_history.json"), "utf8")).players;
let prospectCollege = {};
let prospectSizes = {};
try {
  const collegeData = JSON.parse(readFileSync(join(dataDir, "current", "prospect_college.json"), "utf8"));
  prospectCollege = collegeData.prospects || {};
  prospectSizes = collegeData.sizes || {};
} catch {
  prospectCollege = {};
}
const comparer = createComparer(compHistory);

const board = JSON.parse(readFileSync(join(dataDir, "board.json"), "utf8"));
const additionalStats = mergeAdditionalProspects(board.players, join(dataDir, "current", "additional_prospects.json"));
const eligibility = JSON.parse(readFileSync(join(dataDir, "eligibility.json"), "utf8"));
const candidates = readCsv(join(dataDir, "current", "prospect_candidates_2027.csv"));
const snapshot = readOptionalCsv(join(dataDir, "current", "prospect_snapshot.csv"));
const history = readCsv(join(dataDir, "current", "draft_picks_history.csv"));
const combine = readCsv(join(dataDir, "current", "combine_pro_day.csv"));

const candidateByName = new Map();
for (const row of candidates) {
  if (!row.player_name || row.player_name === "Team") continue;
  const key = normName(row.player_name);
  if (!candidateByName.has(key)) candidateByName.set(key, []);
  candidateByName.get(key).push(row);
}
const snapshotByName = new Map();
for (const row of snapshot) {
  if (!row.player_name) continue;
  snapshotByName.set(normName(row.player_name), row);
}

const declared = new Set((eligibility.declared || []).map((row) => normName(row.name)));
const returners = new Set((eligibility.returners || []).map((row) => normName(typeof row === "string" ? row : row.name)));
const deadline = eligibility.deadlines?.application || "2027-01-19";
const finalDeadline = eligibility.deadlines?.championshipApplication || "2027-01-28";
const today = new Date().toISOString().slice(0, 10);
const afterDeadline = today > deadline;
// After the championship-game deadline (January 28) every undeclared underclassman is out.
const afterFinalDeadline = today > finalDeadline;

// Per-player eligibility facts (data/current/eligibility_players.json), kept current by refresh-eligibility.mjs.
let eligibilityFacts = [];
try {
  eligibilityFacts = JSON.parse(readFileSync(join(dataDir, "current", "eligibility_players.json"), "utf8")).players || [];
} catch {
  eligibilityFacts = [];
}
const factsById = new Map(eligibilityFacts.map((row) => [row.id, row]));
const factsByName = new Map();
for (const row of eligibilityFacts) {
  const key = normName(row.name);
  if (!factsByName.has(key)) factsByName.set(key, []);
  factsByName.get(key).push(row);
}
function factsFor(player) {
  if (factsById.has(player.id)) return factsById.get(player.id);
  const added = additionalStats.get(player.id);
  if (added && factsById.has(added.originalId)) return factsById.get(added.originalId);
  const rows = factsByName.get(normName(player.name)) || [];
  return rows.find((row) => normSchool(row.college) === normSchool(player.college)) || (rows.length === 1 ? rows[0] : null);
}

function candidateFor(player) {
  const added = additionalStats.get(player.id);
  if (added) return added;
  const rows = candidateByName.get(normName(player.name)) || [];
  return rows.find((row) => normSchool(row.school) === normSchool(player.college)) || rows[0] || null;
}

// Eligibility for the 2027 draft:
//  - ineligible: not three years removed from high school (high school class 2025 or later) -> off the board
//  - returning: announced a return to school -> off the board
//  - declared: underclassman who announced for the draft -> on the board
//  - senior: senior or out of eligibility -> on the board
//  - undeclared: eligible underclassman with no announcement -> on the board only while at least one public
//    big board ranks him, tagged Undeclared; dropped after the January 28 deadline if still undeclared.
const eligibilityRemovals = [];
function eligibilityFor(player) {
  const name = normName(player.name);
  const facts = factsFor(player);
  const ranked = (player.sourceCount || 0) > 0;
  if (facts) {
    const status = facts.status;
    if (status === "ineligible") return { keep: false, reason: "ineligible", status };
    if (status === "returning") return { keep: false, reason: "returning", status };
    if (status === "declared") return { keep: true, status, label: facts.mustDeclare ? "Declared underclassman" : "Declared" };
    if (status === "senior") return { keep: true, status, label: "Senior" };
    if (status === "undeclared") {
      if (afterFinalDeadline) return { keep: false, reason: "undeclared after deadline", status };
      if (!ranked) return { keep: false, reason: "undeclared and unranked", status };
      return { keep: true, status, label: "Undeclared underclassman", undeclared: true };
    }
  }
  // No eligibility facts yet (a player new to the boards): fall back to public signals.
  if (returners.has(name)) return { keep: false, reason: "returning", status: "returning" };
  if (player.futureDraftYear && player.futureDraftYear > 2027) return { keep: false, reason: "ineligible", status: "ineligible" };
  const row = candidateFor(player);
  const classYear = num(row?.class_year);
  if (declared.has(name)) return { keep: true, status: "declared", label: "Declared underclassman" };
  if (classYear != null && classYear >= 4) return { keep: true, status: "senior", label: "Senior" };
  if (classYear != null && classYear <= 2) return { keep: false, reason: "ineligible", status: "ineligible" };
  if (!ranked) return { keep: false, reason: "unverified and unranked", status: "unknown" };
  if (afterFinalDeadline) return { keep: false, reason: "undeclared after deadline", status: "unknown" };
  return { keep: true, status: "unknown", label: "Undeclared underclassman", undeclared: true, unverified: true };
}

function rawProduction(group, row) {
  const games = Math.max(num(row.games) || 0, 1);
  if (group === "QB") return (num(row.pass_yds) || 0) / games + (num(row.pass_td) || 0) * 8;
  if (group === "RB") return ((num(row.rush_yds) || 0) + (num(row.rec_yds) || 0)) / games + ((num(row.rush_td) || 0) + (num(row.rec_td) || 0)) * 6;
  if (group === "WR" || group === "TE") return (num(row.rec_yds) || 0) / games + (num(row.rec_td) || 0) * 7;
  if (group === "OT" || group === "IOL" || group === "K" || group === "P") return null;
  return (num(row.def_tackles) || 0) / games + (num(row.def_sacks) || 0) * 3 + (num(row.def_int) || 0) * 4;
}

const productionRows = [];
for (const row of [...candidates, ...snapshot]) {
  if (!row.player_name || row.player_name === "Team") continue;
  const group = posGroup(row.position);
  const raw = rawProduction(group, row);
  if (raw == null) continue;
  productionRows.push({ name: normName(row.player_name), group, raw });
}
const rawByGroup = new Map();
for (const item of productionRows) {
  if (!rawByGroup.has(item.group)) rawByGroup.set(item.group, []);
  rawByGroup.get(item.group).push(item.raw);
}

const sizeByGroup = new Map();
for (const player of board.players) {
  if (player.heightIn == null || player.weightLbs == null) continue;
  const group = posGroup(player.posGroup || player.position);
  if (!sizeByGroup.has(group)) sizeByGroup.set(group, []);
  sizeByGroup.get(group).push(bmi(player.heightIn, player.weightLbs));
}

const combineByMaster = new Map();
for (const row of combine) {
  if (row.master_player_id) combineByMaster.set(row.master_player_id, row);
}

const kept = [];
for (const player of board.players) {
  const verdict = eligibilityFor(player);
  if (!verdict.keep) {
    eligibilityRemovals.push({ name: player.name, college: player.college, reason: verdict.reason });
    continue;
  }
  const row = candidateFor(player);
  const extra = snapshotByName.get(normName(player.name)) || null;
  const stats = extra || row;
  const group = posGroup(player.posGroup || player.position);
  const classYear = num(row?.class_year);
  const isDeclared = verdict.status === "declared";
  const underclass = Boolean(verdict.undeclared);
  const next = {
    ...player,
    classYear,
    conference: row?.conference || extra?.conference || null,
    games: num(stats?.games),
    passYds: num(stats?.pass_yds),
    passAtt: num(stats?.pass_att),
    rushYds: num(stats?.rush_yds),
    rushTd: num(stats?.rush_td),
    rushAtt: num(stats?.rush_att),
    receptions: num(stats?.receptions),
    recYds: num(stats?.rec_yds),
    recTd: num(stats?.rec_td),
    defSacks: num(stats?.def_sacks),
    defTfl: num(stats?.def_tfl),
    defInt: num(stats?.def_int),
    eligibility: verdict.label,
    undeclared: Boolean(underclass && !isDeclared),
  };
  if (next.age == null && num(extra?.age_at_draft) != null) next.age = num(extra.age_at_draft);
  if (next.productionScore == null && stats) {
    const raw = rawProduction(group, stats);
    const score = percentileRank(rawByGroup.get(group) || [], raw);
    if (score != null) {
      next.productionScore = score;
      next.productionGrade = letter(score);
    }
  }
  if (extra?.production_grade && !next.productionGrade) next.productionGrade = extra.production_grade;
  if (next.athleticScore == null && num(extra?.athletic_composite) != null) next.athleticScore = num(extra.athletic_composite);
  if (next.athleticScore != null && next.athleticismScore == null) {
    next.athleticismScore = next.athleticScore;
    next.athleticismGrade = letter(Math.min(99, next.athleticScore * 10));
  }
  const originalId = additionalStats.get(next.id)?.originalId;
  const collegeEntry = prospectCollege[next.id] || prospectCollege[legacyId(next.id)] || (originalId ? prospectCollege[originalId] : null) || null;
  const measured = prospectSizes[next.id] || prospectSizes[legacyId(next.id)] || {};
  if (next.heightIn == null && measured.ht != null) next.heightIn = measured.ht;
  if (next.weightLbs == null && measured.wt != null) next.weightLbs = measured.wt;
  const minWeight = ["OT", "IOL", "OL", "OT/IOL", "DL", "TE"].includes(group) ? 210 : ["EDGE", "LB", "LB/EDGE", "QB"].includes(group) ? 180 : 160;
  if (next.weightLbs != null && (next.weightLbs < minWeight || next.weightLbs > 400)) next.weightLbs = null;
  next.features = collegeEntry ? collegeEntry.f : null;
  next.compRank = next.aggregatedRank ?? next.averageRank ?? next.sortRank ?? 200;
  next.compGroup = ["S/CB", "LB/EDGE", "OT/IOL"].includes(next.posGroup) ? next.posGroup : group;
  next.archetype = archetypeFor(ratingGroup(next.compGroup), next.features, next.heightIn, next.weightLbs, testForProspect(next));
  const schools = extra?.schools ? extra.schools.split("|").map((item) => item.trim()).filter(Boolean) : [next.college];
  next.schools = schools.length ? schools : [next.college];
  next.transfers = extra?.transfers ? extra.transfers.split("|").map((item) => item.trim()).filter(Boolean) : [];
  next.accolades = extra?.awards ? extra.awards.split("|").map((item) => item.trim()).filter(Boolean) : [];
  if ((next.productionGrade === "A" || next.productionGrade === "A-") && !next.accolades.length) {
    next.accolades.push("Top-tier college production at his position.");
  }
  const bioBits = [];
  if (next.transfers.length) bioBits.push(`${next.name} transferred from ${next.transfers.join("; ")}.`);
  else if (next.schools.length > 1) bioBits.push(`${next.name} has played at ${next.schools.join(" and ")}.`);
  if (group === "QB" && next.passYds != null) bioBits.push("Last season: " + next.passYds.toLocaleString("en-US") + " passing yards" + (next.rushYds && next.rushYds > 0 ? " and " + next.rushYds.toLocaleString("en-US") + " rushing yards" : "") + ".");
  if (collegeEntry && collegeEntry.schools && collegeEntry.schools.length > 1 && !next.schools.length) next.schools = collegeEntry.schools;
  if ((group === "WR" || group === "TE") && next.recYds != null) bioBits.push("Last season: " + (next.receptions != null ? next.receptions + (next.receptions === 1 ? " catch for " : " catches for ") : "") + next.recYds.toLocaleString("en-US") + " receiving yards.");
  if (group === "RB" && next.rushYds != null) bioBits.push("Last season: " + next.rushYds.toLocaleString("en-US") + " rushing yards" + (next.receptions ? " and " + next.receptions + (next.receptions === 1 ? " catch" : " catches") : "") + ".");
  next.bio = bioBits.join(" ");
  next.blurb = next.bio || `${next.college} ${next.position}.`;
  kept.push(next);
}

const aggregated = kept.filter((player) => player.sourceCount >= 2).sort((a, b) => a.averageRank - b.averageRank || a.name.localeCompare(b.name));
aggregated.forEach((player, index) => {
  player.aggregatedRank = index + 1;
});
for (const player of kept) {
  if (player.sourceCount < 2) player.aggregatedRank = null;
}
// NFL projections and NFL-only floor/ceiling comparisons, precomputed from nfl_history.db.
let nflProj = {};
try {
  nflProj = JSON.parse(readFileSync(join(dataDir, "current", "nfl_projections.json"), "utf8")).prospects || {};
} catch {
  nflProj = {};
}
// Real 2027 combine or pro day testing loaded with scripts/apply-testing.mjs.
// It is stored separately so the daily refresh, which rebuilds the board, keeps it.
let testing2027 = {};
try {
  testing2027 = JSON.parse(readFileSync(join(dataDir, "current", "testing_2027.json"), "utf8")).players || {};
} catch {
  testing2027 = {};
}
for (const player of kept) {
  const originalId = additionalStats.get(player.id)?.originalId;
  const t = testing2027[player.id] || testing2027[legacyId(player.id)] || (originalId ? testing2027[originalId] : null);
  if (!t) continue;
  if (t.heightIn != null) player.heightIn = t.heightIn;
  if (t.weightLbs != null) player.weightLbs = t.weightLbs;
  for (const key of ["forty", "tenSplit", "vertical", "broadJump", "cone", "shuttle", "bench"]) {
    if (t[key] != null) player[key] = t[key];
  }
}

// Athleticism: our own athletic score from real combine or pro day testing only (see scripts/profile-tips.mjs).
// When the daily refresh brings in a prospect's drills, the score appears automatically. Untested prospects show
// "Not tested yet" and predicted athleticism is not used anywhere.
let athRef = null;
try {
  athRef = JSON.parse(readFileSync(join(dataDir, "current", "athleticism_reference.json"), "utf8"));
} catch {
  athRef = null;
}
function testedAthleticism(player) {
  // Real combine or pro day testing only. Nothing is predicted; untested prospects have no score.
  return athleticScore(athRef, player.posGroup, {
    forty: player.forty, vertical: player.vertical, broad_jump: player.broadJump,
    cone: player.cone, shuttle: player.shuttle, bench: player.bench, wt: player.weightLbs,
  });
}
for (const player of kept) {
  const originalId = additionalStats.get(player.id)?.originalId;
  const row = nflProj[player.id] || nflProj[legacyId(player.id)] || (originalId ? nflProj[originalId] : null);
  player.floorComp = row?.floor || null;
  player.ceilingComp = row?.ceiling || null;
  player.projectionLine = null;
  const tested = testedAthleticism(player);
  // The older athletic score composite is retired; only our own athletic score is shown.
  player.athleticScore = null;
  player.athleticismScore = tested ? tested.score : null;
  player.athleticismGrade = null;
  player.athleticismLine = tested ? "Athletic score " + tested.score.toFixed(1) + " of 10" : "Athletic score: Not tested yet";
  player.durability = row?.durability || null;
  player.tips = {
    ceiling: row?.ceilingTip || null,
    floor: row?.floorTip || null,
    athleticism: athleticTip(tested),
    archetype: archetypeTip(player.archetype, player.posGroup),
    production: productionTip(player),
    durability: durabilityTip(player.durability),
  };
  delete player.floorCompYear;
  delete player.ceilingCompYear;
}

// Draft trend adjustment: consensus stays the base; a small learned adjustment from 2018-2025 history
// (positional value, size and athleticism of similar draftees, age, class depth) moves players modestly.
let trend = null;
try {
  trend = JSON.parse(readFileSync(join(dataDir, "current", "rank_trend_model.json"), "utf8"));
} catch {
  trend = null;
}
if (trend) {
  const rankedPlayers = kept.filter((player) => player.aggregatedRank != null);
  const depth = {};
  for (const player of rankedPlayers) {
    if (player.aggregatedRank <= 64) {
      const g = athGroup(player.posGroup);
      depth[g] = (depth[g] || 0) + 1;
    }
  }
  const scored = rankedPlayers.map((player) => {
    const cons = player.aggregatedRank;
    const g = athGroup(player.posGroup);
    const row = nflProj[player.id] || nflProj[legacyId(player.id)] || (additionalStats.has(player.id) ? nflProj[additionalStats.get(player.id).originalId] : null);
    const tested = testedAthleticism(player);
    const ath = tested ? tested.score : null;   // predicted athleticism no longer moves anyone
    const values = {
      cons,
      log_cons: Math.log(cons),
      ht: player.heightIn || 0,
      wt: player.weightLbs || 0,
      ath: ath ?? 5.0,
      ath_missing: ath == null ? 1 : 0,
      age: player.age ?? trend.mean[trend.names.indexOf("age")],
      depth: depth[g] || 0,
    };
    for (const pos of trend.positions) values[`pos_${pos}`] = pos === g ? 1 : 0;
    let model = trend.beta[0];
    trend.names.forEach((name, i) => {
      model += trend.beta[i + 1] * (((values[name] ?? 0) - trend.mean[i]) / trend.sd[i]);
    });
    const adj = Math.max(-trend.cap, Math.min(trend.cap, trend.weight * (model - cons)));
    player.consensusRank = cons;
    player.trendAdjustment = Math.round(adj * 100) / 100;
    return { player, score: cons + adj };
  });
  // Keep the sort slots the ranked players already held, so single-source prospects stay interleaved as before.
  const slots = rankedPlayers.map((player) => player.sortRank).sort((a, b) => a - b);
  scored.sort((a, b) => a.score - b.score || a.player.consensusRank - b.player.consensusRank || a.player.name.localeCompare(b.player.name));
  scored.forEach((entry, index) => {
    entry.player.aggregatedRank = index + 1;
    entry.player.sortRank = slots[index];
  });
}
for (const player of kept) {
  if (player.tips) player.tips.rank = rankTip(player);
  delete player.features;
  delete player.compRank;
  delete player.compGroup;
}
// Players no public big board ranks go after every ranked player, ordered by college production.
const isUnranked = (player) => player.sortRank == null || (player.unranked === true && !player.sourceCount);
const rankedSort = kept.filter((player) => !isUnranked(player)).map((player) => player.sortRank);
let tail = (rankedSort.length ? Math.max(...rankedSort) : 0) + 1;
const unrankedKept = kept.filter(isUnranked).sort((a, b) => (b.productionScore ?? -1) - (a.productionScore ?? -1) || a.name.localeCompare(b.name));
for (const player of unrankedKept) {
  player.sortRank = Math.round(tail * 10) / 10;
  player.unranked = true;
  tail += 1;
}
kept.sort((a, b) => a.sortRank - b.sortRank || a.name.localeCompare(b.name));

const allstarPath = join(dataDir, "current", "allstar_games.json");
let allstarPlayers = [];
try {
  allstarPlayers = JSON.parse(readFileSync(allstarPath, "utf8")).players || [];
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const allstarById = new Map(allstarPlayers.map((row) => [row.id, row]));
for (const player of kept) {
  const originalId = additionalStats.get(player.id)?.originalId;
  const sameName = allstarPlayers.filter((row) => normName(row.name) === normName(player.name));
  const entry = allstarById.get(player.id) || (originalId ? allstarById.get(originalId) : null)
    || sameName.find((row) => normSchool(row.college) === normSchool(player.college))
    || (sameName.length === 1 ? sameName[0] : null);
  // Data only: an empty list means no 2027 all-star participation was found.
  player.allstar_games = entry ? entry.allstar_games : [];
}

board.players = kept;
board.eligibilityUpdatedAt = eligibility.updatedAt;
board.eligibilityNote = eligibility.note;
writeFileSync(join(dataDir, "board.json"), JSON.stringify(board));

const meta = JSON.parse(readFileSync(join(dataDir, "meta.json"), "utf8"));
meta.boardPlayers = kept.length;
meta.aggregatedPlayers = kept.filter((player) => player.aggregatedRank != null).length;
meta.eligibilityUpdatedAt = eligibility.updatedAt;
meta.eligibilityNote = eligibility.note;
writeFileSync(join(dataDir, "meta.json"), JSON.stringify(meta, null, 2));

const removalCounts = {};
for (const row of eligibilityRemovals) removalCounts[row.reason] = (removalCounts[row.reason] || 0) + 1;
console.log(`profiles: ${kept.length} eligible players, ${aggregated.length} aggregated, deadline passed ${afterDeadline}, final deadline passed ${afterFinalDeadline}`);
console.log(`eligibility removals: ${eligibilityRemovals.length} ${JSON.stringify(removalCounts)}`);
writeFileSync(join(dataDir, "generated", "eligibility_removals.json"), JSON.stringify(eligibilityRemovals, null, 1));
