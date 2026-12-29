export const PUBLIC_SITE_URL = "https://ritznshhh.github.io/nfl-draft-sim/";

export function publicSiteUrl() {
  const configured = PUBLIC_SITE_URL.trim();
  if (configured) return configured;
  if (typeof window === "undefined") return "";
  return window.location.href.split("#")[0];
}
