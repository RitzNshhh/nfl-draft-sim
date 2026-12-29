import { needLabel } from "./lib/positions";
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
  if (score >= 97) return "A+";
  if (score >= 93) return "A";
  if (score >= 90) return "A-";
  if (score >= 87) return "B+";
  if (score >= 83) return "B";
  if (score >= 80) return "B-";
  if (score >= 77) return "C+";
  if (score >= 73) return "C";
  if (score >= 70) return "C-";
  if (score >= 63) return "D+";
  if (score >= 56) return "D";
  if (score >= 50) return "D-";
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

const TRADE_UP_PREMIUM: Record<string, number> = {
  QB: 1.22,
  EDGE: 1.14,
  OT: 1.11,
  WR: 1.08,
  CB: 1.06,
};

export function tradeUpPremium(posGroup: string) {
  return TRADE_UP_PREMIUM[posGroup] || 1;
}

export function earliestPick(picks: DraftPickSlot[]) {
  const current = picks.filter((pick) => pick.year === 2027);
  if (!current.length) return null;
  return current.reduce((best, pick) => (pick.overall < best.overall ? pick : best));
}

export function tradesUp(received: DraftPickSlot[], sent: DraftPickSlot[]) {
  const got = earliestPick(received);
  const gave = earliestPick(sent);
  return Boolean(got && gave && got.overall < gave.overall);
}

export function pricedPackage(
  charts: ModelPayload["charts"],
  name: ChartName,
  picks: DraftPickSlot[],
  premiumPick: DraftPickSlot | null,
  premium: number,
) {
  return picks.reduce((sum, pick) => {
    const value = chartValue(charts, name, pick);
    const taxed = premiumPick && pick.year === premiumPick.year && pick.overall === premiumPick.overall;
    return sum + (taxed ? Math.round(value * premium) : value);
  }, 0);
}

function hitRate(model: ModelPayload, overall: number, pos: string) {
  const specific = model.hitRates.byPosSlot.find((row) => row.pos === pos && overall >= row.lo && overall <= row.hi);
  const slot = model.hitRates.bySlot.find((row) => overall >= row.lo && overall <= row.hi);
  return specific?.starter ?? slot?.starter ?? 0.35;
}

export function gradePick(player: BoardPlayer, slot: DraftPickSlot, need: number, model: ModelPayload) {
  const ranked = player.aggregatedRank ?? player.averageRank;
  const rank = ranked ?? slot.overall + 28;
  const surplus = slot.overall - rank;
  const slotBase = slot.overall <= 10 ? 90 : slot.overall <= 32 ? 86 : slot.overall <= 64 ? 84 : slot.overall <= 100 ? 82 : slot.overall <= 160 ? 80 : 78;
  let value = slotBase;
  if (surplus >= 0) value += Math.min(8, surplus * 0.28);
  else value += surplus * 1.6;
  if (ranked == null) value -= 5;
  if (rank <= 3 && slot.overall <= 5 && surplus >= -1) value = Math.max(value, 90);
  else if (rank <= 10 && slot.overall <= 16 && surplus >= -3) value = Math.max(value, 86);
  const fit = needLabel(need);
  const fitAdj = fit === "Big need" ? 5 : fit === "Need" ? 3 : 0;
  const premiumAdj = ((PREMIUM[player.posGroup] || 1) - 1) * 12;
  const historyAdj = (hitRate(model, slot.overall, player.posGroup) - 0.5) * 6;
  let score = value + fitAdj + premiumAdj + historyAdj;
  if (player.productionScore != null) score += clamp((player.productionScore - 72) / 22, -1.5, 1.5);
  if (player.pedigreeScore != null) score += Math.min(1.2, player.pedigreeScore / 50);
  if (surplus <= -16) score -= 4;
  if (surplus <= -28) score -= 5;
  score = Math.round(clamp(score, 1, 99));
  const boardBit = ranked == null ? "unranked on the aggregated board" : `board spot ${Math.round(rank)}`;
  const direction = surplus >= 8 ? "Value" : surplus <= -12 ? "Reach" : "In range";
  const note = `${direction}, ${boardBit} at pick ${slot.overall}. ${fit} at ${player.posGroup}.`;
  return { score, letter: letter(score), note };
}

export function gradeTrade(sentValue: number, receivedValue: number) {
  const surplus = receivedValue - sentValue;
  const ratio = sentValue <= 0 ? 1 : receivedValue / sentValue;
  const score = Math.round(clamp(85 + (ratio - 1) * 55, 1, 99));
  return { surplus, score, letter: letter(score) };
}

export function teamGrade(picks: MadePick[], trades: MadeTrade[], team: string) {
  const mine = picks.filter((p) => p.slot.team === team);
  if (!mine.length) return { score: 0, letter: "F" };
  const pickAvg = mine.reduce((sum, p) => sum + p.score, 0) / mine.length;
  const related = trades.filter((t) => t.accepted && (t.from === team || t.to === team));
  const tradeAdj = related.reduce((sum, t) => {
    const mineSide = t.from === team ? t.surplus : -t.surplus;
    return sum + clamp(mineSide / 400, -6, 6);
  }, 0);
  const score = Math.round(clamp(pickAvg + tradeAdj, 1, 99));
  return { score, letter: letter(score) };
}

export type CpuContext = {
  round: number;
  drafted: Record<string, number>;
  qbLocked: boolean;
};

export function cpuSelect(
  available: BoardPlayer[],
  _team: string,
  needs: Record<string, number>,
  needWeight: number,
  swing: number,
  context: CpuContext = { round: 1, drafted: {}, qbLocked: false },
): BoardPlayer {
  const pool = available.slice(0, 36);
  const open = pool.filter((player) => {
    const taken = context.drafted[player.posGroup] || 0;
    if (context.round <= 3 && taken >= 2) return false;
    if (player.posGroup === "QB" && context.qbLocked && context.round <= 2) return false;
    return true;
  });
  const choices = open.length ? open : pool;
  let best = choices[0];
  let bestScore = Infinity;
  for (const player of choices) {
    const rank = player.aggregatedRank ?? player.averageRank ?? 250;
    const need = needs[player.posGroup] || 0;
    const noise = (Math.random() - 0.5) * (swing / 100) * 8;
    const earlyQb = player.posGroup === "QB" && context.round === 1 && (needs.QB || 0) < 0.42 ? 20 : 0;
    const score = rank - need * (needWeight / 100) * 16 - ((PREMIUM[player.posGroup] || 1) - 1) * 22 + earlyQb + noise;
    if (score < bestScore) {
      best = player;
      bestScore = score;
    }
  }
  return best;
}

function pickToken(pick: DraftPickSlot) {
  if (pick.year !== 2027) return `${pick.year} R${pick.round}`;
  return `#${pick.overall}`;
}

export function formatTradeLine(trade: MadeTrade, team: string) {
  const userFrom = trade.from === team;
  const gave = userFrom ? trade.sent : trade.received;
  const got = userFrom ? trade.received : trade.sent;
  const partner = userFrom ? trade.to : trade.from;
  const delta = userFrom ? trade.surplus : -trade.surplus;
  const chart = trade.chart === "richHill" ? "Rich Hill" : "Jimmy Johnson";
  const sign = delta > 0 ? "+" : "";
  return `Traded ${gave.map(pickToken).join(" + ")} to ${partner} for ${got.map(pickToken).join(" + ")} · ${chart} ${sign}${delta} · ${trade.letter}`;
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
