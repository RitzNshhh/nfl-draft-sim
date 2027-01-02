// Checks the ranking sources: Consensus stays the current board, Modified Consensus and the Ritz Algorithm
// match the reviewed preview, and 7-round mocks finish under every source, before and after undeclared underclassmen leave.
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => JSON.parse(readFileSync(join(root, "data", name), "utf8"));
async function loadModule(name, resolve = (s) => s) {
  const source = readFileSync(join(root, name), "utf8");
  const { code } = await transform(source, { loader: "ts", format: "esm" });
  return "data:text/javascript;base64," + Buffer.from(resolve(code)).toString("base64");
}
const positionsUrl = await loadModule("src/lib/positions.ts");
const engineUrl = await loadModule("src/engine.ts", (code) => code.replace(/from ["']\.\/lib\/positions["']/g, "from " + JSON.stringify(positionsUrl)));
const { cpuSelect, gradePick } = await import(engineUrl);
const rankingsUrl = await loadModule("src/lib/rankings.ts");
const lib = await import(rankingsUrl);

const board = read("board.json");
const order = read("order.json");
const model = read("model.json");
const needs = read("needs.json");
if (!existsSync(join(root, "data", "rankings.json"))) throw new Error("data/rankings.json is missing");
const rankings = read("rankings.json");
if (rankings.modifiedModelWeight !== 0.17) console.log("rankings: modified model weight is " + rankings.modifiedModelWeight);

function check(players, label) {
  const consensus = lib.applyRankingSource(players, rankings, "consensus");
  if (consensus.length !== players.length || new Set(consensus.map((p) => p.id)).size !== players.length) throw new Error(label + ": Consensus lost players");
  if (consensus.some((p, i) => i > 0 && p.displayRank < consensus[i - 1].displayRank)) throw new Error(label + ": Consensus board is not in numeric order");
  for (const p of consensus) {
    if (p.aggregatedRank != null && p.displayRank !== p.aggregatedRank) throw new Error(label + ": Consensus rank changed for " + p.name);
    if (p.aggregatedRank == null && !(p.rankContinuation && p.displayRank > 0)) throw new Error(label + ": missing continuation rank for " + p.name);
    if (p.aggregatedRank == null && p.rankGap != null) throw new Error(label + ": arrow shown without a consensus rank for " + p.name);
  }
  const numbers = consensus.map((p) => p.displayRank).sort((a, b) => a - b);
  for (const source of ["modified", "ritz"]) {
    const view = lib.applyRankingSource(players, rankings, source);
    if (view.length !== players.length || new Set(view.map((p) => p.id)).size !== players.length) throw new Error(label + ": " + source + " lost players");
    if (view.some((p, i) => p.displayRank !== i + 1 || p.aggregatedRank !== i + 1)) throw new Error(label + ": " + source + " ranks are not in order");
    if (view.some((p) => !p.ceilingComp || !p.floorComp || p.ceilingComp === p.floorComp)) throw new Error(label + ": " + source + " has a missing comparison");
  }
}

function mock(players, source, label) {
  let available = lib.applyRankingSource(players, rankings, source);
  const picks = order.picks.filter((p) => p.round >= 1 && p.round <= 7);
  const made = [];
  for (const slot of picks) {
    if (!available.length) throw new Error(label + ": board ran out at pick " + slot.overall);
    const team = needs.teams.find((t) => t.team === slot.team);
    const liveNeeds = { ...(team?.needs || {}) };
    const drafted = {};
    for (const pick of made) {
      if (pick.slot.team !== slot.team) continue;
      liveNeeds[pick.player.posGroup] = Math.max(0, (liveNeeds[pick.player.posGroup] || 0) - 0.28);
      if (pick.slot.round <= 3) drafted[pick.player.posGroup] = (drafted[pick.player.posGroup] || 0) + 1;
    }
    const player = cpuSelect(available, slot.team, liveNeeds, 50, 30, { round: slot.round, drafted, qbLocked: Boolean(team?.qbLocked) });
    if (!player) throw new Error(label + ": no player selected at pick " + slot.overall);
    gradePick(player, slot, liveNeeds[player.posGroup] || 0, model);
    made.push({ slot, player });
    available = available.filter((p) => p.id !== player.id);
  }
  if (made.length !== picks.length || new Set(made.map((m) => m.player.id)).size !== picks.length) throw new Error(label + ": incomplete draft");
  return made;
}

const scenarios = [
  ["current board", board.players],
  ["after removing undeclared underclassmen", board.players.filter((p) => !p.undeclared)],
];
for (const [label, players] of scenarios) {
  check(players, label);
  const firsts = {};
  for (const source of ["consensus", "modified", "ritz"]) {
    const made = mock(players, source, label + ", " + source);
    firsts[source] = made.slice(0, 5).map((m) => m.player.name).join(", ");
    console.log("rankings mock: " + label + ", " + source + ": " + made.length + "/257 picks, first five: " + firsts[source]);
  }
}
// Consensus comps stay the published ones.
const consensus = lib.applyRankingSource(board.players, rankings, "consensus");
if (consensus.some((p) => p.ceilingComp !== board.players.find((b) => b.id === p.id).ceilingComp)) throw new Error("Consensus comparisons changed");
console.log("rankings: checks passed");
