export const POS_COLOR: Record<string, string> = {
  QB: "#c8102e",
  RB: "#d0892b",
  WR: "#4b92db",
  TE: "#8b7cf6",
  OT: "#2f9e8f",
  IOL: "#4aa37f",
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

function channel(value: number) {
  const scaled = value / 255;
  return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(background: string) {
  const hex = background.replace("#", "");
  const n = Number.parseInt(hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex, 16);
  const r = channel((n >> 16) & 255);
  const g = channel((n >> 8) & 255);
  const b = channel(n & 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string) {
  const left = relativeLuminance(a);
  const right = relativeLuminance(b);
  const lighter = Math.max(left, right);
  const darker = Math.min(left, right);
  return (lighter + 0.05) / (darker + 0.05);
}

export function chipInk(background: string) {
  const dark = "#071525";
  const light = "#ffffff";
  return contrastRatio(background, dark) >= contrastRatio(background, light) ? dark : light;
}

export function needLabel(score: number) {
  if (score >= 0.62) return "Big need";
  if (score >= 0.4) return "Need";
  return "Depth";
}
