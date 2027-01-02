// Finer playing-style archetypes and a unique, global assignment of floor and ceiling comparisons.
const finite = (x) => typeof x === "number" && Number.isFinite(x);
const bmi = (h, w) => (h && w ? (w / (h * h)) * 703 : null);

function blend(entry, key) {
  if (!entry) return null;
  const a = entry.last?.[key], b = entry.career?.[key];
  if (finite(a) && finite(b)) return a * 0.5 + b * 0.5;
  if (finite(a)) return a;
  if (finite(b)) return b;
  return null;
}

export function qbStyle(entry, pro = false) {
  if (!entry) return null;
  const c = entry.career || {};
  if (!finite(c.ryds_pg)) return null;
  const ry = c.ryds_pg;
  const ra = finite(c.rush_att) ? c.rush_att : c.ratt_pg;
  const share = c.rush_share;
  if (ry >= (pro ? 28 : 35) || (finite(ra) && ra >= 10 && ry >= 25) || (finite(share) && share >= 0.14)) return 3;
  if (ry >= (pro ? 13 : 16) || (finite(ra) && ra >= 6.5 && ry >= 12)) return 2;
  return 1;
}

export function archetypeFor(group, entry, height, weight, test = {}) {
  const v = (k) => blend(entry, k);
  const h = height ?? null, w = weight ?? null;
  const b = bmi(h, w);
  const forty = finite(test.forty) ? test.forty : null;
  const cone = finite(test.cone) ? test.cone : null;
  const pro = Boolean(entry?.isPro);
  const ge = (x, t) => x != null && x >= t;
  const le = (x, t) => x != null && x <= t;

  if (group === "QB") {
    if (!entry) return le(w, 205) && le(h, 73) ? "Scrambler" : "Pocket passer";
    const style = qbStyle(entry, pro);
    if (style === 3) return "Dual-threat quarterback";
    if (style === 2) return "Scrambler";
    const c = entry.career || {};
    const ypa = finite(c.ypa) ? c.ypa : v("ypa");
    const td = finite(c.td_rate) ? c.td_rate : v("td_rate");
    const cmp = finite(c.cmp) ? c.cmp : v("cmp");
    if (pro) {
      if (ge(ypa, 7.3) && ge(td, 0.043)) return "Gunslinger";
      if (ypa != null && ypa < 6.6 && (td == null || td < 0.035)) return "Game manager";
      return "Pocket passer";
    }
    if ((ge(ypa, 8.25) && ge(td, 0.068)) ||
        (ge(ypa, 8.0) && ge(td, 0.058)) ||
        (ge(ypa, 8.6) && !ge(cmp, 0.7))) return "Gunslinger";
    if (ypa != null && ypa < 7.45 && (td == null || td < 0.058) && (cmp == null || cmp < 0.66)) return "Game manager";
    return "Pocket passer";
  }

  if (group === "RB") {
    const rec = v("rec_pg"), share = v("recyds_share"), ypc = v("ypc"), rush = v("rush_ypg");
    const receiving = ge(rec, pro ? 3.0 : 2.4) || ge(share, pro ? 0.28 : 0.2);
    if (receiving && ge(rush, 55) && (ge(w, 210) || ge(v("scrim_ypg"), 105))) return "All-purpose back";
    if (receiving) return "Receiving back";
    if (ge(w, 220) || (ge(w, 214) && ge(b, 31.5))) return "Power back";
    if (le(w, 207) || (le(forty, 4.42) && le(w, 219)) || (ge(ypc, 6.2) && le(w, 217))) return "Home-run back";
    return "Early-down back";
  }

  if (group === "WR") {
    const ypr = v("ypr"), rec = v("rec_pg"), ypg = v("recyds_pg");
    const share = v("mkt") ?? v("catch_share");
    const tdShare = v("mkt_td");
    const big = ge(h, 74) && ge(w, 209);
    const dominant = (ge(share, pro ? 0.19 : 0.26) && (ge(ypg, 70) || ge(rec, 5))) || (ge(ypg, 85) && ge(rec, 5));
    if (big && dominant && ge(rec, 4.4) && ge(ypr, 12.5) && le(ypr, pro ? 19 : 18.8) &&
        (tdShare == null || ge(tdShare, 0.22) || ge(v("td_share"), 0.08) || pro)) return "Alpha X receiver";
    if (le(h, 70) || (le(h, 72) && (ypr == null || ypr < 16)) ||
        (le(h, 73) && le(ypr, 13.8) && ge(rec, 4.8))) return "Slot/separator";
    if (ge(ypr, 16)) return "Deep threat";
    if (ypr != null) return "Possession receiver";
    if (ge(h, 75) && le(forty, 4.45)) return "Deep threat";
    return "Possession receiver";
  }

  if (group === "TE") {
    const rec = v("rec_pg"), ypr = v("ypr"), carries = v("rush_rec_pg");
    if ((ge(carries, 1.2) && le(w, 255)) || (le(h, 76) && le(w, 248))) return "Move tight end/H-back";
    if (ge(rec, pro ? 3.8 : 3.2) || (ge(rec, 2.5) && ge(ypr, 14) && !ge(w, 260))) return "Receiving tight end";
    if (ge(w, 253) || (ge(b, 30.5) && ge(w, 248))) return "Inline tight end";
    if (le(forty, 4.6) && le(w, 252)) return "Receiving tight end";
    return "Move tight end/H-back";
  }

  if (group === "OT" || group === "IOL" || group === "OL" || group === "OT/IOL") {
    const tackle = group === "OT" || (group === "OL" && ge(h, 77));
    const agile = le(cone, tackle ? 7.65 : 7.6) || le(forty, tackle ? 5.0 : 5.05) || ge(test.athleticScore, 8.7);
    if (tackle) {
      if (ge(w, 322) || (ge(w, 318) && ge(b, 38))) return "Power tackle";
      if (ge(h, 79)) return "Pass-protection tackle";
      if ((le(w, 306) && le(b, 36.8)) || (le(b, 36.3) && le(w, 315))) return "Athletic zone tackle";
      if (agile && le(w, 305)) return "Athletic zone tackle";
      return "Pass-protection tackle";
    }
    if (ge(w, 320) || ge(b, 39)) return "Mauling interior lineman";
    if (le(w, 303) || le(b, 36.7)) return "Athletic zone interior lineman";
    return "Pass-protection interior lineman";
  }

  if (group === "EDGE") {
    const sack = v("sack_pg"), tfl = v("tfl_pg"), tkl = v("tkl_pg");
    const pd = (v("pd_pg") || 0) + (v("int_pg") || 0);
    if (ge(w, 264) || (ge(w, 259) && ge(b, 31.8))) return "Power/bull rusher";
    if (le(w, 240) || (le(w, 246) && (ge(tkl, 5) || ge(pd, 0.3)))) return "Hybrid edge defender";
    if (ge(h, 77) && !le(w, 245)) return "Long/bend rusher";
    if (entry && sack != null && le(sack, 0.3) && ge(tkl, 5.5)) return "Hybrid edge defender";
    if (entry && sack != null && ge(w, 258) && le(sack, 0.4) && ge(tfl, 0.8)) return "Power/bull rusher";
    return "Speed rusher";
  }

  if (group === "DL") {
    const sack = v("sack_pg"), tfl = v("tfl_pg");
    if (ge(w, 318) || (ge(w, 312) && (sack == null || sack < 0.5))) return "Run stuffer";
    if ((ge(h, 77) && ge(w, 280)) || (le(w, 287) && ge(h, 75)) || (ge(h, 76) && ge(w, 304))) return "Hybrid/5-tech defensive lineman";
    if (ge(sack, 0.3) || ge(tfl, 0.65) || le(w, 310)) return "Interior penetrator";
    return w != null ? "Run stuffer" : "Interior penetrator";
  }

  if (group === "LB") {
    const sack = v("sack_pg"), tfl = v("tfl_pg"), pd = v("pd_pg"), ints = v("int_pg");
    if (ge(sack, pro ? 0.3 : 0.3) || ge(tfl, pro ? 0.85 : 0.95)) return "Pressure/blitz linebacker";
    if (ge(ints, 0.08) || ge(pd, pro ? 0.24 : 0.2)) return "Coverage linebacker";
    if (sack == null && pd == null) {
      if (le(w, 226) || le(forty, 4.5)) return "Coverage linebacker";
      if (ge(w, 245)) return "Pressure/blitz linebacker";
    }
    return "Off-ball linebacker";
  }

  if (group === "CB" || group === "DB") {
    const pd = v("pd_pg"), ints = v("int_pg");
    if (le(h, 70) || (le(h, 71) && le(w, 185)) || le(w, 178)) return "Slot/nickel corner";
    if (ge(h, 74) || (ge(h, 73) && ge(w, 198)) || ge(w, 204)) return "Boundary press corner";
    if (ge(ints, 0.15) || (ge(pd, 0.55) && ge(ints, 0.08))) return "Zone/instinctive corner";
    if (ge(ints, 0.1) || le(cone, 6.65)) return "Zone/instinctive corner";
    if (ge(h, 72) && ge(w, 192)) return "Boundary press corner";
    return "Zone/instinctive corner";
  }

  if (group === "S") {
    const tkl = v("tkl_pg"), ints = v("int_pg"), pd = v("pd_pg");
    if (ge(w, 210) || (ge(tkl, 5) && ge(w, 204))) return "Box safety";
    if (le(w, 195) || (le(h, 72) && le(w, 202)) || (ge(h, 74) && le(w, 202) && tkl == null)) return "Hybrid/slot safety";
    if (ge(ints, 0.18) || (ge(pd, 0.4) && !ge(tkl, 5.5))) return "Deep safety";
    if (ge(tkl, 4.8) || ge(w, 207)) return "Box safety";
    return "Deep safety";
  }
  return group;
}

const FEATURES = {
  QB: [["ryds_pg", 12, 3], ["ratt_pg", 3, 1.5], ["rush_share", 0.05, 1.5], ["ypa", 0.8, 1.6], ["cmp", 0.05, 1], ["td_rate", 0.02, 1]],
  RB: [["rec_pg", 1.2, 2.2], ["recyds_share", 0.08, 1.6], ["ypc", 0.8, 1], ["scrim_ypg", 30, 1.2]],
  WR: [["ypr", 2.5, 1.8], ["rec_pg", 1.8, 1.3], ["mkt", 0.07, 2.3], ["catch_share", 0.08, 1.2], ["mkt_td", 0.12, 0.8], ["recyds_pg", 30, 1]],
  TE: [["rec_pg", 1.5, 2.2], ["ypr", 2.5, 1.2], ["mkt", 0.07, 1], ["recyds_pg", 18, 1]],
  EDGE: [["sack_pg", 0.25, 2.2], ["tfl_pg", 0.4, 1.6], ["tkl_pg", 1.8, 0.6]],
  DL: [["sack_pg", 0.22, 2], ["tfl_pg", 0.35, 1.8], ["tkl_pg", 1.8, 0.6]],
  LB: [["sack_pg", 0.2, 1.6], ["tfl_pg", 0.35, 1.4], ["pd_pg", 0.17, 1], ["int_pg", 0.1, 1], ["tkl_pg", 2, 0.8]],
  CB: [["pd_pg", 0.28, 1.6], ["int_pg", 0.13, 1.4], ["tkl_pg", 1.5, 0.6]],
  S: [["tkl_pg", 1.8, 1.6], ["int_pg", 0.13, 1.2], ["pd_pg", 0.22, 1]],
};

function compareFeatures(group, a, b) {
  const spec = FEATURES[group === "DB" ? "CB" : group];
  if (!spec || !a || !b) return null;
  let sum = 0, weights = 0, close = false;
  for (const [key, scale, weight] of spec) {
    const x = blend(a, key), y = blend(b, key);
    if (x == null || y == null) continue;
    const d = Math.abs(x - y) / scale;
    if (d <= 0.85) close = true;
    sum += Math.min(3, d) * weight;
    weights += weight;
  }
  return weights ? { distance: sum / weights, close } : null;
}

const GENERATIONAL = new Set([
  "Trent Williams", "Jalen Ramsey", "Andrew Whitworth", "Michael Vick", "DeMarcus Ware",
  "Patrick Mahomes", "Lamar Jackson", "Josh Allen", "Russell Wilson", "Aaron Donald", "Myles Garrett", "T.J. Watt",
  "J.J. Watt", "Khalil Mack", "Tyreek Hill", "Justin Jefferson", "Ja'Marr Chase", "Bobby Wagner", "Micah Parsons",
  "Travis Kelce", "Christian McCaffrey", "Tom Brady", "Peyton Manning", "Drew Brees", "Aaron Rodgers", "Philip Rivers",
  "Calvin Johnson", "Larry Fitzgerald", "Andre Johnson", "Tony Gonzalez", "Jason Witten", "Rob Gronkowski",
  "LaDainian Tomlinson", "Adrian Peterson", "Julius Peppers", "Ed Reed", "Troy Polamalu", "Champ Bailey",
  "Darrelle Revis", "Ray Lewis", "Brian Urlacher", "Luke Kuechly", "Patrick Willis", "Joe Thomas", "Jason Peters",
  "Terrell Owens", "Marshawn Lynch", "Antonio Gates", "Eli Manning", "Ben Roethlisberger", "Michael Vick", "Von Miller",
  "Richard Sherman", "Patrick Peterson", "Zach Thomas", "Justin Houston", "DeMarcus Ware", "Jason Kelce",
]);
// Closely related styles, used only when the exact archetype cannot supply a unique close match.
const NEAR = [
  ["Scrambler", "Dual-threat quarterback"],
  ["Alpha X receiver", "Possession receiver"], ["Alpha X receiver", "Deep threat"],
  ["Deep threat", "Slot/separator"], ["Possession receiver", "Slot/separator"],
  ["All-purpose back", "Receiving back"], ["All-purpose back", "Power back"],
  ["Early-down back", "Power back"], ["Early-down back", "Home-run back"],
  ["Receiving tight end", "Move tight end/H-back"], ["Inline tight end", "Move tight end/H-back"],
  ["Pass-protection tackle", "Athletic zone tackle"], ["Pass-protection tackle", "Power tackle"],
  ["Pass-protection interior lineman", "Athletic zone interior lineman"], ["Pass-protection interior lineman", "Mauling interior lineman"],
  ["Speed rusher", "Long/bend rusher"], ["Speed rusher", "Hybrid edge defender"],
  ["Power/bull rusher", "Long/bend rusher"],
  ["Interior penetrator", "Hybrid/5-tech defensive lineman"], ["Run stuffer", "Hybrid/5-tech defensive lineman"],
  ["Off-ball linebacker", "Coverage linebacker"], ["Off-ball linebacker", "Pressure/blitz linebacker"],
  ["Boundary press corner", "Zone/instinctive corner"], ["Zone/instinctive corner", "Slot/nickel corner"],
  ["Deep safety", "Hybrid/slot safety"], ["Box safety", "Hybrid/slot safety"],
];
function nearStyle(a, b) {
  return NEAR.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}
function gap(a, b) {
  return finite(a) && finite(b) ? Math.abs(a - b) : 0;
}

const BIG = new Set(["OT", "IOL", "OL", "OT/IOL", "DL"]);
const DEF = new Set(["EDGE", "DL", "LB", "CB", "S", "DB"]);

function compatiblePositions(group) {
  if (group === "OT") return ["OT", "OL"];
  if (group === "IOL") return ["IOL", "OL"];
  if (group === "OL" || group === "OT/IOL") return ["OT", "IOL", "OL"];
  if (group === "CB") return ["CB", "DB"];
  if (group === "S") return ["S", "DB"];
  if (group === "DB" || group === "S/CB") return ["S", "CB", "DB"];
  if (group === "LB/EDGE") return ["LB", "EDGE"];
  return [group];
}

export function ratingGroup(group) {
  if (group === "S/CB" || group === "DB") return "CB";
  if (group === "LB/EDGE") return "EDGE";
  if (group === "OT/IOL" || group === "OL") return "IOL";
  return group;
}

function styleEntry(c) {
  const defensive = DEF.has(c.pos);
  if (c.f && (!defensive || c.f.career?.def_known)) return c.f;
  if (c.pro) return { last: c.pro, career: c.pro, isPro: true };
  return c.f || null;
}

function testForHistorical(c) {
  return { ...(c.test || {}), forty: c.forty, athleticScore: c.athleticScore };
}
export function testForProspect(p) {
  return { forty: p.forty, ten: p.tenSplit, cone: p.cone, shuttle: p.shuttle, vertical: p.vertical, broad: p.broadJump, bench: p.bench, athleticScore: p.athleticScore };
}

function outcomeScore(c) {
  return (c.wav || 0) / Math.max(c.seasons || 1, 1) * 10 + (c.pb || 0) * 3 + (c.ap || 0) * 3;
}

// Minimum-cost assignment of slots to columns (rows <= columns).
function hungarian(cost) {
  const n = cost.length;
  if (!n) return [];
  const m = cost[0].length;
  const u = new Float64Array(n + 1), v = new Float64Array(m + 1);
  const p = new Int32Array(m + 1), way = new Int32Array(m + 1);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Float64Array(m + 1).fill(Infinity);
    const used = new Uint8Array(m + 1);
    do {
      used[j0] = 1;
      const i0 = p[j0];
      let delta = Infinity, j1 = -1;
      const row = cost[i0 - 1];
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const cur = row[j - 1] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; }
        else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }
  const result = new Array(n).fill(-1);
  for (let j = 1; j <= m; j++) if (p[j]) result[p[j] - 1] = j - 1;
  return result;
}

export function createComparer(history) {
  const pool = [];
  const seen = new Set();
  for (let c of history) {
    if (!finite(c.ht) || !finite(c.wt) || c.ht < 66 || c.ht > 82 || c.wt < 150) continue;
    const key = c.name + "|" + c.year;
    if (seen.has(key)) continue;
    seen.add(key);
    const entry = styleEntry(c);
    if (c.role === "LB" && c.pos === "EDGE") c = { ...c, pos: "LB" };
    const test = testForHistorical(c);
    pool.push({ ...c, entry, test, outcome: outcomeScore(c), archetype: archetypeFor(ratingGroup(c.pos), entry, c.ht, c.wt, test) });
  }

  function candidates(p, group) {
    const g = ratingGroup(group);
    const positions = new Set(compatiblePositions(group));
    const rank = p.aggregatedRank ?? p.compRank ?? 200;
    const floors = [], ceilings = [];
    const big = BIG.has(g);
    const hMax = 2;
    const wMax = big ? 22 : ["EDGE", "TE", "LB"].includes(g) ? 17 : 13;
    const bMax = big ? 3.0 : 2.4;
    const pb = bmi(p.heightIn, p.weightLbs);
    const pt = testForProspect(p);
    for (const c of pool) {
      if (!positions.has(c.pos)) continue;
      const arch = c.pos === group || !["DB", "OL"].includes(c.pos) ? c.archetype : archetypeFor(g, c.entry, c.ht, c.wt, c.test);
      const exact = arch === p.archetype;
      if (!exact && !nearStyle(arch, p.archetype)) continue;
      if (exact && g === "QB" && p.features && c.entry && qbStyle(p.features) !== qbStyle(c.entry, c.entry.isPro)) continue;
      if (!exact && g === "QB") {
        if (!p.features || !c.entry) continue;
        const a = qbStyle(p.features), b = qbStyle(c.entry, c.entry.isPro);
        if (a !== b && !(a >= 2 && b >= 2)) continue;
      }
      if (!exact && (gap(p.heightIn, c.ht) > (big ? 2 : 1.25) || gap(p.weightLbs, c.wt) > (big ? 16 : 11))) continue;
      const dh = finite(p.heightIn) ? Math.abs(p.heightIn - c.ht) : null;
      const dw = finite(p.weightLbs) ? Math.abs(p.weightLbs - c.wt) : null;
      const cb = bmi(c.ht, c.wt);
      const dbmi = pb != null ? Math.abs(pb - cb) : null;
      if ((dh != null && dh > hMax) || (dw != null && dw > wMax) || (dbmi != null && dbmi > bMax)) continue;
      // Two-inch gaps matter most for quarterbacks and smaller skill players.
      if (dh != null && dh > 1.25 && ["QB", "WR", "CB", "S", "RB"].includes(g)) {
        if (g === "QB" || (dbmi != null && dbmi > 1.8)) continue;
      }

      let fd = compareFeatures(g, p.features, c.entry);
      let score = (exact ? 0 : 11) + (dh ?? 1) * 3.2 + (dw ?? wMax / 2) * 0.28 + (dbmi ?? 1) * 1.3 + (dh != null && dh > 1.25 ? 5 : 0);
      if (fd) {
        if (!fd.close || fd.distance > (c.entry.isPro ? 1.65 : 1.45)) continue;
        score += fd.distance * 5;
        if (c.entry.isPro) score += 2;
      } else if (FEATURES[g] && (p.features || c.entry)) {
        // Without production on both sides, require a very close physical match.
        if (dh == null || dw == null || dh > 1 || dw > Math.ceil(wMax * 0.65)) continue;
        score += 6;
      } else if (dh == null || dw == null) {
        continue;
      } else {
        // Offensive linemen are compared on height, weight and build; both size measures must be close.
        if (dh > 2 || dw > 20) continue;
      }

      for (const [key, scale, weight] of [["forty", 0.08, 1.2], ["cone", 0.2, 0.6], ["shuttle", 0.15, 0.5], ["athleticScore", 3, 0.6]]) {
        if (finite(pt[key]) && finite(c.test[key])) score += Math.min(3, Math.abs(pt[key] - c.test[key]) / scale) * weight;
      }
      const pick = c.pick || 220;
      score += Math.min(150, Math.abs(rank - pick)) * (rank <= 64 ? 0.055 : 0.04);
      if (c.year < 2011) score += c.year < 2004 ? 2.5 : 1.2;

      const isFloor = (c.outcome <= 22 || (c.wav || 0) / Math.max(c.seasons, 1) < 2.5) &&
        c.outcome <= 28 && (c.pb || 0) === 0;
      if (isFloor) {
        // A floor should be a recognizable disappointment, not just any player who never appeared.
        const floorScore = score + ((c.wav || 0) === 0 ? 3 : 0) + (pick > 150 && rank <= 100 ? 3 : 0);
        floors.push({ c, score: floorScore });
      }
      const minCeiling = rank <= 32 ? (g === "QB" ? 50 : 45) : rank <= 100 ? 35 : 26;
      if (c.outcome >= minCeiling && !isFloor) {
        if (GENERATIONAL.has(c.name) && !(rank <= 3 && (dh ?? 1) <= 1 && (dw ?? 5) <= 10)) continue;
        if (c.hof && rank > 3) continue;
        // Favor a sustained career over a short stretch, without crossing into a different passing style.
        const shortStart = g === "QB" && c.seasons >= 5 && (c.starts || 0) / Math.min(c.seasons, 8) <= 0.5;
        const ceilingScore = score + (shortStart ? 7 : 0) - Math.min(c.outcome, 100) * (rank <= 32 ? 0.1 : 0.07);
        ceilings.push({ c, score: ceilingScore });
      }
    }
    floors.sort((a, b) => a.score - b.score);
    ceilings.sort((a, b) => a.score - b.score);
    return { floors: floors.slice(0, 45), ceilings: ceilings.slice(0, 45) };
  }

  function assignAll(players) {
    const slots = [];
    for (const p of players) {
      const list = candidates(p, p.compGroup);
      const rank = p.aggregatedRank ?? 160;
      const weight = rank <= 10 ? 1.6 : rank <= 50 ? 1.35 : rank <= 120 ? 1.1 : 1;
      slots.push({ p, kind: "floor", list: list.floors, weight, chosen: null });
      slots.push({ p, kind: "ceiling", list: list.ceilings, weight, chosen: null });
    }
    const usage = new Map();
    const missingCost = 200;

    function solve(component) {
      if (!component.length) return;
      const names = new Map();
      for (const s of component) for (const x of s.list) {
        const key = x.c.name;
        if (!names.has(key)) names.set(key, names.size);
      }
      // One shared dummy column per slot allows leaving a slot empty.
      const width = names.size;
      const cost = component.map(() => new Float64Array(width + component.length).fill(10000));
      const edge = component.map(() => new Map());
      component.forEach((s, i) => {
        for (const x of s.list) {
          const j = names.get(x.c.name);
          const value = x.score * s.weight;
          if (value < cost[i][j]) { cost[i][j] = value; edge[i].set(j, x); }
        }
        const rank = s.p.aggregatedRank ?? 180;
        const miss = (missingCost + Math.max(0, 60 - rank)) * s.weight;
        cost[i][width + i] = miss;
      });
      const res = hungarian(cost);
      component.forEach((s, i) => {
        const x = edge[i].get(res[i]);
        if (x) {
          s.chosen = x.c;
          usage.set(x.c.name, (usage.get(x.c.name) || 0) + 1);
        }
      });
    }

    // Solve each connected set of competing slots separately.
    function connectedSolve(list) {
      const parent = list.map((_, i) => i);
      const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
      const owner = new Map();
      list.forEach((s, i) => {
        for (const x of s.list) {
          const k = x.c.name;
          if (owner.has(k)) parent[find(i)] = find(owner.get(k));
          else owner.set(k, i);
        }
      });
      const groups = new Map();
      list.forEach((s, i) => {
        if (!s.list.length) return;
        const r = find(i);
        if (!groups.has(r)) groups.set(r, []);
        groups.get(r).push(s);
      });
      for (const comp of groups.values()) solve(comp);
    }

    connectedSolve(slots);

    // Second pass: reuse a comparison at most once more only when no unused close match remains.
    const missing = slots.filter((s) => !s.chosen && s.list.length)
      .sort((a, b) => (a.p.aggregatedRank ?? 999) - (b.p.aggregatedRank ?? 999));
    for (const s of missing) {
      const other = slots.find((o) => o.p === s.p && o !== s);
      const x = s.list.find((o) => (usage.get(o.c.name) || 0) < 2 && o.c.name !== other?.chosen?.name);
      if (x) {
        s.chosen = x.c;
        usage.set(x.c.name, (usage.get(x.c.name) || 0) + 1);
      }
    }

    for (const p of players) {
      const fs = slots.find((s) => s.p === p && s.kind === "floor");
      const cs = slots.find((s) => s.p === p && s.kind === "ceiling");
      if (fs.chosen && cs.chosen && cs.chosen.outcome <= fs.chosen.outcome) {
        usage.set(cs.chosen.name, usage.get(cs.chosen.name) - 1);
        cs.chosen = null;
        const x = cs.list.find((o) => o.c.outcome > fs.chosen.outcome && (usage.get(o.c.name) || 0) < 2);
        if (x) { cs.chosen = x.c; usage.set(x.c.name, (usage.get(x.c.name) || 0) + 1); }
      }
      p.floorComp = fs.chosen ? fs.chosen.name : null;
      p.ceilingComp = cs.chosen ? cs.chosen.name : null;
    }
  }
  return { assignAll };
}
