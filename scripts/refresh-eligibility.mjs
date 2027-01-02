import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outPath = join(root, "data", "eligibility.json");
const SOURCE = "https://www.nfl.com/news/2027-nfl-draft-underclassmen-tracker-which-college-football-players-intend-to-enter";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const POSITIONS = new Set(["QB", "RB", "FB", "WR", "TE", "OL", "OT", "T", "IOL", "G", "C", "EDGE", "DE", "DL", "DT", "LB", "CB", "S", "DB", "P", "K", "LS", "ATH"]);

function decode(html) {
  return html
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#0*(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ");
}

function textOf(html) {
  return decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function schoolName(text) {
  if (!text || text.length > 32) return "";
  if (!/^[A-Z0-9 .&'-]+$/.test(text)) return "";
  if (text === text.toUpperCase() && /[A-Z]/.test(text)) return text;
  return "";
}

function parseDeclared(html) {
  const start = html.search(/Prospects who intend to enter/i);
  const slice = start >= 0 ? html.slice(start) : html;
  const declared = [];
  let school = "";
  const tokens = slice.matchAll(/<(h4|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi);
  for (const token of tokens) {
    const tag = token[1].toLowerCase();
    const text = textOf(token[2]);
    if (tag === "h4" || tag === "p") {
      const nextSchool = schoolName(text);
      if (nextSchool) school = nextSchool;
      continue;
    }
    if (!school) continue;
    const match = text.match(/^(.+?),\s*([A-Za-z/]+)$/);
    if (!match) continue;
    const position = match[2].trim().toUpperCase();
    if (!POSITIONS.has(position)) continue;
    const name = match[1].trim();
    if (!name || name.length > 40 || /preference|privacy|cookie/i.test(name)) continue;
    declared.push({ name, position: match[2].trim(), school });
  }
  return declared;
}

const previous = existsSync(outPath) ? JSON.parse(readFileSync(outPath, "utf8")) : null;
let declared = previous?.declared || [];
let live = false;
let note = "Using the last saved underclassmen list.";

try {
  const response = await fetch(SOURCE, { headers: { "user-agent": UA } });
  if (!response.ok) throw new Error(`status ${response.status}`);
  const html = await response.text();
  const parsed = parseDeclared(html);
  if (parsed.length < 10) throw new Error("list too short");
  declared = parsed;
  live = true;
  note = "The board keeps projected draftable seniors, redshirt juniors, and juniors. Undeclared underclassmen stay marked until the January 19 deadline, a return to school, or the official early-entry list removes them.";
} catch (error) {
  if (!declared.length) throw new Error(`Could not refresh eligibility: ${error.message || error}`);
  note = `The public declaration page could not be read. ${note}`;
}

const payload = {
  updatedAt: new Date().toISOString(),
  draftYear: 2027,
  source: SOURCE,
  live,
  note,
  deadlines: {
    earlyApplication: "2027-01-04",
    application: "2027-01-19",
    championshipApplication: "2027-01-28",
    finalLeagueList: "2027-01-29",
  },
  declared,
  returners: previous?.returners || [],
};

writeFileSync(outPath, JSON.stringify(payload, null, 2));

// PFN declarations tracker: declared, returning, and all-star invite rows with class and date.
const PFN_TRACKER = "https://www.profootballnetwork.com/nfl-draft-hq/draft-declarations";
const MONTHS = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };
function isoDate(text) {
  const m = String(text || "").match(/([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),\s*(\d{4})/);
  if (!m) return null;
  const month = MONTHS[m[1].toLowerCase()];
  return month ? `${m[3]}-${month}-${String(m[2]).padStart(2, "0")}` : null;
}
function parsePfnTracker(html) {
  const text = decode(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, "\n"));
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const statuses = new Set(["Declared", "Returning", "All-Star Invite"]);
  const rows = [];
  for (let i = 0; i < lines.length - 3; i++) {
    if (!statuses.has(lines[i + 1]) || lines[i + 2] !== "\u00b7") continue;
    const date = isoDate(lines[i + 3]);
    let k = i + 4;
    let reason = "";
    if (lines[k] === "Reason:") {
      reason = lines[k + 1] || "";
      k += 2;
    }
    const status = lines[k];
    if (!statuses.has(status)) continue;
    rows.push({ name: lines[i], status, school: lines[k + 2] || "", class: lines[k + 3] || "", date, reason });
    i = k;
  }
  return rows;
}

let tracker = previous?.tracker || null;
try {
  const response = await fetch(PFN_TRACKER, { headers: { "user-agent": UA } });
  if (!response.ok) throw new Error(`status ${response.status}`);
  const rows = parsePfnTracker(await response.text());
  if (rows.length < 50) throw new Error("tracker too short");
  tracker = { source: PFN_TRACKER, updatedAt: new Date().toISOString(), rows };
} catch (error) {
  console.log(`eligibility: declarations tracker not refreshed (${error.message || error}); keeping the saved copy`);
}

// Update the committed per-player eligibility facts with new announcements.
const factsPath = join(root, "data", "current", "eligibility_players.json");
if (existsSync(factsPath) && tracker?.rows?.length) {
  const facts = JSON.parse(readFileSync(factsPath, "utf8"));
  const norm = (name) => String(name || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\b(jr|sr|ii|iii|iv|v)\b/g, " ").replace(/\s+/g, " ").trim();
  const SCHOOL_ALIAS = { "ole miss": "mississippi", "miami fl": "miami", "miami florida": "miami", "nc state": "north carolina state", usc: "usc", "southern california": "usc", "pitt": "pittsburgh" };
  const schoolKey = (school) => {
    const key = String(school || "").toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9 ]/g, " ").replace(/\bst\b/g, "state").replace(/\s+/g, " ").trim();
    return SCHOOL_ALIAS[key] || key;
  };
  const schoolMatch = (a, b) => {
    const x = schoolKey(a), y = schoolKey(b);
    if (!x || !y) return false;
    return x === y || x.startsWith(y) || y.startsWith(x) || x.includes(y) || y.includes(x);
  };
  const byName = new Map();
  for (const row of tracker.rows) {
    const key = norm(row.name);
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(row);
  }
  const nflDeclared = new Set(declared.map((row) => norm(row.name)));
  let changes = 0;
  for (const player of facts.players) {
    if (player.status === "ineligible") continue;
    const rows = (byName.get(norm(player.name)) || []).filter((row) => schoolMatch(row.school, player.college));
    const latest = rows.filter((row) => row.status === "Declared" || row.status === "Returning").sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))[0];
    let next = null;
    if (latest) next = latest.status === "Declared" ? "declared" : "returning";
    else if (nflDeclared.has(norm(player.name))) next = "declared";
    if (!next || next === player.status) continue;
    // Seniors who are out of eligibility stay seniors unless they announce a return.
    if (player.status === "senior" && next === "declared") continue;
    console.log(`eligibility: ${player.name} (${player.college}) ${player.status} -> ${next}${latest?.date ? ` (${latest.date})` : ""}`);
    player.status = next;
    player.statusSource = latest ? `declarations tracker ${latest.date || ""}`.trim() : "NFL.com underclassmen tracker";
    changes++;
  }
  if (changes) writeFileSync(factsPath, JSON.stringify(facts, null, 1));
  console.log(`eligibility: ${changes} status changes from public trackers`);
}

// The per-player facts file carries statuses; keep eligibility.json small.
payload.returners = previous?.returners || [];
payload.note = "The board keeps players who are eligible for the 2027 draft: seniors and players out of eligibility, and underclassmen who have declared. Players who announced a return to school are removed, and players who are not yet three years out of high school are removed. Eligible underclassmen who have not announced stay only while at least one public big board ranks them, tagged Undeclared, and drop off after the January 28 championship deadline if they have not declared.";
writeFileSync(outPath, JSON.stringify(payload, null, 2));
console.log(`eligibility: ${declared.length} declared underclassmen on NFL.com, ${tracker?.rows?.length || 0} tracker rows, live ${live}`);
