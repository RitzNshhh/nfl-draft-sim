// Athletic score and plain-English tooltip text for prospect profiles.
// The athletic score is our own: drills become position percentiles, percentiles roll up into movement traits
// (speed, speed for size, explosion, agility, strength), traits are weighted per position by how well they tracked
// NFL outcomes in our history, and the result is placed on a 0 to 10 scale against every tester at the position.
// Reference data: data/current/athleticism_reference.json (built offline by the comps pipeline).

export function athGroup(group) {
  if (group === "S/CB") return "CB";
  if (group === "LB/EDGE") return "EDGE";
  if (group === "OT/IOL") return "IOL";
  return group;
}

function pct(q, v, sign = 1) {
  if (v == null || !Number.isFinite(v)) return null;
  const n = q.length;
  let p;
  if (v <= q[0]) p = 0;
  else if (v >= q[n - 1]) p = 100;
  else {
    let lo = 0, hi = n;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (q[mid] < v) lo = mid + 1; else hi = mid; }
    let lo2 = lo, hi2 = n;
    while (lo2 < hi2) { const mid = (lo2 + hi2) >> 1; if (q[mid] <= v) lo2 = mid + 1; else hi2 = mid; }
    let idx;
    if (lo !== lo2) idx = (lo + lo2 - 1) / 2;
    else { const i = lo - 1; idx = i + (v - q[i]) / (q[i + 1] - q[i]); }
    p = (100 * idx) / (n - 1);
  }
  return sign < 0 ? 100 - p : p;
}

export function athleticScore(ref, group, d) {
  if (!ref || ref.version !== 2) return null;
  const gr = ref.groups?.[athGroup(group)];
  if (!gr) return null;
  const p = {};
  let n = 0;
  for (const [k, s] of Object.entries(ref.drills)) {
    const v = d[k] == null ? null : Number(d[k]);
    p[k] = v != null && v > 0 ? pct(gr.q[k], v, s) : null;
    if (p[k] != null) n++;
  }
  p.speed_size = d.forty > 0 && d.wt > 0 ? pct(gr.q.speed_size, d.forty - (gr.speed_size.a + gr.speed_size.b * d.wt), -1) : null;
  if (n < (ref.min_drills || 3)) return null;
  const traits = {};
  let num = 0, den = 0;
  for (const [t, ks] of Object.entries(ref.traits)) {
    const vals = ks.map((k) => p[k]).filter((v) => v != null);
    traits[t] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    if (traits[t] != null) { num += gr.weights[t] * traits[t]; den += gr.weights[t]; }
  }
  if (!den) return null;
  const score = Math.round((pct(gr.q.composite, num / den, 1) / 10) * 100) / 100;
  return { score, traits, drills: n };
}

const TRAIT_WORDS = { speed: "straight-line speed", speed_size: "speed for his size", explosion: "explosion", agility: "change of direction", strength: "strength" };

function listWords(items) {
  if (items.length <= 1) return items.join("");
  if (items.length === 2) return items[0] + " and " + items[1];
  return items.slice(0, -1).join(", ") + ", and " + items[items.length - 1];
}

export function athleticTip(result) {
  if (!result) {
    return "Not tested yet. His athletic score appears after he runs and jumps at the combine or his pro day, and until then it does not affect his comparisons. We do not guess athleticism from size or stats.";
  }
  const strong = Object.entries(result.traits).filter(([, v]) => v != null && v >= 70).sort((a, b) => b[1] - a[1]).map(([k]) => TRAIT_WORDS[k]);
  const weak = Object.entries(result.traits).filter(([, v]) => v != null && v < 30).map(([k]) => TRAIT_WORDS[k]);
  let s = "Athletic score " + result.score.toFixed(1) + " out of 10, from " + result.drills + " combine or pro day drills compared with every tester at his position since 2000. A 5 is typical.";
  if (strong.length) s += " His best traits are " + listWords(strong.slice(0, 3)) + ".";
  if (weak.length) s += " He tested lower in " + listWords(weak.slice(0, 2)) + ".";
  s += " Each position weights the drills by how well they have predicted NFL success at that spot.";
  return s;
}

const ARCH = {
  "Pocket passer": "a quarterback who wins from the pocket with timing and accuracy more than with his legs",
  "Gunslinger": "an aggressive passer who produces big plays and touchdowns downfield and accepts some risk",
  "Game manager": "an efficient, low-risk passer who keeps the offense on schedule",
  "Scrambler": "a passer who extends plays and picks up yards when the pocket breaks down",
  "Dual-threat quarterback": "a quarterback whose designed runs are a real part of the offense",
  "Alpha X receiver": "a bigger outside receiver who can handle a heavy target load and win in contested spots",
  "Possession receiver": "a reliable chain-mover who catches a high share of his targets",
  "Deep threat": "a receiver whose value comes from stretching the field for long gains",
  "Slot/separator": "a quicker receiver who wins underneath and in the slot by getting open",
  "All-purpose back": "a running back who carries a full load and is also a regular receiver",
  "Receiving back": "a running back whose biggest value is as a pass catcher",
  "Power back": "a heavier running back who wins between the tackles and through contact",
  "Home-run back": "a lighter, explosive running back who creates long runs",
  "Early-down back": "a running back used mainly on early downs as a steady runner",
  "Receiving tight end": "a tight end who is mainly a pass catcher",
  "Inline tight end": "a bigger tight end who lines up next to the tackle and blocks as much as he catches",
  "Move tight end/H-back": "a tight end who moves around the formation as a blocker and short receiver",
  "Pass-protection tackle": "a tackle whose strength is protecting the quarterback",
  "Athletic zone tackle": "a tackle who moves well in space and fits zone running schemes",
  "Power tackle": "a big tackle who wins with strength in the run game",
  "Pass-protection interior lineman": "a guard or center whose strength is pass protection",
  "Athletic zone interior lineman": "a guard or center who moves well and fits zone running schemes",
  "Mauling interior lineman": "a powerful guard or center who drives defenders off the ball",
  "Speed rusher": "an edge rusher who wins with quickness around the corner",
  "Long/bend rusher": "a long edge rusher who wins with reach and bend",
  "Power/bull rusher": "a heavier edge rusher who wins with strength through the tackle",
  "Hybrid edge defender": "an edge defender who rushes, sets the edge, and sometimes drops into coverage",
  "Interior penetrator": "an interior lineman who gets upfield quickly to disrupt plays in the backfield",
  "Run stuffer": "a bigger interior lineman whose main job is holding up against the run",
  "Hybrid/5-tech defensive lineman": "a lineman who can play inside or outside along the line",
  "Off-ball linebacker": "a linebacker who reads and flows to the ball as a tackler",
  "Coverage linebacker": "a linebacker whose value shows up in pass coverage",
  "Pressure/blitz linebacker": "a linebacker who is often sent after the quarterback",
  "Boundary press corner": "a corner who plays outside and challenges receivers at the line",
  "Zone/instinctive corner": "a corner who reads the quarterback and makes plays on the ball",
  "Slot/nickel corner": "a corner suited to covering the slot",
  "Deep safety": "a safety who plays deep and takes away big plays",
  "Box safety": "a safety who plays near the line as a tackler and run defender",
  "Hybrid/slot safety": "a safety who can cover the slot and play near the line",
};

export function archetypeTip(archetype, group) {
  if (!archetype) return null;
  const what = ARCH[archetype];
  const base = what ? archetype + ": " + what + "." : archetype + ".";
  const g = athGroup(group);
  const how = g === "QB" ? "sack rate, rushing share, and yards per attempt"
    : g === "RB" ? "carries, explosive runs, and receiving work"
    : g === "WR" || g === "TE" ? "yards per catch, share of team targets, and catch rate"
    : g === "OT" || g === "IOL" ? "where he has lined up along the line"
    : g === "CB" || g === "S" ? "passes defended, interceptions, and tackles"
    : "sacks, tackles for loss, and coverage plays";
  const basis = " We assign it from his size and his college profile, such as " + how + ".";
  return base + basis;
}

export function productionTip(player) {
  if (player.productionScore == null) return null;
  const s = Math.round(player.productionScore);
  const g = player.posGroup;
  const what = g === "QB" ? "passing yards and touchdowns per game"
    : g === "RB" ? "rushing and receiving yards and touchdowns per game"
    : g === "WR" || g === "TE" ? "receiving yards and touchdowns per game"
    : "tackles, sacks, and interceptions per game";
  const where = s >= 99 ? "ranks at the very top of" : s <= 1 ? "ranks near the bottom of" : "ranks ahead of about " + s + " percent of";
  return "Production grade " + player.productionGrade + " (" + s + "): his latest season " + where +
    " draft-eligible college players at his position, based on " + what + ".";
}

function ordinal(n) {
  const r = Math.round(n);
  const s = ["th", "st", "nd", "rd"], v = r % 100;
  return r + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function rankTip(player) {
  if (player.aggregatedRank == null) return null;
  const ranks = Object.values(player.sourceRanks || {}).filter((v) => Number.isFinite(v));
  let s = "Ranked " + ordinal(player.aggregatedRank) + " on our aggregated board, built from " + player.sourceCount + " public big boards";
  if (ranks.length >= 2) s += " that have him between " + ordinal(Math.min(...ranks)) + " and " + ordinal(Math.max(...ranks));
  s += ".";
  const moved = player.consensusRank != null ? player.consensusRank - player.aggregatedRank : 0;
  if (moved >= 1) s += " A draft-trend check, based on how similar prospects were drafted from 2018 to 2025, moves him up " + moved + (moved === 1 ? " spot." : " spots.");
  else if (moved <= -1) s += " A draft-trend check, based on how similar prospects were drafted from 2018 to 2025, moves him down " + -moved + (moved === -1 ? " spot." : " spots.");
  else s += " A draft-trend check based on 2018 to 2025 drafts leaves him where the boards have him.";
  return s;
}

export function durabilityTip(d) {
  if (!d || !d.level) return null;
  return d.why;
}
