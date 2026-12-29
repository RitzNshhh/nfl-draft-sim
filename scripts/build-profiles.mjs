import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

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

function archetype(player) {
  const group = player.posGroup;
  const height = player.heightIn;
  const weight = player.weightLbs;
  if (group === "QB") return player.productionScore != null && player.productionScore >= 80 ? "Productive passer" : "Quarterback";
  if (group === "RB") return weight != null && weight >= 220 ? "Power back" : "Running back";
  if (group === "WR") {
    if (height != null && height >= 75 && (weight == null || weight >= 205)) return "Outside receiver";
    if (weight != null && weight <= 190) return "Slot receiver";
    return "Receiver";
  }
  if (group === "TE") return weight != null && weight >= 250 ? "Inline tight end" : "Move tight end";
  if (group === "OT") return "Offensive tackle";
  if (group === "IOL") return "Interior offensive line";
  if (group === "EDGE") return "Edge rusher";
  if (group === "DL") return weight != null && weight >= 310 ? "Interior defensive line" : "Defensive lineman";
  if (group === "LB") return "Linebacker";
  if (group === "CB") return "Cornerback";
  if (group === "S") return "Safety";
  return player.position || "Prospect";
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
  const rank = player.aggregatedRank ?? player.averageRank ?? 180;
  score += Math.min(90, Math.abs(rank - (comp.pick || 180))) * 0.7;
  if (player.heightIn != null && comp.height != null) score += Math.abs(player.heightIn - comp.height) * 2.4;
  else score += 5;
  if (player.weightLbs != null && comp.weight != null) score += Math.abs(player.weightLbs - comp.weight) * 0.2;
  else score += 4;
  if (player.ras != null && comp.ras != null) score += Math.abs(player.ras - comp.ras) * 2.8;
  else if (player.athleticismScore != null && comp.ras != null) score += Math.abs(player.athleticismScore / 10 - comp.ras) * 1.4;
  if (player.productionScore != null) score += Math.abs(player.productionScore - expectedProduction(comp.pick || 180)) * 0.28;
  if (player.conference && POWER.has(player.conference) && (comp.pick || 180) > 120) score += 4;
  if (player.pedigreeScore != null) score += Math.abs(player.pedigreeScore - ((comp.pick || 180) <= 32 ? 72 : 48)) * 0.08;
  return score;
}

function compLabel(comp) {
  return `${comp.name}, ${comp.year}, ${comp.college || "college"}`;
}

function closeComps(player, groupPool) {
  const scored = groupPool
    .filter((comp) => player.heightIn == null || comp.height == null || Math.abs(player.heightIn - comp.height) <= 3)
    .map((comp) => ({ comp, score: similarity(player, comp) }))
    .sort((a, b) => a.score - b.score);
  const best = scored[0]?.score ?? 0;
  const band = scored.filter((item) => item.score <= best + 12).slice(0, 10);
  return (band.length >= 4 ? band : scored.slice(0, 8)).map((item) => item.comp);
}

const board = JSON.parse(readFileSync(join(dataDir, "board.json"), "utf8"));
const eligibility = JSON.parse(readFileSync(join(dataDir, "eligibility.json"), "utf8"));
const candidates = readCsv(join(dataDir, "current", "prospect_candidates_2027.csv"));
const history = readCsv(join(dataDir, "current", "draft_picks_history.csv"));
const combine = readCsv(join(dataDir, "current", "combine_pro_day.csv"));

const candidateByName = new Map();
for (const row of candidates) {
  if (!row.player_name || row.player_name === "Team") continue;
  const key = normName(row.player_name);
  if (!candidateByName.has(key)) candidateByName.set(key, []);
  candidateByName.get(key).push(row);
}

const declared = new Set((eligibility.declared || []).map((row) => normName(row.name)));
const returners = new Set((eligibility.returners || []).map((row) => normName(typeof row === "string" ? row : row.name)));

function candidateFor(player) {
  const rows = candidateByName.get(normName(player.name)) || [];
  return rows.find((row) => normSchool(row.school) === normSchool(player.college)) || rows[0] || null;
}

function eligible(player) {
  const name = normName(player.name);
  if (returners.has(name)) return false;
  const row = candidateFor(player);
  const classYear = num(row?.class_year);
  if (classYear != null && classYear >= 4) return true;
  if (declared.has(name)) return true;
  return false;
}

const combineByMaster = new Map();
for (const row of combine) {
  if (row.master_player_id) combineByMaster.set(row.master_player_id, row);
}

const pool = history
  .filter((row) => {
    const year = num(row.season);
    return year != null && year >= 2012 && year <= 2022 && row.player_name;
  })
  .map((row) => {
    const meas = combineByMaster.get(row.master_player_id);
    return {
      name: row.player_name,
      year: num(row.season),
      college: row.college,
      pos: posGroup((row.position === "DB" || row.position === "OL" || row.position === "DL") && meas?.pos ? meas.pos : (row.position || row.category)),
      pick: num(row.pick) || 260,
      height: meas ? num(meas.ht_in) : null,
      weight: meas ? num(meas.wt_lbs) : null,
      ras: meas ? num(meas.ras_composite) : null,
      outcome: outcome(row),
    };
  })
  .filter((row) => (row.outcome > 0 || row.pick <= 100) && row.height != null && row.weight != null);

const kept = [];
for (const player of board.players) {
  if (!eligible(player)) continue;
  const row = candidateFor(player);
  const next = {
    ...player,
    classYear: num(row?.class_year),
    conference: row?.conference || null,
    eligibility: declared.has(normName(player.name)) ? "Declared underclassman" : "Senior",
  };
  const group = posGroup(next.posGroup || next.position);
  const groupPool = pool.filter((comp) => comp.pos === group);
  const ranked = closeComps(next, groupPool);
  const byOutcome = [...ranked].sort((a, b) => a.outcome - b.outcome || a.pick - b.pick);
  const floor = byOutcome[0] || null;
  const ceiling = byOutcome[byOutcome.length - 1] || null;
  next.archetype = archetype(next);
  next.floorComp = floor ? compLabel(floor) : null;
  next.ceilingComp = ceiling && floor && ceiling.name !== floor.name ? compLabel(ceiling) : null;
  const rankBit = next.aggregatedRank ? `aggregated rank ${next.aggregatedRank}` : "listed on one public board";
  const prod = next.productionGrade ? `college production ${next.productionGrade}` : "college production pending";
  const sizeBit = next.heightIn != null && next.weightLbs != null ? `${next.heightIn} inches and ${next.weightLbs} pounds` : "size pending";
  next.bio = `${next.name} is a ${next.eligibility.toLowerCase()} ${next.position} from ${next.college}. The snapshot lists ${rankBit}, ${prod}, and ${sizeBit}.`;
  next.accolades = [];
  if (next.productionGrade === "A" || next.productionGrade === "A-") next.accolades.push(`College production is in the top band for ${next.posGroup}.`);
  next.schools = [next.college];
  next.transfers = [];
  next.blurb = `${next.college} ${next.position}, ${rankBit}, ${prod}, ${next.ras != null ? `athletic test ${next.ras}` : "testing pending"}.`;
  kept.push(next);
}

const aggregated = kept.filter((player) => player.sourceCount >= 2).sort((a, b) => a.averageRank - b.averageRank || a.name.localeCompare(b.name));
aggregated.forEach((player, index) => {
  player.aggregatedRank = index + 1;
});
for (const player of kept) {
  if (player.sourceCount < 2) player.aggregatedRank = null;
}
kept.sort((a, b) => a.sortRank - b.sortRank || a.name.localeCompare(b.name));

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

console.log(`profiles: ${kept.length} eligible players, ${aggregated.length} aggregated`);
