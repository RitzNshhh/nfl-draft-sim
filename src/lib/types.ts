export type BoardPlayer = {
  id: string;
  name: string;
  position: string;
  posGroup: string;
  college: string;
  aggregatedRank: number | null;
  /** Rank shown for the selected ranking source. */
  displayRank?: number | null;
  /** True when the shown rank is a continuation number from our model. */
  rankContinuation?: boolean;
  rankLabel?: string;
  /** Consensus rank minus Ritz Algorithm rank; positive means our model ranks him higher. */
  rankGap?: number | null;
  rankGapTip?: string | null;
  averageRank: number | null;
  spread: number | null;
  sourceCount: number;
  sourceRanks: Record<string, number>;
  sortRank: number;
  age: number | null;
  heightIn: number | null;
  weightLbs: number | null;
  forty: number | null;
  tenSplit: number | null;
  vertical: number | null;
  broadJump: number | null;
  cone: number | null;
  shuttle: number | null;
  bench: number | null;
  athleticScore: number | null;
  productionScore: number | null;
  productionGrade: string | null;
  athleticismScore: number | null;
  athleticismGrade: string | null;
  blurb: string;
  pedigreeScore: number | null;
  classYear?: number | null;
  conference?: string | null;
  eligibility?: string;
  undeclared?: boolean;
  archetype?: string;
  floorComp?: string | null;
  projectionLine?: string | null;
  athleticismLine?: string | null;
  ceilingComp?: string | null;
  durability?: { level: "healthy" | "caution" | "warning"; label?: string; why: string } | null;
  tips?: {
    rank?: string | null;
    production?: string | null;
    athleticism?: string | null;
    archetype?: string | null;
    ceiling?: string | null;
    floor?: string | null;
    durability?: string | null;
  };
  bio?: string;
  accolades?: string[];
  schools?: string[];
  transfers?: string[];
};

export type BoardSource = {
  id: string;
  label: string;
  ok: boolean;
  live: boolean;
  count: number;
  note: string | null;
};

export type BoardPayload = {
  updatedAt: string;
  sources: BoardSource[];
  players: BoardPlayer[];
  eligibilityNote?: string;
  eligibilityUpdatedAt?: string;
};

export type DraftPickSlot = {
  overall: number;
  round: number;
  team: string;
  originalTeam: string;
  compensatory: boolean;
  year: number;
};

export type StandingRow = {
  team: string;
  wins: number;
  losses: number;
  ties: number;
  winPct: number;
  seed: number | null;
  record: string;
};

export type OrderPayload = {
  updatedAt: string;
  source: string;
  standings: StandingRow[];
  picks: DraftPickSlot[];
  futurePicks: DraftPickSlot[];
  compensatoryProjected: boolean;
};

export type NeedRow = {
  pos: string;
  score: number;
  label: string;
};

export type TeamNeed = {
  team: string;
  needs: Record<string, number>;
  labels?: Record<string, string>;
  top: string[];
  ranked?: NeedRow[];
  qbLocked?: boolean;
};

export type NeedsPayload = {
  updatedAt: string;
  source: string;
  teams: TeamNeed[];
};

export type ModelPayload = {
  snapshot: string | null;
  charts: {
    jimmyJohnson: Record<string, number>;
    richHill: Record<string, number>;
  };
  hitRates: {
    starterDefinition: string;
    sample: string;
    bySlot: { lo: number; hi: number; n: number; starter: number | null; proBowl: number | null }[];
    byPosSlot: { pos: string; lo: number; hi: number; n: number; starter: number | null; proBowl: number | null }[];
  };
  needs: TeamNeed[];
  needsSource: string;
};
