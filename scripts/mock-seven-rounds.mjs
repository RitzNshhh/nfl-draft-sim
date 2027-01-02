import { readFileSync } from "node:fs";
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
const engineUrl = await loadModule("src/engine.ts", (code) => {
  const replaced = code.replace(/from ["']\.\/lib\/positions["']/g, "from " + JSON.stringify(positionsUrl));
  return replaced;
});
const { cpuSelect, gradePick } = await import(engineUrl);

const board = read("board.json");
const order = read("order.json");
const model = read("model.json");
const needs = read("needs.json");
const additions = new Set(read("current/additional_prospects.json").players.map((e) => e.player.id));
const facts = read("current/eligibility_players.json").players;

const scenarios = [
  ["current board", board.players],
  ["after removing undeclared underclassmen", board.players.filter((p) => !p.undeclared)],
];
for (const [label, players] of scenarios) {
  const picks = order.picks.filter((p) => p.round >= 1 && p.round <= 7);
  let available = players.map((p) => ({ ...p }));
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
  const unique = new Set(made.map((m) => m.player.id));
  if (made.length !== picks.length || unique.size !== picks.length) throw new Error(label + ": incomplete or duplicate draft");
  if (new Set(made.map((m) => m.slot.round)).size !== 7) throw new Error(label + ": did not play seven rounds");
  const last = made.at(-1);
  console.log("mock: " + label + ": " + made.length + "/" + picks.length + " picks, 7 rounds, last pick " + last.player.name + ", " + made.filter((m) => additions.has(m.player.id)).length + " added players drafted, " + available.length + " remaining");
}

for (const p of board.players.filter((p) => additions.has(p.id))) {
  const fact = facts.find((f) => f.id === p.id);
  if (!fact) throw new Error("Added player has no eligibility facts: " + p.name);
  if (!["senior", "declared"].includes(fact.status)) throw new Error("Added player is not eligible: " + p.name);
  if (fact.hsClass && Number(fact.hsClass) >= 2025) throw new Error("Added player is too young: " + p.name);
  if (!p.floorComp || !p.ceilingComp || p.floorComp === p.ceilingComp) throw new Error("Added player comparisons missing: " + p.name);
}
for (const p of board.players) {
  if (!Array.isArray(p.allstar_games)) throw new Error("All-star field missing: " + p.name);
  for (const game of p.allstar_games) {
    if (!game.game || !["invited", "accepted"].includes(game.status) || !/^https:\/\//.test(game.source_url)) {
      throw new Error("Invalid all-star entry: " + p.name);
    }
  }
}
