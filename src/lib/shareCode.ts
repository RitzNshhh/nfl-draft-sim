import { TEAMS } from "./teams";

export const SHARE_GRADES = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "D-", "F"] as const;
export const SHARE_POSITIONS = ["QB", "RB", "WR", "TE", "OT", "IOL", "EDGE", "DL", "LB", "CB", "S", "DB", "DE", "DT", "OL", "K", "P", "LS", "OT/IOL", "LB/EDGE", "S/CB"] as const;

const TEAM_IDS = TEAMS.map((team) => team.id);
const MAX_CODE = 4000;
const MAX_PICKS = 80;
const MAX_TRADES = 8;

export type SharedPick = {
  overall: number;
  team: string;
  playerId: string;
  name: string;
  position: string;
  grade: string;
};

export type SharedDraft = {
  teams: string[];
  rounds: number;
  letter: string;
  score: number;
  picks: SharedPick[];
  trades: string[];
};

function teamIndex(id: string) {
  return TEAM_IDS.indexOf(id);
}

function gradeIndex(grade: string) {
  const index = SHARE_GRADES.indexOf(grade as (typeof SHARE_GRADES)[number]);
  return index >= 0 ? index : SHARE_GRADES.length - 1;
}

function positionIndex(position: string) {
  return SHARE_POSITIONS.indexOf(position as (typeof SHARE_POSITIONS)[number]);
}

class Writer {
  bytes: number[] = [];
  u8(value: number) {
    this.bytes.push(value & 255);
  }
  u16(value: number) {
    this.u8(value >> 8);
    this.u8(value);
  }
  text(value: string, max: number) {
    const encoded = new TextEncoder().encode(value.slice(0, max));
    this.u8(encoded.length);
    for (const byte of encoded) this.u8(byte);
  }
}

class Reader {
  offset = 0;
  bytes: Uint8Array;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }
  u8() {
    if (this.offset >= this.bytes.length) throw new Error("short");
    return this.bytes[this.offset++];
  }
  u16() {
    return (this.u8() << 8) | this.u8();
  }
  text(max: number) {
    const length = this.u8();
    if (length > max || this.offset + length > this.bytes.length) throw new Error("text");
    const slice = this.bytes.subarray(this.offset, this.offset + length);
    this.offset += length;
    return new TextDecoder().decode(slice);
  }
}

function toBase64Url(bytes: number[]) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(code: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(code) || code.length > MAX_CODE) throw new Error("code");
  const padded = code.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((code.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function writeDraft(draft: SharedDraft, includeIds: boolean) {
  const writer = new Writer();
  writer.u8(1);
  writer.u8(includeIds ? 1 : 0);
  writer.u8(draft.teams.length);
  for (const team of draft.teams) {
    const index = teamIndex(team);
    if (index < 0) throw new Error("team");
    writer.u8(index);
  }
  writer.u8(draft.rounds);
  writer.u8(draft.score);
  writer.u8(gradeIndex(draft.letter));
  writer.u8(draft.picks.length);
  for (const pick of draft.picks) {
    writer.u16(pick.overall);
    const owner = draft.teams.indexOf(pick.team);
    writer.u8(owner >= 0 ? owner : 0);
    const pos = positionIndex(pick.position);
    writer.u8(pos >= 0 ? pos : 255);
    if (pos < 0) writer.text(pick.position, 12);
    writer.u8(gradeIndex(pick.grade));
    writer.text(pick.name, 32);
    if (includeIds) writer.text(pick.playerId, 40);
  }
  writer.u8(draft.trades.length);
  for (const trade of draft.trades) writer.text(trade, 140);
  return toBase64Url(writer.bytes);
}

export function encodeShare(draft: SharedDraft) {
  const clean: SharedDraft = {
    teams: draft.teams.filter((team) => teamIndex(team) >= 0).slice(0, 32),
    rounds: Math.min(7, Math.max(1, Math.round(draft.rounds))),
    letter: SHARE_GRADES.includes(draft.letter as (typeof SHARE_GRADES)[number]) ? draft.letter : "F",
    score: Math.min(99, Math.max(1, Math.round(draft.score))),
    picks: draft.picks.slice(0, MAX_PICKS),
    trades: draft.trades.slice(0, MAX_TRADES),
  };
  if (!clean.teams.length) clean.teams = ["TEN"];
  const withIds = writeDraft(clean, true);
  if (withIds.length <= 1500) return withIds;
  return writeDraft(clean, false);
}

export function decodeShare(code: string): SharedDraft | null {
  try {
    const reader = new Reader(fromBase64Url(code));
    if (reader.u8() !== 1) return null;
    const flags = reader.u8();
    const includeIds = (flags & 1) === 1;
    const teamCount = reader.u8();
    if (teamCount < 1 || teamCount > 32) return null;
    const teams: string[] = [];
    for (let i = 0; i < teamCount; i++) {
      const team = TEAM_IDS[reader.u8()];
      if (!team) return null;
      teams.push(team);
    }
    const rounds = reader.u8();
    const score = reader.u8();
    const letter = SHARE_GRADES[reader.u8()];
    if (rounds < 1 || rounds > 7 || score < 1 || score > 99 || !letter) return null;
    const pickCount = reader.u8();
    if (pickCount > MAX_PICKS) return null;
    const picks: SharedPick[] = [];
    for (let i = 0; i < pickCount; i++) {
      const overall = reader.u16();
      const owner = reader.u8();
      const pos = reader.u8();
      const position = pos === 255 ? reader.text(12) : SHARE_POSITIONS[pos];
      const grade = SHARE_GRADES[reader.u8()];
      const name = reader.text(32);
      const playerId = includeIds ? reader.text(40) : "";
      if (!position || !grade || !name || overall < 1 || overall > 300 || owner >= teams.length) return null;
      picks.push({ overall, team: teams[owner], playerId, name, position, grade });
    }
    const tradeCount = reader.u8();
    if (tradeCount > MAX_TRADES) return null;
    const trades: string[] = [];
    for (let i = 0; i < tradeCount; i++) trades.push(reader.text(140));
    return { teams, rounds, letter, score, picks, trades };
  } catch {
    return null;
  }
}

export function shareTitle(draft: SharedDraft) {
  const team = TEAMS.find((row) => row.id === draft.teams[0]);
  const name = team?.name || draft.teams[0];
  return `${name} 2027 Mock Draft: ${draft.letter} (${draft.score})`;
}

export function shareDescription(draft: SharedDraft) {
  const picks = draft.picks.slice(0, 3).map((pick) => `#${pick.overall} ${pick.name}, ${pick.position}, ${pick.grade}`);
  return picks.length ? picks.join(". ") : "A shared 2027 mock draft from NFL Draft Sim.";
}
