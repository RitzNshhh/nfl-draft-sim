// Ranking sources for the board: Consensus (default), Modified Consensus, and Ritz Algorithm.
// Scores and per-source comparisons live in data/rankings.json. Nothing here uses outside rankings
// beyond the consensus rank the site already shows.

export type RankingSource = "consensus" | "modified" | "ritz";

export const RANKING_SOURCES: { id: RankingSource; label: string; hint: string }[] = [
  { id: "consensus", label: "Consensus", hint: "The public consensus board. Players no consensus board ranks follow in our model's order." },
  { id: "modified", label: "Modified Consensus", hint: "Starts from the consensus board and lets our model move players a little where it disagrees." },
  { id: "ritz", label: "Ritz Algorithm", hint: "Our own model only, built from college production, size, age, and competition level. No outside rankings." },
];

export const DEFAULT_MODIFIED_MODEL_WEIGHT = 0.17;

export type RankingComp = { ceiling: string; floor: string; ceilingTip: string; floorTip: string };

export type RankingsPayload = {
  modifiedModelWeight?: number;
  players: Record<string, { score: number | null; baselineRank: number }>;
  comps?: { modified?: Record<string, RankingComp>; ritz?: Record<string, RankingComp> };
};

type Rankable = {
  id: string;
  name: string;
  aggregatedRank?: number | null;
  averageRank?: number | null;
  sourceCount?: number;
  sortRank?: number | null;
  unranked?: boolean;
};

export type SourceRanks = {
  /** Ritz Algorithm rank among the players on the board, 1 = best. */
  ritz: Map<string, number>;
  /** Modified Consensus rank among the players on the board. */
  modified: Map<string, number>;
  /** Consensus view: the displayed consensus rank, or a continuation number from our model. */
  consensus: Map<string, number>;
  /** Players whose consensus-view number is a continuation from our model. */
  continuation: Set<string>;
  /** Players with no stored model score (new to the board since the model last ran). */
  unscored: Set<string>;
};

const byName = (a: Rankable, b: Rankable) => a.name.localeCompare(b.name);

export function computeSourceRanks(players: Rankable[], data: RankingsPayload | null): SourceRanks {
  const weight = data?.modifiedModelWeight ?? DEFAULT_MODIFIED_MODEL_WEIGHT;
  const stored = data?.players || {};
  const unscored = new Set(players.filter((p) => stored[p.id]?.score == null).map((p) => p.id));
  // Model order. Players without a stored score follow every scored player, in the current board order.
  const boardIndex = new Map(players.map((p, i) => [p.id, i]));
  const modelOrder = [...players].sort((a, b) => {
    const sa = stored[a.id]?.score, sb = stored[b.id]?.score;
    if (sa != null && sb != null) return sb - sa || byName(a, b);
    if (sa != null) return -1;
    if (sb != null) return 1;
    return (boardIndex.get(a.id) || 0) - (boardIndex.get(b.id) || 0);
  });
  const ritz = new Map(modelOrder.map((p, i) => [p.id, i + 1]));

  // Public baseline: players on at least one public board by average public rank, then unlisted players
  // in board order. Stored baseline positions keep that order when players leave the board.
  const baselineKey = (p: Rankable) => {
    const s = stored[p.id]?.baselineRank;
    if (s != null) return s;
    return 1000 + (boardIndex.get(p.id) || 0);
  };
  const baselineOrder = [...players].sort((a, b) => baselineKey(a) - baselineKey(b) || byName(a, b));
  const baseline = new Map(baselineOrder.map((p, i) => [p.id, i + 1]));

  const blend = (p: Rankable) => (1 - weight) * (baseline.get(p.id) || 0) + weight * (ritz.get(p.id) || 0);
  const modifiedOrder = [...players].sort((a, b) => blend(a) - blend(b) || (baseline.get(a.id) || 0) - (baseline.get(b.id) || 0) || byName(a, b));
  const modified = new Map(modifiedOrder.map((p, i) => [p.id, i + 1]));

  // Consensus view. Players with a consensus rank keep it. A player with no consensus rank who sits
  // between consensus-ranked players on the board takes the consensus rank of the nearest
  // consensus-ranked player above him, so the gray continuation number reads in order with its neighbors.
  // Players after the last consensus-ranked player continue the numbering in board order.
  const consensus = new Map<string, number>();
  const continuation = new Set<string>();
  let lastConsensusIndex = -1;
  players.forEach((p, i) => {
    if (p.aggregatedRank != null) lastConsensusIndex = i;
  });
  let above = 0;
  let tail = 0;
  for (const p of players) if (p.aggregatedRank != null) tail = Math.max(tail, p.aggregatedRank);
  players.forEach((p, i) => {
    if (p.aggregatedRank != null) {
      consensus.set(p.id, p.aggregatedRank);
      above = p.aggregatedRank;
      return;
    }
    continuation.add(p.id);
    if (i > lastConsensusIndex) {
      tail += 1;
      consensus.set(p.id, tail);
    } else {
      consensus.set(p.id, above);
    }
  });
  return { ritz, modified, consensus, continuation, unscored };
}

export function sourceOrder<T extends Rankable>(players: T[], ranks: SourceRanks, source: RankingSource): T[] {
  if (source === "consensus") {
    // Read in numeric order. Ties keep the current board order, so a continuation player stays
    // right after the consensus-ranked player whose number he shares.
    const index = new Map(players.map((p, i) => [p.id, i]));
    return [...players].sort((a, b) => (ranks.consensus.get(a.id) || 0) - (ranks.consensus.get(b.id) || 0) || (index.get(a.id) || 0) - (index.get(b.id) || 0));
  }
  const map = source === "modified" ? ranks.modified : ranks.ritz;
  return [...players].sort((a, b) => (map.get(a.id) || 9999) - (map.get(b.id) || 9999));
}

export function ordinal(n: number) {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return n + "th";
  const mod10 = n % 10;
  return n + (mod10 === 1 ? "st" : mod10 === 2 ? "nd" : mod10 === 3 ? "rd" : "th");
}

/** Positive means the Ritz Algorithm ranks him higher than consensus. Null when he has no consensus rank. */
export function rankGap(player: Rankable, ranks: SourceRanks): number | null {
  if (player.aggregatedRank == null) return null;
  const ours = ranks.ritz.get(player.id);
  if (ours == null) return null;
  return player.aggregatedRank - ours;
}

export function gapTip(player: Rankable, ranks: SourceRanks): string | null {
  const gap = rankGap(player, ranks);
  if (gap == null || gap === 0) return null;
  const ours = ranks.ritz.get(player.id)!;
  const spots = Math.abs(gap);
  return "Ritz Algorithm rank: " + ordinal(ours) + ". Consensus rank: " + ordinal(player.aggregatedRank!) + ". Our model has him " + spots + (spots === 1 ? " spot " : " spots ") + (gap > 0 ? "higher" : "lower") + " than consensus.";
}

export function continuationTip(player: Rankable, ranks: SourceRanks): string {
  const n = ranks.consensus.get(player.id);
  return "No consensus board ranks him. This gray number, " + (n != null ? ordinal(n) : "shown") + ", shows where he sits on the consensus board, beside the consensus-ranked players around him.";
}

export function sourceRankTip(player: Rankable, ranks: SourceRanks, source: RankingSource): string | null {
  if (source === "ritz") {
    const n = ranks.ritz.get(player.id);
    return n == null ? null : "Ranked " + ordinal(n) + " by the Ritz Algorithm, our own model built from college production, size, age, and competition level. It uses no outside rankings.";
  }
  if (source === "modified") {
    const n = ranks.modified.get(player.id);
    if (n == null) return null;
    if (player.aggregatedRank == null) return "Ranked " + ordinal(n) + " on Modified Consensus. No consensus board ranks him, so his spot comes from the public boards that list him, when any do, blended with our model.";
    return "Ranked " + ordinal(n) + " on Modified Consensus, which blends his consensus rank (" + ordinal(player.aggregatedRank) + ") with our model's rank.";
  }
  return null;
}

export type RankedPlayer = Rankable & {
  averageRank?: number | null;
  floorComp?: string | null;
  ceilingComp?: string | null;
  tips?: { rank?: string | null; ceiling?: string | null; floor?: string | null; [key: string]: string | null | undefined };
  displayRank?: number | null;
  rankContinuation?: boolean;
  rankLabel?: string;
  rankGap?: number | null;
  rankGapTip?: string | null;
};

/** Returns copies of the players in the selected source's order, with display rank, comps, and arrows attached. */
export function applyRankingSource<T extends RankedPlayer>(players: T[], data: RankingsPayload | null, source: RankingSource): T[] {
  const ranks = computeSourceRanks(players, data);
  const ordered = sourceOrder(players, ranks, source);
  const label = source === "consensus" ? "Aggregated rank" : source === "modified" ? "Modified Consensus" : "Ritz Algorithm";
  return ordered.map((player) => {
    const next: T = { ...player, tips: { ...(player.tips || {}) } };
    const gap = rankGap(player, ranks);
    next.rankGap = gap;
    next.rankGapTip = gapTip(player, ranks);
    next.rankLabel = label;
    if (source === "consensus") {
      next.displayRank = ranks.consensus.get(player.id) ?? null;
      next.rankContinuation = ranks.continuation.has(player.id);
      if (next.rankContinuation) next.tips!.rank = continuationTip(player, ranks);
      return next;
    }
    const n = (source === "modified" ? ranks.modified : ranks.ritz).get(player.id) ?? null;
    next.displayRank = n;
    next.rankContinuation = false;
    // CPU picks, grades, and trade targets read aggregatedRank, so the selected source drives them.
    next.aggregatedRank = n;
    next.averageRank = n;
    next.tips!.rank = sourceRankTip(player, ranks, source);
    const comp = data?.comps?.[source]?.[player.id];
    if (comp) {
      next.ceilingComp = comp.ceiling;
      next.floorComp = comp.floor;
      next.tips!.ceiling = comp.ceilingTip;
      next.tips!.floor = comp.floorTip;
    }
    return next;
  });
}

export function parseRankingSource(value: string | null | undefined): RankingSource | null {
  return value === "consensus" || value === "modified" || value === "ritz" ? value : null;
}
