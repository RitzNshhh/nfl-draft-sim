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

const today = new Date().toISOString().slice(0, 10);
const boardPath = join(root, "data", "board.json");
const candidatePath = join(root, "data", "current", "prospect_candidates_2027.csv");
if (today > payload.deadlines.application && existsSync(boardPath) && existsSync(candidatePath)) {
  const board = JSON.parse(readFileSync(boardPath, "utf8"));
  const declaredNames = new Set(declared.map((row) => String(row.name || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\b(jr|sr|ii|iii|iv|v)\b/g, " ").replace(/\s+/g, " ").trim()));
  const returnerNames = new Set((payload.returners || []).map((row) => String(typeof row === "string" ? row : row.name || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\b(jr|sr|ii|iii|iv|v)\b/g, " ").replace(/\s+/g, " ").trim()));
  const classByName = new Map();
  for (const line of readFileSync(candidatePath, "utf8").split(/\r?\n/).slice(1)) {
    if (!line.trim()) continue;
    const cells = line.split(",");
    const name = String(cells[1] || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\b(jr|sr|ii|iii|iv|v)\b/g, " ").replace(/\s+/g, " ").trim();
    const classYear = Number(cells[5]);
    if (name && Number.isFinite(classYear) && !classByName.has(name)) classByName.set(name, classYear);
  }
  const before = board.players.length;
  board.players = board.players.filter((player) => {
    const name = String(player.name || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\b(jr|sr|ii|iii|iv|v)\b/g, " ").replace(/\s+/g, " ").trim();
    if (returnerNames.has(name)) return false;
    const classYear = classByName.get(name);
    if (classYear != null && classYear >= 4) return true;
    if (declaredNames.has(name)) return true;
    if (classYear != null && classYear < 4) return false;
    return true;
  });
  writeFileSync(boardPath, JSON.stringify(board));
  payload.note = "The January underclass deadline has passed. Undeclared underclassmen who are absent from the official early-entry list, and players who returned to school, are off the board.";
  writeFileSync(outPath, JSON.stringify(payload, null, 2));
  console.log(`eligibility removals: ${before - board.players.length} players ruled out after the deadline`);
}

console.log(`eligibility: ${declared.length} declared underclassmen, live ${live}`);
