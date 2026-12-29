export type TeamInfo = {
  id: string;
  abbr: string;
  name: string;
  short: string;
  color: string;
  alt: string;
};

export const TEAMS: TeamInfo[] = [
  { id: "ARI", abbr: "ARI", name: "Arizona Cardinals", short: "Cardinals", color: "#97233F", alt: "#FFB612" },
  { id: "ATL", abbr: "ATL", name: "Atlanta Falcons", short: "Falcons", color: "#A71930", alt: "#000000" },
  { id: "BAL", abbr: "BAL", name: "Baltimore Ravens", short: "Ravens", color: "#241773", alt: "#9E7C0C" },
  { id: "BUF", abbr: "BUF", name: "Buffalo Bills", short: "Bills", color: "#00338D", alt: "#C60C30" },
  { id: "CAR", abbr: "CAR", name: "Carolina Panthers", short: "Panthers", color: "#0085CA", alt: "#101820" },
  { id: "CHI", abbr: "CHI", name: "Chicago Bears", short: "Bears", color: "#0B162A", alt: "#C83803" },
  { id: "CIN", abbr: "CIN", name: "Cincinnati Bengals", short: "Bengals", color: "#FB4F14", alt: "#000000" },
  { id: "CLE", abbr: "CLE", name: "Cleveland Browns", short: "Browns", color: "#311D00", alt: "#FF3C00" },
  { id: "DAL", abbr: "DAL", name: "Dallas Cowboys", short: "Cowboys", color: "#041E42", alt: "#869397" },
  { id: "DEN", abbr: "DEN", name: "Denver Broncos", short: "Broncos", color: "#FB4F14", alt: "#002244" },
  { id: "DET", abbr: "DET", name: "Detroit Lions", short: "Lions", color: "#0076B6", alt: "#B0B7BC" },
  { id: "GB", abbr: "GB", name: "Green Bay Packers", short: "Packers", color: "#203731", alt: "#FFB612" },
  { id: "HOU", abbr: "HOU", name: "Houston Texans", short: "Texans", color: "#03202F", alt: "#A71930" },
  { id: "IND", abbr: "IND", name: "Indianapolis Colts", short: "Colts", color: "#002C5F", alt: "#A2AAAD" },
  { id: "JAX", abbr: "JAX", name: "Jacksonville Jaguars", short: "Jaguars", color: "#006778", alt: "#D7A22A" },
  { id: "KC", abbr: "KC", name: "Kansas City Chiefs", short: "Chiefs", color: "#E31837", alt: "#FFB81C" },
  { id: "LA", abbr: "LAR", name: "Los Angeles Rams", short: "Rams", color: "#003594", alt: "#FFA300" },
  { id: "LAC", abbr: "LAC", name: "Los Angeles Chargers", short: "Chargers", color: "#0080C6", alt: "#FFC20E" },
  { id: "LV", abbr: "LV", name: "Las Vegas Raiders", short: "Raiders", color: "#000000", alt: "#A5ACAF" },
  { id: "MIA", abbr: "MIA", name: "Miami Dolphins", short: "Dolphins", color: "#008E97", alt: "#FC4C02" },
  { id: "MIN", abbr: "MIN", name: "Minnesota Vikings", short: "Vikings", color: "#4F2683", alt: "#FFC62F" },
  { id: "NE", abbr: "NE", name: "New England Patriots", short: "Patriots", color: "#002244", alt: "#C60C30" },
  { id: "NO", abbr: "NO", name: "New Orleans Saints", short: "Saints", color: "#D3BC8D", alt: "#101820" },
  { id: "NYG", abbr: "NYG", name: "New York Giants", short: "Giants", color: "#0B2265", alt: "#A71930" },
  { id: "NYJ", abbr: "NYJ", name: "New York Jets", short: "Jets", color: "#125740", alt: "#000000" },
  { id: "PHI", abbr: "PHI", name: "Philadelphia Eagles", short: "Eagles", color: "#004C54", alt: "#A5ACAF" },
  { id: "PIT", abbr: "PIT", name: "Pittsburgh Steelers", short: "Steelers", color: "#FFB612", alt: "#101820" },
  { id: "SEA", abbr: "SEA", name: "Seattle Seahawks", short: "Seahawks", color: "#002244", alt: "#69BE28" },
  { id: "SF", abbr: "SF", name: "San Francisco 49ers", short: "49ers", color: "#AA0000", alt: "#B3995D" },
  { id: "TB", abbr: "TB", name: "Tampa Bay Buccaneers", short: "Buccaneers", color: "#D50A0A", alt: "#FF7900" },
  { id: "TEN", abbr: "TEN", name: "Tennessee Titans", short: "Titans", color: "#0C2340", alt: "#4B92DB" },
  { id: "WAS", abbr: "WAS", name: "Washington Commanders", short: "Commanders", color: "#5A1414", alt: "#FFB612" },
];

export const TEAM_BY_ID = Object.fromEntries(TEAMS.map((t) => [t.id, t]));

const ALIASES: Record<string, string> = {
  LAR: "LA",
  STL: "LA",
  WSH: "WAS",
  WFT: "WAS",
  JAC: "JAX",
  GNB: "GB",
  KAN: "KC",
  NWE: "NE",
  NOR: "NO",
  SFO: "SF",
  TAM: "TB",
  LVR: "LV",
  OAK: "LV",
  SD: "LAC",
  SDG: "LAC",
};

export function canonTeam(code: string | null | undefined): string {
  const raw = String(code || "").toUpperCase();
  return ALIASES[raw] || raw;
}

export const SLUG_TO_TEAM: Record<string, string> = {
  cardinals: "ARI",
  falcons: "ATL",
  ravens: "BAL",
  bills: "BUF",
  panthers: "CAR",
  bears: "CHI",
  bengals: "CIN",
  browns: "CLE",
  cowboys: "DAL",
  broncos: "DEN",
  lions: "DET",
  packers: "GB",
  texans: "HOU",
  colts: "IND",
  jaguars: "JAX",
  chiefs: "KC",
  rams: "LA",
  chargers: "LAC",
  raiders: "LV",
  dolphins: "MIA",
  vikings: "MIN",
  patriots: "NE",
  saints: "NO",
  giants: "NYG",
  jets: "NYJ",
  eagles: "PHI",
  steelers: "PIT",
  seahawks: "SEA",
  "49ers": "SF",
  buccaneers: "TB",
  titans: "TEN",
  commanders: "WAS",
};

export const ESPN_TEAM_IDS: Record<string, string> = {
  ARI: "22",
  ATL: "1",
  BAL: "33",
  BUF: "2",
  CAR: "29",
  CHI: "3",
  CIN: "4",
  CLE: "5",
  DAL: "6",
  DEN: "7",
  DET: "8",
  GB: "9",
  HOU: "34",
  IND: "11",
  JAX: "30",
  KC: "12",
  LA: "14",
  LAC: "24",
  LV: "13",
  MIA: "15",
  MIN: "16",
  NE: "17",
  NO: "18",
  NYG: "19",
  NYJ: "20",
  PHI: "21",
  PIT: "23",
  SEA: "26",
  SF: "25",
  TB: "27",
  TEN: "10",
  WAS: "28",
};

export const NEED_GROUPS = ["QB", "RB", "WR", "TE", "OT", "IOL", "EDGE", "DL", "LB", "CB", "S"] as const;

export const TARGET_DEPTH: Record<string, number> = {
  QB: 3,
  RB: 4,
  WR: 6,
  TE: 3,
  OT: 4,
  IOL: 5,
  EDGE: 4,
  DL: 5,
  LB: 5,
  CB: 5,
  S: 4,
  K: 1,
  P: 1,
};

export function rosterGroup(abbr: string): string {
  const p = abbr.toUpperCase();
  if (p === "QB") return "QB";
  if (p === "RB" || p === "FB") return "RB";
  if (p === "WR") return "WR";
  if (p === "TE") return "TE";
  if (p === "OT" || p === "T") return "OT";
  if (p === "G" || p === "C" || p === "OG" || p === "IOL") return "IOL";
  if (p === "DE" || p === "OLB" || p === "EDGE") return "EDGE";
  if (p === "DT" || p === "NT" || p === "DL") return "DL";
  if (p === "LB" || p === "ILB" || p === "MLB") return "LB";
  if (p === "CB") return "CB";
  if (p === "S" || p === "FS" || p === "SS") return "S";
  if (p === "PK" || p === "K") return "K";
  if (p === "P") return "P";
  return p;
}
