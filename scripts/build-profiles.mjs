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
  if (player.ras != null && comp.ras != null) score += Math.abs(player.ras - comp.ras) * 2.2;
  if (player.productionScore != null) score += Math.abs(player.productionScore - expectedProduction(comp.pick || 180)) * 0.22;
  if (player.conference && POWER.has(player.conference) && (comp.pick || 180) > 120) score += 3;
  return score;
}

function compLabel(comp) {
  return `${comp.name}, ${comp.year}, ${comp.college || "college"}`;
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
const compHistory = JSON.parse(readFileSync(join(dataDir, "current", "comp_history.json"), "utf8")).players;
let prospectCollege = {};
try {
  prospectCollege = JSON.parse(readFileSync(join(dataDir, "current", "prospect_college.json"), "utf8")).prospects || {};
} catch {
  prospectCollege = {};
}

const bmiOf = (h, w) => (h && w ? (w / (h * h)) * 703 : null);
const val = (f, k) => (f && f[k] != null && Number.isFinite(f[k]) ? f[k] : null);

// Blend the latest season with the career line (career spans every school).
function blended(entry, key) {
  if (!entry) return null;
  const last = val(entry.last, key);
  const career = val(entry.career, key);
  if (last == null) return career;
  if (career == null) return last;
  return last * 0.5 + career * 0.5;
}

function qbStyle(entry) {
  if (!entry) return null;
  // Career rushing profile (across schools) decides the running style.
  const ry = val(entry.career, "ryds_pg") ?? val(entry.last, "ryds_pg");
  const ra = val(entry.career, "ratt_pg") ?? val(entry.last, "ratt_pg");
  const share = val(entry.career, "rush_share") ?? val(entry.last, "rush_share");
  if (ry == null) return null;
  if (ry >= 35 || (ra != null && ra >= 10 && ry >= 25) || (share != null && share >= 0.14)) return 3; // dual-threat
  if (ry >= 16 || (ra != null && ra >= 6.5 && ry >= 12)) return 2; // scrambler
  return 1; // pocket
}

function archetypeFor(group, entry, height, weight) {
  const f = entry ? entry.career : null;
  if (group === "QB") {
    if (!entry) return weight != null && weight <= 212 ? "Scrambler" : "Pocket passer";
    const style = qbStyle(entry);
    if (style === 3) return "Dual-threat quarterback";
    if (style === 2) return "Scrambler";
    const ypa = val(entry.career, "ypa") ?? blended(entry, "ypa");
    const td = val(entry.career, "td_rate") ?? blended(entry, "td_rate");
    const cmp = val(entry.career, "cmp") ?? blended(entry, "cmp");
    if (ypa != null && ypa >= 8.25 && td != null && td >= 0.068) return "Gunslinger";
    if (ypa != null && ypa < 7.45 && (td == null || td < 0.058) && (cmp == null || cmp < 0.66)) return "Game manager";
    return "Pocket passer";
  }
  if (group === "RB") {
    const recPg = blended(entry, "rec_pg");
    const recShare = blended(entry, "recyds_share");
    if ((recPg != null && recPg >= 2.4) || (recShare != null && recShare >= 0.2)) return "Receiving back";
    if (weight != null && weight >= 220) return "Power back";
    if (weight != null && weight <= 207) return "Speed back";
    return "Early-down back";
  }
  if (group === "WR") {
    const ypr = blended(entry, "ypr");
    const recPg = blended(entry, "rec_pg");
    if (height != null && height <= 70 && (ypr == null || ypr < 15)) return "Slot receiver";
    if (ypr != null && ypr >= 15.5) return "Deep threat";
    if (height != null && height <= 71 && (recPg == null || recPg >= 4)) return "Slot receiver";
    if (ypr != null) return "Possession receiver";
    return height != null && height >= 75 ? "Deep threat" : "Possession receiver";
  }
  if (group === "TE") {
    const recPg = blended(entry, "rec_pg");
    if (recPg != null && recPg >= 3.2) return "Receiving tight end";
    if (weight != null && weight >= 252) return "Inline tight end";
    return recPg != null ? "Move tight end" : "Receiving tight end";
  }
  if (group === "OT") return weight != null && weight >= 325 ? "Power tackle" : "Pass-protection tackle";
  if (group === "IOL" || group === "OL") return weight != null && weight >= 320 ? "Power interior lineman" : "Interior offensive line";
  if (group === "EDGE") {
    if (weight != null && weight >= 265) return "Power rusher";
    return "Speed rusher";
  }
  if (group === "DL") {
    const sack = blended(entry, "sack_pg");
    const tfl = blended(entry, "tfl_pg");
    if (weight != null && weight >= 318) return "Run stuffer";
    if ((sack != null && sack >= 0.3) || (tfl != null && tfl >= 0.7)) return "Penetrator";
    if (weight != null && weight >= 305 && (tfl == null || tfl < 0.5)) return "Run stuffer";
    return weight != null && weight <= 296 ? "Penetrator" : "Defensive lineman";
  }
  if (group === "LB") {
    const sack = blended(entry, "sack_pg");
    const tfl = blended(entry, "tfl_pg");
    const pd = blended(entry, "pd_pg");
    const int = blended(entry, "int_pg");
    if ((sack != null && sack >= 0.3) || (tfl != null && tfl >= 0.9)) return "Pressure linebacker";
    if ((int != null && int >= 0.15) || (pd != null && pd >= 0.35)) return "Coverage linebacker";
    return "Off-ball linebacker";
  }
  if (group === "CB" || group === "DB") return height != null && height <= 70 ? "Slot corner" : "Boundary corner";
  if (group === "S") {
    const tkl = blended(entry, "tkl_pg");
    if (weight != null && weight >= 210) return "Box safety";
    if (tkl != null && tkl >= 5.5 && (weight == null || weight >= 202)) return "Box safety";
    return "Deep safety";
  }
  return group;
}

// Feature distances: [key, scale, weight]
const FEATURES = {
  QB: [["ryds_pg", 12, 3.0], ["ratt_pg", 3, 1.5], ["rush_share", 0.05, 1.5], ["ypa", 0.7, 1.6], ["cmp", 0.04, 1.0], ["td_rate", 0.018, 1.0], ["int_rate", 0.008, 0.6]],
  RB: [["rec_pg", 1.0, 2.2], ["recyds_share", 0.07, 1.6], ["ypc", 0.6, 1.0], ["scrim_ypg", 25, 1.2]],
  WR: [["ypr", 2.2, 2.2], ["rec_pg", 1.6, 1.6], ["mkt", 0.08, 1.4], ["td_share", 0.06, 0.8], ["recyds_pg", 25, 1.0]],
  TE: [["rec_pg", 1.3, 2.2], ["ypr", 2.0, 1.2], ["mkt", 0.06, 1.0]],
  EDGE: [["sack_pg", 0.22, 2.2], ["tfl_pg", 0.35, 1.6], ["tkl_pg", 1.5, 0.6]],
  DL: [["sack_pg", 0.2, 2.0], ["tfl_pg", 0.3, 1.8], ["tkl_pg", 1.5, 0.6]],
  LB: [["sack_pg", 0.18, 1.6], ["tfl_pg", 0.3, 1.4], ["pd_pg", 0.15, 1.0], ["int_pg", 0.1, 1.0], ["tkl_pg", 1.8, 0.8]],
  CB: [["pd_pg", 0.25, 1.6], ["int_pg", 0.12, 1.4], ["tkl_pg", 1.2, 0.5]],
  S: [["tkl_pg", 1.5, 1.6], ["int_pg", 0.12, 1.2], ["pd_pg", 0.2, 1.0]],
};
FEATURES.DB = FEATURES.CB;

function featureDistance(group, a, b) {
  const spec = FEATURES[group];
  if (!spec || !a || !b) return null;
  let sum = 0, wsum = 0;
  for (const [key, scale, weight] of spec) {
    const x = blended(a, key), y = blended(b, key);
    if (x == null || y == null) continue;
    sum += Math.min(3, Math.abs(x - y) / scale) * weight;
    wsum += weight;
  }
  if (!wsum) return null;
  return sum / wsum;
}

const ADJACENT = {
  Gunslinger: ["Pocket passer"],
  "Pocket passer": ["Gunslinger", "Game manager", "Scrambler"],
  "Game manager": ["Pocket passer"],
  Scrambler: ["Dual-threat quarterback", "Pocket passer"],
  "Dual-threat quarterback": ["Scrambler"],
  "Deep threat": ["Possession receiver"],
  "Possession receiver": ["Deep threat", "Slot receiver"],
  "Slot receiver": ["Possession receiver"],
  "Power back": ["Early-down back"],
  "Speed back": ["Early-down back", "Receiving back"],
  "Early-down back": ["Power back", "Speed back"],
  "Receiving back": ["Speed back", "Early-down back"],
  "Move tight end": ["Receiving tight end", "Inline tight end"],
};

// Generational careers: allowed as a ceiling only for a top-3 prospect with a very close match.
const GENERATIONAL = new Set([
  "Patrick Mahomes", "Lamar Jackson", "Josh Allen", "Russell Wilson", "Aaron Donald", "Myles Garrett", "T.J. Watt",
  "J.J. Watt", "Khalil Mack", "Tyreek Hill", "Justin Jefferson", "Ja'Marr Chase", "Bobby Wagner", "Micah Parsons",
  "Travis Kelce", "Christian McCaffrey",
]);

function outcomeScore(c) {
  return (c.wav || 0) / Math.max(c.seasons || 1, 1) * 10 + (c.pb || 0) * 3 + (c.ap || 0) * 3;
}

const historyPool = compHistory
  .filter((c) => c.ht != null && c.wt != null)
  .map((c) => ({ ...c, outcome: outcomeScore(c), archetype: archetypeFor(c.pos, c.f, c.ht, c.wt) }));

function poolFor(group) {
  if (group === "OT") return historyPool.filter((c) => c.pos === "OT" || c.pos === "OL");
  if (group === "IOL" || group === "OL" || group === "OT/IOL") return historyPool.filter((c) => c.pos === "IOL" || c.pos === "OL" || (group === "OL" && c.pos === "OT"));
  if (group === "CB") return historyPool.filter((c) => c.pos === "CB" || c.pos === "DB");
  if (group === "S") return historyPool.filter((c) => c.pos === "S" || c.pos === "DB");
  if (group === "DB" || group === "S/CB") return historyPool.filter((c) => ["CB", "S", "DB"].includes(c.pos));
  if (group === "LB/EDGE") return historyPool.filter((c) => ["LB", "EDGE"].includes(c.pos));
  return historyPool.filter((c) => c.pos === group);
}

function bodyDistance(p, c) {
  let d = 0;
  const dh = p.heightIn != null ? Math.abs(p.heightIn - c.ht) : 1;
  const dw = p.weightLbs != null ? Math.abs(p.weightLbs - c.wt) : 8;
  d += dh * 2.4 + dw * 0.22;
  const pb = bmiOf(p.heightIn, p.weightLbs), cb = bmiOf(c.ht, c.wt);
  if (pb != null && cb != null) d += Math.abs(pb - cb) * 1.2;
  if (p.forty != null && c.forty != null) d += Math.abs(p.forty - c.forty) * 6;
  return d;
}

function stylePenalty(group, player, comp) {
  if (!player.archetype || !comp.archetype || player.archetype === comp.archetype) return 0;
  if (group === "QB") {
    const a = qbStyle(player.features), b = qbStyle(comp.f);
    if (a != null && b != null && a !== b) return 14 + Math.abs(a - b) * 10; // different rushing style
    const passStyles = new Set(["Gunslinger", "Pocket passer", "Game manager"]);
    if (passStyles.has(player.archetype) && passStyles.has(comp.archetype)) return 9;
  }
  if ((ADJACENT[player.archetype] || []).includes(comp.archetype)) return 6;
  return 16;
}

function similarityScore(player, comp, group) {
  let score = bodyDistance(player, comp);
  score += stylePenalty(group, player, comp);
  const fd = featureDistance(group, player.features, comp.f);
  if (fd != null) score += fd * 5;
  else if (FEATURES[group] && player.features) score += 4;
  const rank = player.compRank ?? 200;
  score += Math.min(120, Math.abs(rank - (comp.pick || 220))) * 0.06;
  return score;
}

function pickComparisons(player, group) {
  const pool = poolFor(group);
  if (!pool.length) return { floor: null, ceiling: null, archetype: player.archetype };
  const windows = [[2, 18], [3, 26], [4, 36], [6, 60]];
  let candidates = [];
  for (const [hTol, wTol] of windows) {
    candidates = pool.filter((c) => (player.heightIn == null || Math.abs(player.heightIn - c.ht) <= hTol)
      && (player.weightLbs == null || Math.abs(player.weightLbs - c.wt) <= wTol));
    if (candidates.length >= 12) break;
  }
  // Style gate: keep the same rushing style for QBs and avoid clearly different archetypes when possible.
  if (group === "QB" && player.features) {
    const style = qbStyle(player.features);
    const same = candidates.filter((c) => c.f && qbStyle(c.f) === style);
    if (same.length >= 6) candidates = same;
    else {
      const near = candidates.filter((c) => c.f && Math.abs(qbStyle(c.f) - style) <= 1);
      if (near.length >= 6) candidates = near;
    }
  } else {
    const same = candidates.filter((c) => c.archetype === player.archetype);
    const near = candidates.filter((c) => c.archetype === player.archetype || (ADJACENT[player.archetype] || []).includes(c.archetype));
    if (same.length >= 8) candidates = same;
    else if (near.length >= 8) candidates = near;
  }
  if (FEATURES[group] && player.features) {
    const defensive = ["EDGE", "DL", "LB", "CB", "S", "DB"].includes(group);
    const withFeatures = candidates.filter((c) => c.f && (!defensive || c.f.career.def_known || c.f.career.int_pg != null));
    if (withFeatures.length >= 8) candidates = withFeatures;
  }
  const scored = candidates
    .map((comp) => ({ comp, score: similarityScore(player, comp, group) }))
    .sort((a, b) => a.score - b.score);
  const best = scored[0]?.score ?? 0;
  let band = scored.filter((s) => s.score <= best + 7).slice(0, 16);
  if (band.length < 6) band = scored.slice(0, 10);
  const rank = player.compRank ?? 200;
  const topProspect = (player.aggregatedRank ?? 99) <= 3;
  const floorPool = band.filter((s) => s.comp.outcome <= 22 || s.comp.wav / Math.max(s.comp.seasons, 1) < 2.5);
  const floorChoices = (floorPool.length ? floorPool : band).slice().sort((a, b) => a.score - b.score || a.comp.outcome - b.comp.outcome);
  // realistic floor: the closest underperformer, preferring one drafted in a similar range
  const floor = (floorChoices.find((s) => s.comp.pick <= Math.max(rank * 2.5, rank + 60)) || floorChoices[0])?.comp || null;
  const ceilingChoices = band
    .filter((s) => !floor || s.comp.name !== floor.name)
    .filter((s) => topProspect || !GENERATIONAL.has(s.comp.name))
    .filter((s) => s.score <= best + 7)
    .sort((a, b) => b.comp.outcome - a.comp.outcome || a.score - b.score);
  const sameArchetype = ceilingChoices.filter((s) => s.comp.archetype === player.archetype);
  let ceiling = (sameArchetype.length && sameArchetype[0].comp.outcome >= 35 ? sameArchetype[0] : ceilingChoices[0])?.comp || null;
  if (floor && (!ceiling || ceiling.outcome <= floor.outcome)) {
    // Widen slightly so the ceiling is a better outcome than the floor, staying in the same style and body range.
    const wider = scored
      .filter((s) => s.comp.name !== floor.name)
      .filter((s) => s.score <= best + 12)
      .filter((s) => (player.aggregatedRank ?? 99) <= 3 || !GENERATIONAL.has(s.comp.name))
      .filter((s) => !player.archetype || s.comp.archetype === player.archetype || (ADJACENT[player.archetype] || []).includes(s.comp.archetype))
      .filter((s) => s.comp.outcome > floor.outcome)
      .sort((a, b) => a.score - b.score);
    const bestOutcome = wider.sort((a, b) => b.comp.outcome - a.comp.outcome || a.score - b.score)[0]?.comp || null;
    ceiling = bestOutcome;
  }
  if (ceiling && floor && ceiling.outcome <= floor.outcome) ceiling = null;
  if (!ceiling && floor) {
    // Last resort: the best career among same-position players of similar size, so no profile is left without a ceiling.
    const loose = pool
      .filter((c) => c.name !== floor.name && c.outcome > floor.outcome)
      .filter((c) => (player.aggregatedRank ?? 99) <= 3 || !GENERATIONAL.has(c.name))
      .filter((c) => (player.heightIn == null || Math.abs(player.heightIn - c.ht) <= 3) && (player.weightLbs == null || Math.abs(player.weightLbs - c.wt) <= 25))
      .map((c) => ({ comp: c, score: similarityScore(player, c, group) }))
      .sort((a, b) => b.comp.outcome - a.comp.outcome || a.score - b.score);
    ceiling = loose[0]?.comp || null;
  }
  return { floor, ceiling };
}

const board = JSON.parse(readFileSync(join(dataDir, "board.json"), "utf8"));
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
const afterDeadline = new Date().toISOString().slice(0, 10) > deadline;

function candidateFor(player) {
  const rows = candidateByName.get(normName(player.name)) || [];
  return rows.find((row) => normSchool(row.school) === normSchool(player.college)) || rows[0] || null;
}

function eligible(player) {
  const name = normName(player.name);
  if (returners.has(name)) return false;
  const row = candidateFor(player);
  const classYear = num(row?.class_year);
  const isDeclared = declared.has(name);
  if (classYear != null && classYear >= 4) return true;
  if (isDeclared) return true;
  if (classYear != null && classYear <= 2) return false;
  if (afterDeadline && classYear != null && classYear < 4 && !isDeclared) return false;
  return true;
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
  if (!eligible(player)) continue;
  const row = candidateFor(player);
  const extra = snapshotByName.get(normName(player.name)) || null;
  const stats = extra || row;
  const group = posGroup(player.posGroup || player.position);
  const classYear = num(row?.class_year);
  const isDeclared = declared.has(normName(player.name));
  const underclass = classYear != null && classYear < 4;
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
    eligibility: isDeclared ? "Declared underclassman" : underclass ? "Undeclared underclassman" : classYear != null && classYear >= 4 ? "Senior" : "Projected draftable",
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
  if (next.ras == null && num(extra?.athletic_composite) != null) next.ras = num(extra.athletic_composite);
  if (next.ras != null && next.athleticismScore == null) {
    next.athleticismScore = next.ras;
    next.athleticismGrade = letter(Math.min(99, next.ras * 10));
  }
  const collegeEntry = prospectCollege[next.id] || null;
  const minWeight = ["OT", "IOL", "OL", "OT/IOL", "DL", "TE"].includes(group) ? 210 : ["EDGE", "LB", "LB/EDGE", "QB"].includes(group) ? 180 : 160;
  if (next.weightLbs != null && (next.weightLbs < minWeight || next.weightLbs > 400)) next.weightLbs = null;
  next.features = collegeEntry ? collegeEntry.f : null;
  next.compRank = next.aggregatedRank ?? next.averageRank ?? next.sortRank ?? 200;
  next.archetype = archetypeFor(group, next.features, next.heightIn, next.weightLbs);
  const { floor, ceiling } = pickComparisons(next, group);
  next.floorComp = floor ? compLabel(floor) : null;
  next.ceilingComp = ceiling ? compLabel(ceiling) : null;
  const schools = extra?.schools ? extra.schools.split("|").map((item) => item.trim()).filter(Boolean) : [next.college];
  next.schools = schools.length ? schools : [next.college];
  next.transfers = extra?.transfers ? extra.transfers.split("|").map((item) => item.trim()).filter(Boolean) : [];
  next.accolades = extra?.awards ? extra.awards.split("|").map((item) => item.trim()).filter(Boolean) : [];
  if ((next.productionGrade === "A" || next.productionGrade === "A-") && !next.accolades.length) {
    next.accolades.push(`College production is in the top band for ${next.posGroup}.`);
  }
  const bioBits = [];
  if (next.transfers.length) bioBits.push(`${next.name} moved from ${next.transfers.join("; ")}.`);
  else if (next.schools.length > 1) bioBits.push(`${next.name} has played at ${next.schools.join(" and ")}.`);
  if (group === "QB" && next.passYds != null) bioBits.push(`The latest college season lists ${next.passYds} passing yards and ${next.rushYds ?? 0} rushing yards.`);
  if (collegeEntry && collegeEntry.schools && collegeEntry.schools.length > 1 && !next.schools.length) next.schools = collegeEntry.schools;
  if ((group === "WR" || group === "TE") && next.recYds != null) bioBits.push(`The latest college season lists ${next.receptions ?? 0} catches for ${next.recYds} yards.`);
  if (group === "RB" && next.rushYds != null) bioBits.push(`The latest college season lists ${next.rushYds} rushing yards and ${next.receptions ?? 0} catches.`);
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
for (const player of kept) {
  delete player.features;
  delete player.compRank;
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

console.log(`profiles: ${kept.length} eligible players, ${aggregated.length} aggregated, deadline passed ${afterDeadline}`);
