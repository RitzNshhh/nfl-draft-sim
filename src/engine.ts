import type { BoardPlayer, DraftPickSlot, ModelPayload } from "./lib/types";

export type ChartName = "jimmyJohnson" | "richHill";

export type MadePick = {
  slot: DraftPickSlot;
  player: BoardPlayer;
  score: number;
  letter: string;
  note: string;
  auto: boolean;
};

export type MadeTrade = {
  from: string;
  to: string;
  sent: DraftPickSlot[];
  received: DraftPickSlot[];
  chart: ChartName;
  sentValue: number;
  receivedValue: number;
  surplus: number;
  letter: string;
  accepted: boolean;
  cpu: boolean;
};

const PREMIUM: Record<string, number> = {
  QB: 1.18,
  EDGE: 1.12,
  OT: 1.1,
  CB: 1.06,
  WR: 1.04,
  DL: 1.02,
  S: 1,
  LB: 0.98,
  IOL: 0.96,
  TE: 0.94,
  RB: 0.9,
  K: 0.7,
  P: 0.7,
};

export function letter(score: number): string {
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

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n));
}

export function chartValue(charts: ModelPayload["charts"], name: ChartName, pick: DraftPickSlot): number {
  const table = charts[name];
  if (pick.year > 2027) {
    const mid = (pick.round - 1) * 32 + 16;
    return Math.round((table[String(mid)] || 8) * 0.82);
  }
  const direct = table[String(pick.overall)];
  if (direct != null) return Math.max(1, direct);
  const keys = Object.keys(table).map(Number).sort((a, b) => a - b);
  const near = keys.reduce((best, k) => (Math.abs(k - pick.overall) < Math.abs(best - pick.overall) ? k : best), keys[0]);
  return Math.max(1, table[String(near)] || 1);
}

export function packageValue(charts: ModelPayload["charts"], name: ChartName, picks: DraftPickSlot[]) {
  return picks.reduce((sum, pick) => sum + chartValue(charts, name, pick), 0);
}

function hitRate(model: ModelPayload, overall: number, pos: string) {
  const specific = model.hitRates.byPosSlot.find((row) => row.pos === pos && overall >= row.lo && overall <= row.hi);
  const slot = model.hitRates.bySlot.find((row) => overall >= row.lo && overall <= row.hi);
  return specific?.starter ?? slot?.starter ?? 0.35;
}

export function gradePick(player: BoardPlayer, slot: DraftPickSlot, need: number, model: ModelPayload) {
  const rank = player.aggregatedRank ?? player.averageRank ?? slot.overall + 32;
  const gap = slot.overall - rank;
  const valueScore = clamp(70 + gap * 1.35, 18, 99);
  const premiumScore = clamp(48 + ((PREMIUM[player.posGroup] || 1) - 1) * 140, 30, 92);
  const fitScore = clamp(42 + need * 58, 30, 98);
  const historyScore = hitRate(model, slot.overall, player.posGroup) * 100;
  let score = valueScore * 0.42 + premiumScore * 0.16 + fitScore * 0.22 + historyScore * 0.2;
  if (player.pedigreeScore != null) score += Math.min(3.5, player.pedigreeScore / 25);
  score = Math.round(clamp(score, 1, 99));
  const direction = gap >= 8 ? "Value pick" : gap <= -12 ? "Reach" : "In range";
  const note = `${direction}. Board spot ${Math.round(rank)}. Fit ${Math.round(need * 100)}.`;
  return { score, letter: letter(score), note };
}

export function gradeTrade(sentValue: number, receivedValue: number) {
  const surplus = receivedValue - sentValue;
  const base = sentValue <= 0 ? 50 : 50 + (surplus / sentValue) * 80;
  const score = Math.round(clamp(base, 1, 99));
  return { surplus, score, letter: letter(score) };
}

export function teamGrade(picks: MadePick[], trades: MadeTrade[], team: string) {
  const mine = picks.filter((p) => p.slot.team === team);
  if (!mine.length) return { score: 0, letter: "F" };
  const pickAvg = mine.reduce((sum, p) => sum + p.score, 0) / mine.length;
  const related = trades.filter((t) => t.accepted && (t.from === team || t.to === team));
  const tradeAdj = related.reduce((sum, t) => {
    const mineSide = t.to === team ? t.surplus : -t.surplus;
    return sum + clamp(mineSide / 400, -6, 6);
  }, 0);
  const score = Math.round(clamp(pickAvg + tradeAdj, 1, 99));
  return { score, letter: letter(score) };
}

export function cpuSelect(
  available: BoardPlayer[],
  _team: string,
  needs: Record<string, number>,
  needWeight: number,
  swing: number,
): BoardPlayer {
  const pool = available.slice(0, 28);
  let best = pool[0];
  let bestScore = Infinity;
  for (const player of pool) {
    const rank = player.aggregatedRank ?? player.averageRank ?? 250;
    const need = needs[player.posGroup] || 0;
    const noise = (Math.random() - 0.5) * swing * 24;
    const score = rank - need * needWeight * 14 - ((PREMIUM[player.posGroup] || 1) - 1) * 18 + noise;
    if (score < bestScore) {
      best = player;
      bestScore = score;
    }
  }
  return best;
}

export function tradeChance(overall: number) {
  if (overall > 120) return 0.03;
  if (overall > 64) return 0.05;
  return 0.07;
}

export function cpuWouldAccept(sentValue: number, receivedValue: number, wantsPlayer: boolean) {
  const floor = wantsPlayer ? 0.88 : 0.97;
  return receivedValue >= sentValue * floor;
}
