import { readFileSync, existsSync } from "node:fs";

const plain = (value) => String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const additionalName = (value) => plain(value).replace(/[^a-z0-9 ]/g, "").replace(/\b(jr|sr|ii|iii|iv|v)\b/g, " ").replace(/\s+/g, " ").trim();
const aliases = {
  "ole miss": "mississippi", "miami": "miami", "miami fl": "miami", "miami florida": "miami",
  "nc state": "north carolina state", "miss state": "mississippi state", "pitt": "pittsburgh",
  "southern california": "usc", "fiu": "florida international",
};
export const additionalSchool = (value) => {
  const key = plain(value).replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9 ]/g, " ").replace(/\bst\b/g, "state").replace(/\s+/g, " ").trim();
  return aliases[key] || key;
};
const nicknames = {
  sammy: "samuel", sam: "samuel", mike: "michael", chris: "christopher", will: "william", joe: "joseph",
  nick: "nicholas", alex: "alexander", matt: "matthew", ben: "benjamin", zach: "zachary", josh: "joshua",
  charlie: "charles", jake: "jacob", cam: "cameron", tony: "anthony", rob: "robert",
};
function samePerson(a, b) {
  const x = additionalName(a.name), y = additionalName(b.name);
  if (x === y) {
    // The same full name is treated as the same player, including across a transfer.
    return true;
  }
  if (additionalSchool(a.college) !== additionalSchool(b.college)) return false;
  const p = x.split(" "), q = y.split(" ");
  if (p.length < 2 || q.length < 2 || p.at(-1) !== q.at(-1)) return false;
  const firstA = nicknames[p[0]] || p[0], firstB = nicknames[q[0]] || q[0];
  return firstA === firstB || (firstA.length >= 3 && firstB.length >= 3 && (firstA.startsWith(firstB) || firstB.startsWith(firstA)));
}

// The daily refresh rebuilds the board from public lists, so restore the saved additions before filtering.
export function mergeAdditionalProspects(players, path) {
  if (!existsSync(path)) return new Map();
  const entries = JSON.parse(readFileSync(path, "utf8")).players || [];
  const statsById = new Map();
  for (const entry of entries) {
    const added = entry.player;
    const existing = players.find((p) => p.id === added.id) || players.find((p) => samePerson(p, added));
    if (existing) {
      if (existing.heightIn == null) existing.heightIn = added.heightIn;
      if (existing.weightLbs == null) existing.weightLbs = added.weightLbs;
      if (existing.productionScore == null && added.productionScore != null) {
        existing.productionScore = added.productionScore;
        existing.productionGrade = added.productionGrade;
      }
      statsById.set(existing.id, { ...entry.stats, originalId: added.id });
    } else {
      players.push({ ...added, sourceRanks: { ...added.sourceRanks } });
      statsById.set(added.id, { ...entry.stats, originalId: added.id });
    }
  }
  return statsById;
}
