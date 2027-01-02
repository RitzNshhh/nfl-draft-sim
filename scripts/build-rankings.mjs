// Recomputes the ranking sources after the board changes (daily refresh, eligibility removals, additions).
// Reads data/board.json and data/rankings.json, rewrites the stored public baseline positions for the players
// on the board, and writes data/generated/rankings_status.json with coverage notes.
// Model scores are not recomputed here: a player new to the board has no score until the offline model runs
// (see "Updating testing data" in README.md). Such players follow every scored player in the Ritz Algorithm order.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const boardPath = join(root, "data", "board.json");
const rankingsPath = join(root, "data", "rankings.json");
if (!existsSync(rankingsPath)) {
  console.log("rankings: data/rankings.json is missing, nothing to recompute");
  process.exit(0);
}
const board = JSON.parse(readFileSync(boardPath, "utf8"));
const rankings = JSON.parse(readFileSync(rankingsPath, "utf8"));
const players = board.players;

// Same baseline as the preview: players on at least one public board by average public rank, then unlisted players.
const listed = players.filter((p) => (p.sourceCount || 0) > 0).sort((a, b) => a.averageRank - b.averageRank || a.name.localeCompare(b.name));
const unlisted = players.filter((p) => !((p.sourceCount || 0) > 0));
const baseline = new Map([...listed, ...unlisted].map((p, i) => [p.id, i + 1]));

let baselineChanges = 0;
const missingScore = [];
const newcomers = players.filter((p) => !rankings.players[p.id]);
for (const p of newcomers) {
  // Slot the new player next to the existing player just ahead of him on the current public baseline.
  const ahead = [...listed, ...unlisted].slice(0, baseline.get(p.id) - 1).reverse().find((q) => rankings.players[q.id]);
  const anchor = ahead ? rankings.players[ahead.id].baselineRank : 0;
  rankings.players[p.id] = { score: null, baselineRank: anchor + 0.5 };
  baselineChanges++;
}
for (const p of players) {
  const row = rankings.players[p.id];
  if (!row || row.score == null) {
    missingScore.push({ id: p.id, name: p.name, college: p.college });
  }
  // Players already scored keep their stored baseline position, so removals only close the gaps.
  // Only a player new to the board gets a baseline position, placed by the current public baseline.
}
const ids = new Set(players.map((p) => p.id));
const dropped = Object.keys(rankings.players).filter((id) => !ids.has(id));
for (const id of dropped) delete rankings.players[id];
for (const source of ["modified", "ritz"]) {
  const comps = rankings.comps?.[source];
  if (!comps) continue;
  for (const id of Object.keys(comps)) if (!ids.has(id)) delete comps[id];
}
const missingComps = {};
for (const source of ["modified", "ritz"]) {
  missingComps[source] = players.filter((p) => !rankings.comps?.[source]?.[p.id]).length;
}
writeFileSync(rankingsPath, JSON.stringify(rankings));

// Recompute the orders with the same rules the site uses, and record them for review.
const { transform } = await import("esbuild");
const ts = readFileSync(join(root, "src", "lib", "rankings.ts"), "utf8");
const { code } = await transform(ts, { loader: "ts", format: "esm" });
const lib = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
const ranks = lib.computeSourceRanks(players, rankings);
const orders = players.map((p) => ({
  id: p.id,
  consensus: ranks.consensus.get(p.id),
  continuation: ranks.continuation.has(p.id),
  modified: ranks.modified.get(p.id),
  ritz: ranks.ritz.get(p.id),
}));
mkdirSync(join(root, "data", "generated"), { recursive: true });
writeFileSync(join(root, "data", "generated", "rankings_status.json"), JSON.stringify({
  boardPlayers: players.length,
  modifiedModelWeight: rankings.modifiedModelWeight,
  baselineChanges,
  removedFromRankings: dropped.length,
  missingScore,
  playersWithoutStoredSourceComps: missingComps,
  orders,
}, null, 1));
console.log("rankings: " + players.length + " players, " + baselineChanges + " baseline positions changed, " + dropped.length + " removed, " + missingScore.length + " without a model score, weight " + rankings.modifiedModelWeight);
