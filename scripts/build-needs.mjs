import { gunzipSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const ESPN_IDS = {
  ARI: "22", ATL: "1", BAL: "33", BUF: "2", CAR: "29", CHI: "3", CIN: "4", CLE: "5", DAL: "6",
  DEN: "7", DET: "8", GB: "9", HOU: "34", IND: "11", JAX: "30", KC: "12", LA: "14", LAC: "24",
  LV: "13", MIA: "15", MIN: "16", NE: "17", NO: "18", NYG: "19", NYJ: "20", PHI: "21", PIT: "23",
  SEA: "26", SF: "25", TB: "27", TEN: "10", WAS: "28",
};

const NICK = {
  Cardinals: "ARI", Falcons: "ATL", Ravens: "BAL", Bills: "BUF", Panthers: "CAR", Bears: "CHI",
  Bengals: "CIN", Browns: "CLE", Cowboys: "DAL", Broncos: "DEN", Lions: "DET", Packers: "GB",
  Texans: "HOU", Colts: "IND", Jaguars: "JAX", Chiefs: "KC", Rams: "LA", Chargers: "LAC",
  Raiders: "LV", Dolphins: "MIA", Vikings: "MIN", Patriots: "NE", Saints: "NO", Giants: "NYG",
  Jets: "NYJ", Eagles: "PHI", Steelers: "PIT", Seahawks: "SEA", "49ers": "SF", Buccaneers: "TB",
  Titans: "TEN", Commanders: "WAS",
};

const TARGET = { QB: 2, RB: 3, WR: 5, TE: 3, OT: 3, IOL: 4, EDGE: 4, DL: 4, LB: 4, CB: 4, S: 3 };
const STARTER_SLOTS = { QB: 1, RB: 1, WR: 3, TE: 1, OT: 2, IOL: 3, EDGE: 2, DL: 2, LB: 3, CB: 2, S: 2 };
const YOUNG = { QB: 26, RB: 24.5, WR: 25, TE: 25.5, OT: 25.5, IOL: 25.5, EDGE: 25.5, DL: 25.5, LB: 25, CB: 25, S: 25.5 };
const POSITIONS = Object.keys(TARGET);

const SLOT_GROUP = {
  qb: "QB", rb: "RB", wr1: "WR", wr2: "WR", wr3: "WR", te: "TE",
  lt: "OT", rt: "OT", lg: "IOL", c: "IOL", rg: "IOL",
  lde: "EDGE", rde: "EDGE", ldt: "DL", rdt: "DL", nt: "DL",
  wlb: "LB", mlb: "LB", slb: "LB", lilb: "LB", rilb: "LB",
  lcb: "CB", rcb: "CB", nb: "CB", ss: "S", fs: "S",
};

function canonTeam(code) {
  const raw = String(code || "").toUpperCase();
  if (raw === "LAR" || raw === "STL") return "LA";
  if (raw === "WSH" || raw === "WFT") return "WAS";
  if (raw === "JAC") return "JAX";
  return raw;
}

function teamFromContract(team) {
  const parts = String(team || "").split("/");
  const last = parts[parts.length - 1] || "";
  return NICK[last] || canonTeam(last);
}

function normName(name) {
  return String(name || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\b(jr|sr|ii|iii|iv|v)\b/g, " ").replace(/\s+/g, " ").trim();
}

function rosterGroup(abbr) {
  const p = String(abbr || "").toUpperCase();
  if (p === "QB") return "QB";
  if (p === "RB" || p === "FB") return "RB";
  if (p === "WR") return "WR";
  if (p === "TE") return "TE";
  if (p === "OT" || p === "T") return "OT";
  if (["G", "C", "OG"].includes(p)) return "IOL";
  if (["DE", "OLB", "EDGE"].includes(p)) return "EDGE";
  if (["DT", "NT", "DL"].includes(p)) return "DL";
  if (["LB", "ILB", "MLB"].includes(p)) return "LB";
  if (p === "CB") return "CB";
  if (["S", "FS", "SS"].includes(p)) return "S";
  return p;
}

function posGroup(pos) {
  const p = String(pos || "").toUpperCase();
  if (p === "QB") return "QB";
  if (["RB", "FB", "HB"].includes(p)) return "RB";
  if (p === "WR") return "WR";
  if (p === "TE") return "TE";
  if (["OT", "T", "LT", "RT"].includes(p)) return "OT";
  if (["G", "OG", "C", "IOL", "OL"].includes(p)) return "IOL";
  if (["EDGE", "DE", "OLB"].includes(p)) return "EDGE";
  if (["DL", "DT", "NT"].includes(p)) return "DL";
  if (["LB", "ILB", "MLB"].includes(p)) return "LB";
  if (["CB", "DB"].includes(p)) return "CB";
  if (["S", "SAF", "FS", "SS"].includes(p)) return "S";
  return p;
}

function clamp01(n) {
  return Math.max(0, Math.min(1, n));
}

function needLabel(score) {
  if (score >= 0.62) return "Big need";
  if (score >= 0.42) return "Need";
  return "Depth";
}

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

async function fetchText(url, timeoutMs = 30000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "*/*" }, signal: ctrl.signal });
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchBuffer(url, timeoutMs = 45000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "*/*" }, signal: ctrl.signal });
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    return Buffer.from(await res.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

function parseCsv(text) {
  const lines = text.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  const header = lines[0].split(",");
  return lines.slice(1).filter(Boolean).map((line) => {
    const cols = [];
    let cell = "";
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') quoted = false;
        else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ",") { cols.push(cell); cell = ""; }
      else cell += ch;
    }
    cols.push(cell);
    return Object.fromEntries(header.map((key, i) => [key, cols[i] ?? ""]));
  });
}

function percentileWeak(value, values, higherIsBetter) {
  const sorted = [...values].filter((n) => n != null).sort((a, b) => a - b);
  if (!sorted.length || value == null) return 0.4;
  const below = sorted.filter((n) => n < value).length;
  const pct = below / sorted.length;
  return higherIsBetter ? clamp01(1 - pct) : clamp01(pct);
}

function contractEnd(row) {
  const signed = num(row.year_signed);
  const years = num(row.years);
  if (signed == null || years == null) return null;
  return signed + years - 1;
}

async function loadContracts() {
  const gz = await fetchBuffer("https://github.com/nflverse/nflverse-data/releases/download/contracts/historical_contracts.csv.gz");
  const rows = parseCsv(gunzipSync(gz).toString("utf8"));
  const active = rows.filter((row) => String(row.is_active).toUpperCase() === "TRUE");
  const byName = new Map();
  for (const row of active) {
    const key = normName(row.player);
    const team = teamFromContract(row.team);
    const end = contractEnd(row);
    const hit = {
      team,
      position: posGroup(row.position),
      end,
      apy: num(row.apy) || 0,
      capPct: num(row.apy_cap_pct) || 0,
      expiring: end != null && end <= 2026,
    };
    const list = byName.get(key) || [];
    list.push(hit);
    byName.set(key, list);
  }
  return byName;
}

async function loadTeamStats() {
  const season = parseCsv(await fetchText("https://github.com/nflverse/nflverse-data/releases/download/stats_team/stats_team_reg_2026.csv"));
  const weeks = parseCsv(await fetchText("https://github.com/nflverse/nflverse-data/releases/download/stats_team/stats_team_week_2026.csv"));
  const rushAllowed = {};
  const passAllowed = {};
  for (const row of weeks) {
    if (row.season_type && row.season_type !== "REG") continue;
    const opp = canonTeam(row.opponent_team);
    rushAllowed[opp] = (rushAllowed[opp] || 0) + (num(row.rushing_yards) || 0);
    passAllowed[opp] = (passAllowed[opp] || 0) + (num(row.passing_yards) || 0);
  }
  const teams = season.map((row) => {
    const team = canonTeam(row.team);
    const games = Math.max(num(row.games) || 1, 1);
    const attempts = Math.max(num(row.attempts) || 1, 1);
    return {
      team,
      games,
      passEpa: (num(row.passing_epa) || 0) / attempts,
      rushEpa: (num(row.rushing_epa) || 0) / Math.max(num(row.carries) || 1, 1),
      recEpa: (num(row.receiving_epa) || 0) / games,
      sackRate: (num(row.sacks_suffered) || 0) / attempts,
      pressure: ((num(row.def_sacks) || 0) + (num(row.def_qb_hits) || 0)) / games,
      coverage: ((num(row.def_interceptions) || 0) + (num(row.def_pass_defended) || 0)) / games,
      rushAllowed: (rushAllowed[team] || 0) / games,
      passAllowed: (passAllowed[team] || 0) / games,
    };
  });
  const col = (key) => teams.map((row) => row[key]);
  const byTeam = {};
  for (const row of teams) {
    byTeam[row.team] = {
      QB: percentileWeak(row.passEpa, col("passEpa"), true),
      RB: percentileWeak(row.rushEpa, col("rushEpa"), true),
      WR: percentileWeak(row.recEpa, col("recEpa"), true),
      TE: percentileWeak(row.recEpa, col("recEpa"), true) * 0.7,
      OT: clamp01(0.65 * percentileWeak(row.sackRate, col("sackRate"), false) + 0.35 * percentileWeak(row.rushEpa, col("rushEpa"), true)),
      IOL: clamp01(0.55 * percentileWeak(row.sackRate, col("sackRate"), false) + 0.45 * percentileWeak(row.rushEpa, col("rushEpa"), true)),
      EDGE: percentileWeak(row.pressure, col("pressure"), true),
      DL: clamp01(0.55 * percentileWeak(row.rushAllowed, col("rushAllowed"), false) + 0.45 * percentileWeak(row.pressure, col("pressure"), true)),
      LB: percentileWeak(row.rushAllowed, col("rushAllowed"), false),
      CB: clamp01(0.6 * percentileWeak(row.coverage, col("coverage"), true) + 0.4 * percentileWeak(row.passAllowed, col("passAllowed"), false)),
      S: clamp01(0.5 * percentileWeak(row.coverage, col("coverage"), true) + 0.5 * percentileWeak(row.rushAllowed, col("rushAllowed"), false)),
      passEpa: row.passEpa,
    };
  }
  return byTeam;
}

function espnExpiring(contracts) {
  const rows = Array.isArray(contracts) ? contracts : [];
  if (!rows.length) return true;
  let latest = 0;
  for (const row of rows) {
    const year = Number(row?.season?.year || 0);
    if (year) latest = Math.max(latest, year);
  }
  return latest > 0 ? latest <= 2026 : true;
}

async function loadTeamRoster(team, id) {
  const roster = JSON.parse(await fetchText(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/${id}/roster`));
  const depth = JSON.parse(await fetchText(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/${id}/depthcharts`));
  const byId = new Map();
  const groups = {};
  for (const group of roster.athletes || []) {
    if (!["offense", "defense"].includes(String(group.position || ""))) continue;
    for (const item of group.items || []) {
      const pos = rosterGroup(item.position?.abbreviation || "");
      if (!TARGET[pos]) continue;
      const player = {
        id: String(item.id || ""),
        name: item.displayName || item.fullName || "",
        pos,
        age: num(item.age),
        espnExpiring: espnExpiring(item.contracts),
      };
      byId.set(player.id, player);
      groups[pos] ??= [];
      groups[pos].push(player);
    }
  }
  const starters = {};
  for (const chart of depth.depthchart || []) {
    if (String(chart.name || "").toLowerCase().includes("special")) continue;
    for (const [slot, info] of Object.entries(chart.positions || {})) {
      const pos = SLOT_GROUP[slot];
      if (!pos) continue;
      const first = (info.athletes || [])[0];
      if (!first) continue;
      const hit = byId.get(String(first.id || "")) || {
        id: String(first.id || ""),
        name: first.displayName || "",
        pos,
        age: num(first.age),
        espnExpiring: true,
      };
      starters[pos] ??= [];
      if (!starters[pos].some((row) => row.id && row.id === hit.id)) starters[pos].push(hit);
    }
  }
  return { groups, starters };
}

function matchContract(contracts, player, team) {
  const list = contracts.get(normName(player.name)) || [];
  return list.find((row) => row.team === team) || list[0] || null;
}

export async function buildNeeds() {
  const [contracts, stats] = await Promise.all([loadContracts(), loadTeamStats()]);
  const teams = [];
  for (const [team, id] of Object.entries(ESPN_IDS)) {
    const { groups, starters } = await loadTeamRoster(team, id);
    const unit = stats[team] || {};
    const counts = {};
    const scores = {};
    const labels = {};
    const detail = {};
    for (const pos of POSITIONS) {
      const players = groups[pos] || [];
      const starterRows = (starters[pos] || []).slice(0, STARTER_SLOTS[pos]);
      counts[pos] = players.length;
      const starterAges = starterRows.map((p) => p.age).filter((age) => age != null);
      const starterAge = starterAges.length ? starterAges.reduce((sum, age) => sum + age, 0) / starterAges.length : null;
      let expiring = 0;
      let cuts = 0;
      for (const starter of starterRows) {
        const deal = matchContract(contracts, starter, team);
        const leaving = deal ? deal.expiring : starter.espnExpiring;
        if (leaving) expiring += 1;
        const age = starter.age || 0;
        const apy = deal?.apy || 0;
        if ((age >= 30 && apy >= 8) || (age >= 32 && apy >= 5) || (age >= 29 && (deal?.capPct || 0) >= 0.08 && (unit[pos] || 0) >= 0.55)) cuts += 1;
      }
      const depthGap = players.length === 0 ? 1 : clamp01((TARGET[pos] - players.length) / TARGET[pos]);
      const starterGap = starterRows.length < STARTER_SLOTS[pos] ? 0.7 : 0;
      const agePressure = starterAge == null ? 0.45 : clamp01((starterAge - YOUNG[pos]) / 5);
      const faPressure = starterRows.length ? expiring / starterRows.length : 1;
      const cutPressure = starterRows.length ? cuts / starterRows.length : 0;
      const prod = unit[pos] ?? 0.4;
      let score = 0.2 * Math.max(depthGap, starterGap) + 0.18 * agePressure + 0.22 * faPressure + 0.1 * cutPressure + 0.3 * prod;
      if (players.length === 0) score = Math.max(score, 0.84);
      if (pos === "QB" || pos === "OT") {
        if (starterRows.length === 0) score = Math.max(score, 0.7);
      }
      score = Math.round(clamp01(score) * 100) / 100;
      scores[pos] = score;
      labels[pos] = needLabel(score);
      detail[pos] = {
        depth: players.length,
        starterAge: starterAge == null ? null : Math.round(starterAge * 10) / 10,
        expiring,
        cuts,
        unit: Math.round(prod * 100) / 100,
      };
    }

    const qbStarter = (starters.QB || [])[0];
    const qbDeal = qbStarter ? matchContract(contracts, qbStarter, team) : null;
    const qbEnd = qbDeal?.end ?? null;
    const qbLocked = Boolean(
      qbStarter
      && (qbStarter.age || 99) <= 26
      && (qbEnd == null ? !qbStarter.espnExpiring : qbEnd >= 2027)
      && scores.QB < 0.62,
    );
    if (qbLocked) {
      scores.QB = Math.min(scores.QB, 0.28);
      labels.QB = "Depth";
    }

    const ranked = POSITIONS
      .map((pos) => ({ pos, score: scores[pos], label: labels[pos], ...detail[pos] }))
      .sort((a, b) => b.score - a.score || a.pos.localeCompare(b.pos));
    teams.push({
      team,
      counts,
      needs: scores,
      labels,
      top: ranked.slice(0, 4).map((row) => row.pos),
      ranked,
      qbLocked,
      qbStarter: qbStarter ? { name: qbStarter.name, age: qbStarter.age } : null,
    });
  }
  return {
    updatedAt: new Date().toISOString(),
    source: "ESPN depth charts and rosters, OverTheCap contracts via nflverse, and 2026 nflverse team efficiency",
    contractsUpdated: "nflverse historical_contracts",
    statsSeason: 2026,
    teams,
  };
}

const isDirect = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isDirect) {
  const payload = await buildNeeds();
  writeFileSync(join(root, "data", "needs.json"), JSON.stringify(payload));
  const titans = payload.teams.find((row) => row.team === "TEN");
  console.log(`needs: ${payload.teams.length} teams`);
  console.log("TEN", titans.ranked.map((row) => `${row.pos} ${row.label} ${row.score}`).join(", "));
}
