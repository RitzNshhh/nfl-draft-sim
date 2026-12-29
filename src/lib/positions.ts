export const POS_COLOR: Record<string, string> = {
  QB: "#c8102e",
  RB: "#d0892b",
  WR: "#4b92db",
  TE: "#8b7cf6",
  OT: "#2f9e8f",
  IOL: "#3d8b6e",
  EDGE: "#e07a3d",
  DL: "#c46a3a",
  LB: "#5b8def",
  CB: "#6aa84f",
  S: "#9b7ed9",
  K: "#9eb0c6",
  P: "#9eb0c6",
};

export function posColor(pos: string) {
  return POS_COLOR[pos] || "#9eb0c6";
}

export function chipInk(background: string) {
  const hex = background.replace("#", "");
  const n = Number.parseInt(hex, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum > 0.58 ? "#071525" : "#f4f7fb";
}

export function needLabel(score: number) {
  if (score >= 0.62) return "Big need";
  if (score >= 0.4) return "Need";
  return "Depth";
}
