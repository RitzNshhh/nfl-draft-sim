import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = join(root, "data");
mkdirSync(dataDir, { recursive: true });

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const SLUG_TO_TEAM = {
  cardinals: "ARI", falcons: "ATL", ravens: "BAL", bills: "BUF", panthers: "CAR", bears: "CHI",
  bengals: "CIN", browns: "CLE", cowboys: "DAL", broncos: "DEN", lions: "DET", packers: "GB",
  texans: "HOU", colts: "IND", jaguars: "JAX", chiefs: "KC", rams: "LA", chargers: "LAC",
  raiders: "LV", dolphins: "MIA", vikings: "MIN", patriots: "NE", saints: "NO", giants: "NYG",
  jets: "NYJ", eagles: "PHI", steelers: "PIT", seahawks: "SEA", "49ers": "SF", buccaneers: "TB",
  titans: "TEN", commanders: "WAS",
};

const ESPN_IDS = {
  ARI: "22", ATL: "1", BAL: "33", BUF: "2", CAR: "29", CHI: "3", CIN: "4", CLE: "5", DAL: "6",
  DEN: "7", DET: "8", GB: "9", HOU: "34", IND: "11", JAX: "30", KC: "12", LA: "14", LAC: "24",
  LV: "13", MIA: "15", MIN: "16", NE: "17", NO: "18", NYG: "19", NYJ: "20", PHI: "21", PIT: "23",
  SEA: "26", SF: "25", TB: "27", TEN: "10", WAS: "28",
};

const TARGET = { QB: 2, RB: 3, WR: 5, TE: 3, OT: 3, IOL: 4, EDGE: 4, DL: 4, LB: 4, CB: 4, S: 3 };
const YOUNG_AGE = { QB: 26, RB: 24.5, WR: 25, TE: 25.5, OT: 25.5, IOL: 25.5, EDGE: 25.5, DL: 25.5, LB: 25, CB: 25, S: 25.5 };
const OFFENSE = new Set(["QB", "RB", "WR", "TE", "OT", "IOL"]);

function canonTeam(code) {
  const raw = String(code || "").toUpperCase();
  if (raw === "LAR" || raw === "STL") return "LA";
  if (raw === "WSH" || raw === "WFT") return "WAS";
  if (raw === "JAC") return "JAX";
  return raw;
}

function decode(html) {
  return html
    .replace(/&#0*39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/&mdash;/g, " ")
    .replace(/&#8217;/g, "'");
}

function normName(name) {
  return String(name || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\b(jr|sr|ii|iii|iv|v)\b/g, " ").replace(/\s+/g, " ").trim();
}

const SCHOOL = {
  "ole miss": "mississippi", mississippi: "mississippi", "miami fl": "miami", "miami florida": "miami", miami: "miami",
  "ohio st": "ohio state", "penn st": "penn state", "florida st": "florida state", "michigan st": "michigan state",
  "mississippi st": "mississippi state", "arizona st": "arizona state", "oklahoma st": "oklahoma state",
  pitt: "pittsburgh", "southern california": "usc", "louisiana state": "lsu",
  "miss state": "mississippi state", "miami fla": "miami",
  "boise st": "boise state",
};

const FIRST = {
  sammy: "samuel", sam: "samuel", mike: "michael", mikey: "michael", chris: "christopher",
  will: "william", bill: "william", rob: "robert", bob: "robert", joe: "joseph", tom: "thomas",
  dan: "daniel", danny: "daniel", nick: "nicholas", alex: "alexander", tony: "anthony",
  matt: "matthew", ben: "benjamin", jon: "jonathan", zach: "zachary", josh: "joshua",
  tim: "timothy", pat: "patrick", steve: "steven", andy: "andrew", drew: "andrew",
  jim: "james", jimmy: "james", charlie: "charles", dave: "david", ken: "kenneth",
  greg: "gregory", jeff: "jeffrey", nate: "nathaniel",
};

function firstKey(name) {
  const first = normName(name).split(" ")[0] || "";
  return FIRST[first] || first;
}

function normSchool(school) {
  const raw = String(school || "").toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  return SCHOOL[raw] || raw;
}

function playerKey(name, school) {
  return `${normName(name)}|${normSchool(school)}`;
}

function posGroup(pos) {
  const p = String(pos || "").toUpperCase();
  if (p === "QB") return "QB";
  if (["RB", "FB", "HB"].includes(p)) return "RB";
  if (p === "WR") return "WR";
  if (p === "TE") return "TE";
  if (p === "OT" || p === "T") return "OT";
  if (["G", "OG", "C", "IOL", "OL"].includes(p)) return "IOL";
  if (["EDGE", "DE", "OLB"].includes(p)) return "EDGE";
  if (["DL", "DT", "NT"].includes(p)) return "DL";
  if (["LB", "ILB", "MLB"].includes(p)) return "LB";
  if (["CB", "DB"].includes(p)) return "CB";
  if (["S", "SAF", "FS", "SS"].includes(p)) return "S";
  if (p === "K" || p === "PK") return "K";
  if (p === "P") return "P";
  return p || "ATH";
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

async function fetchText(url, timeoutMs = 20000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: { "user-agent": UA, accept: "text/html,application/json;q=0.9,*/*;q=0.8" }, signal: ctrl.signal });
    if (!res.ok) throw new Error(`${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function loadMdd() {
  const label = "NFL Mock Draft Database consensus board";
  try {
    const html = await fetchText("https://www.nflmockdraftdatabase.com/big-boards/2027/consensus-big-board-2027");
    if (html.includes("Attention Required") || html.length < 2000) throw new Error("blocked");
    const text = decode(html.replace(/<[^>]+>/g, "\n"));
    const rows = [];
    const re = /(?:^|\n)\s*(\d{1,3})\s*\n+\s*([A-Z][^\n]{1,60})\s*\n+\s*(QB|RB|WR|TE|OT|IOL|OL|EDGE|DL|LB|CB|S|K|P)\s+([^\n#]+)/g;
    let match;
    while ((match = re.exec(text))) {
      rows.push({ rank: Number(match[1]), name: match[2].trim(), position: match[3], college: match[4].trim() });
    }
    if (rows.length < 20) throw new Error("parse failed");
    return { id: "mdd", label, ok: true, live: true, rows };
  } catch (error) {
    const fallback = JSON.parse(readFileSync(join(dataDir, "generated/mdd_consensus_fallback.json"), "utf8"));
    return {
      id: "mdd",
      label,
      ok: true,
      live: false,
      rows: fallback.players,
      note: `Live page was not reachable. Using the public snapshot dated ${fallback.updated}.`,
    };
  }
}

async function loadTankathon() {
  const label = "Tankathon big board";
  try {
    const page = await fetchText("https://www.tankathon.com/nfl/big-board");
    // The page lists the ranked 2027 big board first, then a by-school section that repeats players,
    // including players marked NR (not ranked) or labeled with a future draft year (2028, 2029).
    // Only the ranked board counts as a Tankathon ranking; the by-school copies used to give
    // unranked players fake ranks in the 200s-700s.
    const schoolSection = page.indexOf('id="big-board-by-school"');
    const html = schoolSection > 0 ? page.slice(0, schoolSection) : page;
    const rows = [];
    const futureNames = new Set();
    for (const rowHtml of html.split('<div class="mock-row nfl').slice(1)) {
      const year = rowHtml.match(/pick-number draft-year">(\d{4})</);
      const rowName = decode(rowHtml.match(/mock-row-name">([^<]+)</)?.[1] || "").trim();
      if (year && Number(year[1]) > 2027 && rowName) futureNames.add(rowName);
    }
    const blocks = html.split('class="mock-row-name"');
    for (let i = 1; i < blocks.length; i++) {
      const chunk = blocks[i].slice(0, 900);
      const name = decode(chunk.match(/^>([^<]+)</)?.[1] || "").trim();
      const meta = decode(chunk.match(/mock-row-school-position">([^<]+)</)?.[1] || "");
      const [position, college] = meta.split("|").map((s) => s.trim());
      const hw = chunk.match(/(\d)&#39;(\d{1,2})&quot;[\s\S]{0,80}?(\d{2,3})\s*<span class="lbs">/);
      if (!name || !position) continue;
      if (futureNames.has(name)) continue;
      rows.push({
        rank: rows.length + 1,
        name,
        position,
        college: college || "",
        heightIn: hw ? Number(hw[1]) * 12 + Number(hw[2]) : null,
        weightLbs: hw ? Number(hw[3]) : null,
      });
    }
    if (rows.length < 20) throw new Error("parse failed");
    // Players who appear only in the by-school lists (marked NR, or labeled for a future draft) are kept
    // as unranked candidates with no Tankathon rank. The eligibility filter decides whether they stay.
    const unranked = [];
    if (schoolSection > 0) {
      const seen = new Set(rows.map((row) => `${normName(row.name)}|${normSchool(row.college)}`));
      for (const rowHtml of page.slice(schoolSection).split('<div class="mock-row nfl').slice(1)) {
        const name = decode(rowHtml.match(/mock-row-name">([^<]+)</)?.[1] || "").trim();
        const meta = decode(rowHtml.match(/mock-row-school-position">([^<]+)</)?.[1] || "");
        const [position, college] = meta.split("|").map((x) => x.trim());
        if (!name || !position) continue;
        const key = `${normName(name)}|${normSchool(college || "")}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const year = rowHtml.match(/pick-number draft-year">(\d{4})</);
        const hw = rowHtml.match(/(\d)&#39;(\d{1,2})&quot;[\s\S]{0,80}?(\d{2,3})\s*<span class="lbs">/);
        unranked.push({
          rank: null,
          name,
          position,
          college: college || "",
          heightIn: hw ? Number(hw[1]) * 12 + Number(hw[2]) : null,
          weightLbs: hw ? Number(hw[3]) : null,
          futureDraftYear: year ? Number(year[1]) : null,
        });
      }
    }
    return { id: "tankathon", label, ok: true, live: true, rows, unranked };
  } catch (error) {
    return { id: "tankathon", label, ok: false, live: false, rows: [], note: String(error.message || error) };
  }
}

async function loadCbs() {
  const label = "CBS Sports prospect rankings";
  try {
    const html = await fetchText("https://www.cbssports.com/nfl/draft/prospect-rankings/");
    const rows = [];
    for (const row of html.split(/<tr/i).slice(1)) {
      const rankMatch = row.match(/cell-rank[^>]*>\s*(\d+)/);
      const nameMatch = row.match(/PlayerName[\s\S]*?<a[^>]*>\s*([^<]+)<\/a>/);
      if (!rankMatch || !nameMatch) continue;
      const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => decode(c[1].replace(/<[^>]+>/g, " ")).replace(/&mdash;/g, "").replace(/\s+/g, " ").trim());
      const name = decode(nameMatch[1]).trim();
      const nameIndex = cells.findIndex((c) => c === name);
      const college = nameIndex >= 0 ? cells[nameIndex + 1] || "" : "";
      const position = nameIndex >= 0 ? cells[nameIndex + 3] || "" : "";
      const height = cells.find((c) => /^\d-\d{1,2}$/.test(c));
      const weight = cells.find((c) => /^\d{3}$/.test(c));
      rows.push({
        rank: Number(rankMatch[1]),
        name,
        college,
        position,
        heightIn: height ? Number(height.split("-")[0]) * 12 + Number(height.split("-")[1]) : null,
        weightLbs: weight ? Number(weight) : null,
      });
    }
    if (rows.length < 20) throw new Error("parse failed");
    return { id: "cbs", label, ok: true, live: true, rows };
  } catch (error) {
    return { id: "cbs", label, ok: false, live: false, rows: [], note: String(error.message || error) };
  }
}

async function loadPfn() {
  const label = "Pro Football Network big board";
  try {
    const html = await fetchText("https://www.profootballnetwork.com/nfl-draft-hq/big-board");
    const scripts = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    let rows = [];
    for (const script of scripts) {
      try {
        const parsed = JSON.parse(script[1]);
        const list = parsed?.itemListElement;
        if (!Array.isArray(list) || list.length < 20) continue;
        rows = list.map((item) => ({
          rank: Number(item.position),
          name: item.item?.name || "",
          position: item.item?.jobTitle || "",
          college: item.item?.affiliation?.name || "",
        })).filter((r) => r.name);
        if (rows.length >= 20) break;
      } catch {
        // next block
      }
    }
    if (rows.length < 20) throw new Error("parse failed");
    return { id: "pfn", label, ok: true, live: true, rows };
  } catch (error) {
    return { id: "pfn", label, ok: false, live: false, rows: [], note: String(error.message || error) };
  }
}

async function loadEspnBoard() {
  const label = "ESPN best available";
  try {
    const html = await fetchText("https://www.espn.com/nfl/draft/bestavailable");
    const names = [...html.matchAll(/draftTable__headline--player">([^<]+)/g)].map((m) => decode(m[1]).trim());
    const schools = [...html.matchAll(/draftTable__headline--school">([^<]+)/g)].map((m) => decode(m[1]).trim());
    const positions = [...html.matchAll(/draftTable__headline--pos">([^<]+)/g)].map((m) => decode(m[1]).trim());
    const rows = names.map((name, i) => ({ rank: i + 1, name, position: positions[i] || "", college: schools[i] || "" }));
    if (rows.length < 10) throw new Error("parse failed");
    return { id: "espn", label, ok: true, live: true, rows };
  } catch (error) {
    return { id: "espn", label, ok: false, live: false, rows: [], note: "The public board could not be read on this refresh." };
  }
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

function blurb(player) {
  const rankBit = player.aggregatedRank
    ? `aggregated rank ${player.aggregatedRank}`
    : "not yet on two public boards";
  const prod = player.productionGrade
    ? `college production ${player.productionGrade}`
    : "college production pending";
  const ath = player.athleticScore != null ? `athletic test ${player.athleticScore}` : "testing pending";
  return `${player.college} ${player.position}, ${rankBit}, ${prod}, ${ath}.`;
}

function mergeBoards(sources, prospectsByKey) {
  const map = new Map();
  for (const source of sources.filter((s) => s.ok)) {
    for (const row of source.rows) {
      const key = playerKey(row.name, row.college);
      const hit = prospectsByKey.get(key);
      if (!map.has(key)) {
        map.set(key, {
          id: key,
          name: row.name,
          position: row.position,
          posGroup: posGroup(row.position),
          college: row.college,
          sourceRanks: {},
          heightIn: row.heightIn ?? hit?.heightIn ?? null,
          weightLbs: row.weightLbs ?? hit?.weightLbs ?? null,
          age: hit?.age ?? null,
          forty: hit?.forty ?? null,
          tenSplit: hit?.tenSplit ?? null,
          vertical: hit?.vertical ?? null,
          broadJump: hit?.broadJump ?? null,
          cone: hit?.cone ?? null,
          shuttle: hit?.shuttle ?? null,
          bench: hit?.bench ?? null,
          athleticScore: hit?.athleticScore ?? null,
          productionScore: hit?.productionScore ?? null,
          productionGrade: hit?.productionGrade ?? null,
          athleticismScore: hit?.athleticismScore ?? null,
          athleticismGrade: hit?.athleticismGrade ?? null,
          pedigreeScore: hit?.pedigreeScore ?? null,
        });
      }
      const player = map.get(key);
      const prev = player.sourceRanks[source.id];
      if (prev == null || row.rank < prev) player.sourceRanks[source.id] = row.rank;
      if (player.heightIn == null && row.heightIn != null) player.heightIn = row.heightIn;
      if (player.weightLbs == null && row.weightLbs != null) player.weightLbs = row.weightLbs;
    }
  }
  for (const source of sources.filter((s) => s.ok && Array.isArray(s.unranked))) {
    for (const row of source.unranked) {
      const key = playerKey(row.name, row.college);
      if (map.has(key)) continue;
      const twinKey = [...map.keys()].find((k) => k.split("|")[1] === normSchool(row.college) && k.split("|")[0] === normName(row.name));
      if (twinKey) continue;
      map.set(key, {
        id: key,
        name: row.name,
        position: row.position,
        posGroup: posGroup(row.position),
        college: row.college,
        sourceRanks: {},
        unrankedCandidate: true,
        futureDraftYear: row.futureDraftYear ?? null,
        heightIn: row.heightIn ?? null,
        weightLbs: row.weightLbs ?? null,
        age: null, forty: null, tenSplit: null, vertical: null, broadJump: null, cone: null, shuttle: null, bench: null,
        athleticScore: null, productionScore: null, productionGrade: null, athleticismScore: null, athleticismGrade: null, pedigreeScore: null,
      });
    }
  }
  const players = [...map.values()].map((player) => {
    const ranks = Object.values(player.sourceRanks);
    const averageRank = ranks.length ? Math.round((ranks.reduce((a, b) => a + b, 0) / ranks.length) * 10) / 10 : null;
    const sourceCount = ranks.length;
    return {
      ...player,
      sourceCount,
      averageRank,
      spread: sourceCount > 1 ? Math.max(...ranks) - Math.min(...ranks) : null,
      aggregatedRank: null,
      sortRank: averageRank,
    };
  });
  const aggregated = players.filter((p) => p.sourceCount >= 2).sort((a, b) => a.averageRank - b.averageRank || a.name.localeCompare(b.name));
  aggregated.forEach((p, i) => {
    p.aggregatedRank = i + 1;
  });
  const collapsed = [];
  for (const player of players) {
    const twin = collapsed.find((other) => {
      if (normSchool(other.college) !== normSchool(player.college)) return false;
      const a = normName(other.name).split(" ");
      const b = normName(player.name).split(" ");
      if (a.at(-1) !== b.at(-1)) return false;
      const firstA = firstKey(other.name);
      const firstB = firstKey(player.name);
      const rawA = a[0] || "";
      const rawB = b[0] || "";
      return firstA === firstB || (rawA.length >= 3 && rawB.length >= 3 && (rawA.startsWith(rawB) || rawB.startsWith(rawA)));
    });
    if (!twin) {
      collapsed.push(player);
      continue;
    }
    for (const [source, rank] of Object.entries(player.sourceRanks)) {
      if (twin.sourceRanks[source] == null || rank < twin.sourceRanks[source]) twin.sourceRanks[source] = rank;
    }
    if (twin.heightIn == null) twin.heightIn = player.heightIn;
    if (twin.weightLbs == null) twin.weightLbs = player.weightLbs;
    if ((player.name.match(/[A-Za-z]/g) || []).length > (twin.name.match(/[A-Za-z]/g) || []).length) twin.name = player.name;
  }
  const rescored = collapsed.map((player) => {
    const ranks = Object.values(player.sourceRanks);
    const averageRank = ranks.length ? Math.round((ranks.reduce((a, b) => a + b, 0) / ranks.length) * 10) / 10 : null;
    return {
      ...player,
      sourceCount: ranks.length,
      averageRank,
      spread: ranks.length > 1 ? Math.max(...ranks) - Math.min(...ranks) : null,
      aggregatedRank: null,
      sortRank: averageRank,
    };
  });
  const ranked = rescored.filter((p) => p.sourceCount >= 2).sort((a, b) => a.averageRank - b.averageRank || a.name.localeCompare(b.name));
  ranked.forEach((p, i) => {
    p.aggregatedRank = i + 1;
  });
  rescored.sort((a, b) => a.sortRank - b.sortRank || a.name.localeCompare(b.name));
  for (const player of rescored) player.blurb = blurb(player);
  return rescored;
}

async function loadOrder() {
  const html = await fetchText("https://www.tankathon.com/nfl/full-draft");
  const picks = [];
  const chunks = html.split(/(\d(?:st|nd|rd|th) Round)/);
  let round = 1;
  for (const chunk of chunks) {
    const header = chunk.match(/^(\d)(?:st|nd|rd|th) Round$/);
    if (header) {
      round = Number(header[1]);
      continue;
    }
    const rowRe = /pick-number">(\d+)([\s\S]*?)<\/tr>/g;
    let match;
    while ((match = rowRe.exec(chunk))) {
      const body = match[2];
      const slug = body.match(/team-link[\s\S]*?href="\/nfl\/([^"]+)"/)?.[1];
      const fromSlug = body.match(/class="trade"[\s\S]*?href="\/nfl\/([^"]+)"/)?.[1];
      const team = slug ? SLUG_TO_TEAM[slug] : "";
      if (!team) continue;
      picks.push({
        overall: Number(match[1]),
        round,
        team,
        originalTeam: fromSlug ? SLUG_TO_TEAM[fromSlug] || team : team,
        compensatory: match[0].includes("Compensatory pick"),
        year: 2027,
      });
    }
  }
  picks.sort((a, b) => a.overall - b.overall);
  if (picks.length < 200) throw new Error(`order parse failed (${picks.length})`);
  return picks;
}

async function loadStandings() {
  const data = JSON.parse(await fetchText("https://site.api.espn.com/apis/v2/sports/football/nfl/standings?season=2026"));
  const rows = [];
  for (const conf of data.children || []) {
    for (const entry of conf.standings.entries) {
      const stats = Object.fromEntries(entry.stats.map((s) => [s.name, s]));
      const wins = Number(stats.wins?.value || 0);
      const losses = Number(stats.losses?.value || 0);
      const ties = Number(stats.ties?.value || 0);
      rows.push({
        team: canonTeam(entry.team.abbreviation),
        wins,
        losses,
        ties,
        winPct: Number(stats.winPercent?.value || 0),
        seed: stats.playoffSeed?.value != null ? Number(stats.playoffSeed.value) : null,
        record: ties ? `${wins}-${losses}-${ties}` : `${wins}-${losses}`,
      });
    }
  }
  return rows;
}

function clamp01(n) {
  return Math.max(0, Math.min(1, n));
}

function needLabel(score) {
  if (score >= 0.62) return "Big need";
  if (score >= 0.4) return "Need";
  return "Depth";
}

function underContractPastSeason(contracts) {
  const rows = Array.isArray(contracts) ? contracts : [];
  if (!rows.length) return false;
  let latest = 0;
  let undated = false;
  for (const row of rows) {
    const year = Number(row?.season?.year || 0);
    if (year) latest = Math.max(latest, year);
    else undated = true;
  }
  return latest >= 2027 || undated;
}

function teamProduction() {
  const text = readFileSync(join(dataDir, "current/team_seasons_recent.csv"), "utf8").trim().split(/\r?\n/);
  const header = text[0].split(",");
  const rows = text.slice(1).map((line) => {
    const cols = line.split(",");
    return Object.fromEntries(header.map((key, i) => [key, cols[i]]));
  }).filter((row) => row.season === "2025" || row.season === "2026");
  const byTeam = new Map();
  for (const row of rows) {
    const team = canonTeam(row.team);
    const hit = byTeam.get(team) || { pf: [], pa: [] };
    hit.pf.push(Number(row.points_for) || 0);
    hit.pa.push(Number(row.points_against) || 0);
    byTeam.set(team, hit);
  }
  const avg = (values) => values.reduce((sum, n) => sum + n, 0) / (values.length || 1);
  const scored = [...byTeam.entries()].map(([team, hit]) => ({ team, pf: avg(hit.pf), pa: avg(hit.pa) }));
  const median = (key) => {
    const values = scored.map((row) => row[key]).sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)] || 1;
  };
  const medianPf = median("pf");
  const medianPa = median("pa");
  const out = {};
  for (const row of scored) {
    out[row.team] = {
      offenseWeak: clamp01((medianPf - row.pf) / (medianPf * 0.22)),
      defenseWeak: clamp01((row.pa - medianPa) / (medianPa * 0.22)),
    };
  }
  return out;
}

async function loadNeeds() {
  const production = teamProduction();
  const needs = [];
  for (const [team, id] of Object.entries(ESPN_IDS)) {
    const data = JSON.parse(await fetchText(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/${id}/roster`));
    const groups = {};
    for (const group of data.athletes || []) {
      const label = String(group.position || "");
      if (!["offense", "defense"].includes(label)) continue;
      for (const item of group.items || []) {
        const pos = rosterGroup(item.position?.abbreviation || "");
        if (!TARGET[pos]) continue;
        groups[pos] ??= [];
        groups[pos].push({
          age: Number(item.age) || null,
          secured: underContractPastSeason(item.contracts),
        });
      }
    }
    const unit = production[team] || { offenseWeak: 0.35, defenseWeak: 0.35 };
    const counts = {};
    const scores = {};
    const labels = {};
    for (const pos of Object.keys(TARGET)) {
      const players = groups[pos] || [];
      counts[pos] = players.length;
      const ages = players.map((p) => p.age).filter((age) => age != null);
      const avgAge = ages.length ? ages.reduce((sum, age) => sum + age, 0) / ages.length : YOUNG_AGE[pos] + 2;
      const expiring = players.length ? players.filter((p) => !p.secured).length / players.length : 1;
      const depthGap = players.length === 0 ? 1 : clamp01((TARGET[pos] - players.length) / TARGET[pos]);
      const agePressure = clamp01((avgAge - YOUNG_AGE[pos]) / 4.5);
      const prod = OFFENSE.has(pos) ? unit.offenseWeak : unit.defenseWeak;
      let score = 0.34 * depthGap + 0.22 * agePressure + 0.18 * expiring + 0.26 * prod;
      if (players.length === 0) score = Math.max(score, 0.86);
      if (players.length <= 1 && (pos === "QB" || pos === "OT")) score = Math.max(score, 0.64);
      score = Math.round(clamp01(score) * 100) / 100;
      scores[pos] = score;
      labels[pos] = needLabel(score);
    }
    const top = Object.entries(scores).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 4).map(([pos]) => pos);
    needs.push({ team, counts, needs: scores, labels, top });
  }
  return needs;
}

function futurePicks() {
  const teams = [...new Set(Object.values(SLUG_TO_TEAM))];
  const picks = [];
  let n = 1;
  for (let round = 1; round <= 7; round++) {
    for (const team of teams) {
      picks.push({ overall: 2000 + n, round, team, originalTeam: team, compensatory: false, year: 2028 });
      n++;
    }
  }
  return picks;
}

const modelPath = join(dataDir, "generated/model.json");
if (!existsSync(modelPath)) throw new Error("Run scripts/ingest.mjs first");
const model = JSON.parse(readFileSync(modelPath, "utf8"));
const prospectsByKey = new Map(model.prospects.map((p) => [p.key, p]));

const sources = await Promise.all([loadMdd(), loadTankathon(), loadCbs(), loadPfn(), loadEspnBoard()]);
const players = mergeBoards(sources, prospectsByKey);
if (players.length < 100) throw new Error("board merge produced too few players");

let orderNote = "Order, traded picks, and projected compensatory picks from the public Tankathon draft order, checked against ESPN standings.";
let picks;
try {
  picks = await loadOrder();
} catch (error) {
  throw new Error(`Could not refresh draft order: ${error.message || error}`);
}

let standings = [];
try {
  standings = await loadStandings();
} catch {
  orderNote += " ESPN standings were unavailable on this refresh.";
}

let needs = [];
let needsSource = "ESPN rosters, age, contract years, and 2025-2026 scoring";
try {
  needs = await loadNeeds();
} catch {
  needsSource = "Roster fetch failed";
}

const updatedAt = new Date().toISOString();
const board = {
  updatedAt,
  sources: sources.map((s) => ({ id: s.id, label: s.label, ok: s.ok, live: s.live, count: s.rows.length, note: s.note || null })),
  players,
};
const order = {
  updatedAt,
  source: orderNote,
  compensatoryProjected: picks.some((p) => p.compensatory),
  standings,
  picks,
  futurePicks: futurePicks(),
};
const slimModel = {
  snapshot: model.snapshot,
  generatedAt: model.generatedAt,
  charts: model.charts,
  hitRates: model.hitRates,
  needs,
  needsSource,
  pedigreeLoaded: model.pedigreeLoaded,
  contextLoaded: model.contextLoaded,
  measurablesLoaded: model.measurablesLoaded,
};

writeFileSync(join(dataDir, "board.json"), JSON.stringify(board));
writeFileSync(join(dataDir, "order.json"), JSON.stringify(order));
writeFileSync(join(dataDir, "model.json"), JSON.stringify(slimModel));
writeFileSync(join(dataDir, "meta.json"), JSON.stringify({
  updatedAt,
  boardPlayers: players.length,
  aggregatedPlayers: players.filter((p) => p.aggregatedRank != null).length,
  orderPicks: picks.length,
  sources: board.sources,
}, null, 2));

console.log(`refresh: ${players.length} players, ${picks.length} picks, sources ${sources.filter((s) => s.ok).map((s) => s.id).join(",")}`);
for (const s of sources) console.log(`  ${s.id}: ${s.ok ? s.rows.length : "fail"} ${s.note || ""}`);
