import { readFileSync } from "node:fs";

const board = JSON.parse(readFileSync("data/board.json", "utf8"));
const order = JSON.parse(readFileSync("data/order.json", "utf8"));
const model = JSON.parse(readFileSync("data/model.json", "utf8"));
const needsFile = JSON.parse(readFileSync("data/needs.json", "utf8"));

const top = board.players.find((p) => p.aggregatedRank === 1);
if (!top) throw new Error("No aggregated rank 1");
if (board.players.filter((p) => p.aggregatedRank).length < 40) throw new Error("Too few aggregated players");
if (board.players.length < order.picks.length) throw new Error("Board is shorter than a full seven-round draft");
if (!board.players.some((p) => p.name === "Jeremiah Smith" && p.undeclared)) throw new Error("Undeclared junior missing from the board");
if (order.picks.length < 224) throw new Error("Draft order is short");
if (order.picks[1]?.team !== "TEN") throw new Error("Expected Titans at pick 2 in the current order");
if (!model.charts.jimmyJohnson["1"] || !model.charts.richHill["1"]) throw new Error("Missing trade charts");
if (!needsFile.teams?.some((row) => row.team === "TEN")) throw new Error("Missing Titans roster gaps");
const titans = needsFile.teams.find((row) => row.team === "TEN");
if (!titans?.ranked?.length) throw new Error("Titans ranked needs are missing");
if (!titans?.labels || !Object.values(titans.labels).some((label) => label === "Need" || label === "Big need")) {
  throw new Error("Titans needs did not produce a readable need label");
}
if (board.players.some((p) => /Not listed|Fit 0|unmatched/.test(p.blurb || ""))) throw new Error("Prospect note still uses blank copy");

const blob = JSON.stringify({ board, order, model });
if (blob.includes("\u2014")) throw new Error("Em dash found in published data");
if (board.players.some((p) => /&#|&amp;|&apos;/.test(p.name))) throw new Error("Undecoded player name");
const keys = new Set(board.players.map((p) => p.id));
if (keys.size !== board.players.length) throw new Error("Duplicate player ids");
const identities = board.players.map((p) => `${p.name.toLowerCase().replace(/[^a-z0-9]/g, "")}|${p.college.toLowerCase().replace(/[^a-z0-9]/g, "")}`);
if (new Set(identities).size !== identities.length) throw new Error("Duplicate player identities remain on the board");
if (board.players.some((p) => p.name === "Kelley Jones" && /miss/i.test(p.college)) && board.players.filter((p) => p.name === "Kelley Jones").length > 1) {
  throw new Error("Kelley Jones is still split across school labels");
}

console.log(`smoke: ${top.name} is aggregated rank 1, ${order.picks.length} picks, ${board.players.length} players`);
