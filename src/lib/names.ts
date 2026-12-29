const SCHOOL_ALIASES: Record<string, string> = {
  "ole miss": "mississippi",
  mississippi: "mississippi",
  "miami fl": "miami",
  "miami florida": "miami",
  miami: "miami",
  "ohio st": "ohio state",
  "penn st": "penn state",
  "florida st": "florida state",
  "michigan st": "michigan state",
  "mississippi st": "mississippi state",
  "arizona st": "arizona state",
  "oklahoma st": "oklahoma state",
  pitt: "pittsburgh",
  "southern california": "usc",
  "louisiana state": "lsu",
  "nc state": "north carolina state",
};

export function normName(name: string): string {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\b(jr|sr|ii|iii|iv|v)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normSchool(school: string): string {
  const raw = String(school || "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return SCHOOL_ALIASES[raw] || raw;
}

export function playerKey(name: string, school: string): string {
  return `${normName(name)}|${normSchool(school)}`;
}

export function posGroup(pos: string): string {
  const p = String(pos || "").toUpperCase();
  if (p === "QB") return "QB";
  if (p === "RB" || p === "FB" || p === "HB") return "RB";
  if (p === "WR") return "WR";
  if (p === "TE") return "TE";
  if (p === "OT" || p === "T") return "OT";
  if (p === "G" || p === "OG" || p === "C" || p === "IOL") return "IOL";
  if (p === "OL") return "OL";
  if (p === "EDGE" || p === "DE" || p === "OLB") return "EDGE";
  if (p === "DL" || p === "DT" || p === "NT") return "DL";
  if (p === "LB" || p === "ILB" || p === "MLB") return "LB";
  if (p === "CB" || p === "DB") return "CB";
  if (p === "S" || p === "SAF" || p === "FS" || p === "SS") return "S";
  if (p === "K" || p === "PK") return "K";
  if (p === "P") return "P";
  return p || "ATH";
}

export function formatHeight(inches: number | null | undefined): string {
  if (inches == null || !Number.isFinite(inches)) return "";
  const ft = Math.floor(inches / 12);
  const inch = Math.round(inches % 12);
  return `${ft}'${inch}"`;
}

export function letterFromScore(score: number | null | undefined): string {
  if (score == null) return "";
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
