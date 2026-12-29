import { initWasm, Resvg } from "@resvg/resvg-wasm";
import resvgWasm from "./resvg.wasm";
import { decodeShare, shareDescription, shareTitle, type SharedDraft } from "../../src/lib/shareCode";
import { TEAM_BY_ID } from "../../src/lib/teams";
import { logoUrl } from "../../src/lib/logos";
import { BARLOW_B64, SOURCE_B64 } from "./font-data";

const SITE = "https://ritznshhh.github.io/nfl-draft-sim/";
const FALLBACK_IMAGE = "https://ritznshhh.github.io/nfl-draft-sim/og-v2.jpg";
const CACHE_HEADER = "public, max-age=31536000, immutable";

const wasmReady = initWasm(resvgWasm);

function bytesFromBase64(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const BARLOW = bytesFromBase64(BARLOW_B64);
const SOURCE = bytesFromBase64(SOURCE_B64);

function escapeXml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function escapeHtml(value: string) {
  return escapeXml(value).replace(/'/g, "&#39;");
}

function topPicks(draft: SharedDraft) {
  return [...draft.picks]
    .sort((a, b) => {
      const grades = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "D-", "F"];
      const delta = grades.indexOf(a.grade) - grades.indexOf(b.grade);
      return delta !== 0 ? delta : a.overall - b.overall;
    })
    .slice(0, 3);
}

async function logoDataUri(team: string) {
  const url = logoUrl(team);
  if (!url) return "";
  try {
    const response = await fetch(url);
    if (!response.ok) return "";
    const buffer = new Uint8Array(await response.arrayBuffer());
    let binary = "";
    for (const byte of buffer) binary += String.fromCharCode(byte);
    return `data:image/png;base64,${btoa(binary)}`;
  } catch {
    return "";
  }
}

function cardSvg(draft: SharedDraft, logo: string) {
  const team = TEAM_BY_ID[draft.teams[0]];
  const name = escapeXml(team?.name || draft.teams[0]);
  const picks = topPicks(draft);
  const rows = picks.map((pick, index) => {
    const y = 352 + index * 72;
    return `
      <text x="72" y="${y}" fill="#d5e4f5" font-family="Source Sans 3" font-size="28" font-weight="700">${pick.overall}</text>
      <rect x="140" y="${y - 28}" width="78" height="36" rx="8" fill="#8eb6e8"/>
      <text x="152" y="${y - 2}" fill="#071525" font-family="Source Sans 3" font-size="22" font-weight="700">${escapeXml(pick.position)}</text>
      <text x="236" y="${y}" fill="#ffffff" font-family="Source Sans 3" font-size="32" font-weight="700">${escapeXml(pick.name)}</text>
      <text x="1086" y="${y}" fill="#ffffff" font-family="Barlow Condensed" font-size="40" font-weight="700" text-anchor="middle">${escapeXml(pick.grade)}</text>
    `;
  }).join("");
  const mark = logo
    ? `<image href="${logo}" x="72" y="168" width="96" height="96"/>`
    : `<rect x="72" y="168" width="96" height="96" rx="12" fill="${team?.color || "#013369"}"/><text x="120" y="228" fill="#ffffff" font-family="Source Sans 3" font-size="28" font-weight="700" text-anchor="middle">${escapeXml(team?.abbr || draft.teams[0])}</text>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#0e1116"/>
  <rect x="24" y="24" width="1152" height="582" fill="#013369"/>
  <text x="72" y="92" fill="#ffffff" font-family="Barlow Condensed" font-size="34" font-weight="700">NFL DRAFT SIM</text>
  <rect x="72" y="112" width="180" height="8" fill="#8eb6e8"/>
  ${mark}
  <text x="188" y="214" fill="#ffffff" font-family="Barlow Condensed" font-size="48" font-weight="700">${name}</text>
  <text x="188" y="254" fill="#ffffff" font-family="Source Sans 3" font-size="26" font-weight="700">Overall team draft grade ${draft.score}</text>
  <text x="1086" y="230" fill="#ffffff" font-family="Barlow Condensed" font-size="108" font-weight="700" text-anchor="middle">${escapeXml(draft.letter)}</text>
  <text x="72" y="292" fill="#d5e4f5" font-family="Source Sans 3" font-size="22" font-weight="700">TOP PICKS</text>
  ${rows}
  <text x="72" y="574" fill="#d5e4f5" font-family="Source Sans 3" font-size="24" font-weight="700">Built by</text><path transform="translate(158.7 574) scale(0.024 -0.024)" fill="#d5e4f5" d="M428 -172Q353 -172 285.0 -149.0Q217 -126 163.5 -79.0Q110 -32 79.5 39.0Q49 110 49 205Q49 310 84.5 395.5Q120 481 182.5 542.5Q245 604 326.5 636.5Q408 669 500 669Q608 669 687.5 623.5Q767 578 810.5 498.0Q854 418 854 313Q854 244 833.5 192.0Q813 140 780.0 105.5Q747 71 706.5 54.0Q666 37 627 37Q583 37 551.0 57.0Q519 77 511 114H509Q489 83 454.0 64.5Q419 46 388 46Q329 46 292.0 87.5Q255 129 255 198Q255 244 270.5 288.0Q286 332 314.0 367.0Q342 402 379.0 423.0Q416 444 459 444Q484 444 503.0 432.5Q522 421 535 394H537L551 436H642L596 215Q587 171 598.0 150.5Q609 130 641 130Q671 130 697.0 152.0Q723 174 739.5 214.5Q756 255 756 309Q756 361 741.0 409.0Q726 457 694.0 494.0Q662 531 611.0 552.5Q560 574 488 574Q425 574 365.0 548.5Q305 523 257.5 475.0Q210 427 181.5 359.5Q153 292 153 209Q153 137 176.0 83.0Q199 29 239.0 -6.5Q279 -42 331.0 -59.5Q383 -77 440 -77Q478 -77 518.5 -66.5Q559 -56 590 -41L624 -124Q578 -148 530.0 -160.0Q482 -172 428 -172ZM420 141Q436 141 452.0 151.0Q468 161 486 186L510 320Q503 334 491.0 341.0Q479 348 464 348Q435 348 413.5 325.0Q392 302 381.0 269.5Q370 237 370 207Q370 174 383.5 157.5Q397 141 420 141Z"/><text x="180.3" y="574" fill="#d5e4f5" font-family="Source Sans 3" font-size="24" font-weight="700">RitzNshhh</text>
</svg>`;
}

async function renderPng(draft: SharedDraft) {
  await wasmReady;
  const logo = await logoDataUri(draft.teams[0]);
  const svg = cardSvg(draft, logo);
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: 1200 },
    font: {
      fontBuffers: [BARLOW, SOURCE],
      defaultFontFamily: "Source Sans 3",
      sansSerifFamily: "Source Sans 3",
    },
  });
  const rendered = resvg.render();
  const png = rendered.asPng();
  rendered.free();
  resvg.free();
  return png;
}

function redirectFallback() {
  return Response.redirect(FALLBACK_IMAGE, 302);
}

function sharePage(code: string, draft: SharedDraft, origin: string) {
  const title = shareTitle(draft);
  const description = shareDescription(draft);
  const image = `${origin}/og/${code}.png?v=2`;
  const target = `${SITE}?d=${encodeURIComponent(code)}`;
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}"/>
  <meta property="og:title" content="${escapeHtml(title)}"/>
  <meta property="og:description" content="${escapeHtml(description)}"/>
  <meta property="og:image" content="${escapeHtml(image)}"/>
  <meta property="og:type" content="website"/>
  <meta property="og:url" content="${escapeHtml(`${origin}/d/${code}`)}"/>
  <meta name="twitter:card" content="summary_large_image"/>
  <meta name="twitter:title" content="${escapeHtml(title)}"/>
  <meta name="twitter:description" content="${escapeHtml(description)}"/>
  <meta name="twitter:image" content="${escapeHtml(image)}"/>
  <meta http-equiv="refresh" content="0;url=${escapeHtml(target)}"/>
  <script>location.replace(${JSON.stringify(target)});</script>
</head>
<body>
  <p><a href="${escapeHtml(target)}">Open this shared draft</a></p>
</body>
</html>`;
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=300",
    },
  });
}

function invalidPage(origin: string) {
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <title>NFL Draft Sim</title>
  <meta property="og:title" content="NFL Draft Sim"/>
  <meta property="og:description" content="Run your team's 2027 draft. Make picks. Make trades. Get graded."/>
  <meta property="og:image" content="${FALLBACK_IMAGE}"/>
  <meta name="twitter:card" content="summary_large_image"/>
  <meta name="twitter:image" content="${FALLBACK_IMAGE}"/>
  <meta http-equiv="refresh" content="0;url=${SITE}"/>
  <script>location.replace(${JSON.stringify(SITE)});</script>
</head>
<body>
  <p><a href="${SITE}">Open NFL Draft Sim</a></p>
</body>
</html>`;
  return new Response(html, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

async function cached(request: Request, build: () => Promise<Response>) {
  const cache = caches.default;
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await build();
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

export default {
  async fetch(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url);
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method not allowed", { status: 405 });
      }
      const draftMatch = url.pathname.match(/^\/d\/([^/]+)$/);
      if (draftMatch) {
        const code = decodeURIComponent(draftMatch[1]);
        const draft = decodeShare(code);
        if (!draft) return invalidPage(url.origin);
        return sharePage(code, draft, url.origin);
      }
      const imageMatch = url.pathname.match(/^\/og\/([^/]+)\.png$/);
      if (imageMatch) {
        const code = decodeURIComponent(imageMatch[1]);
        const draft = decodeShare(code);
        if (!draft) return redirectFallback();
        return cached(request, async () => {
          const png = await renderPng(draft);
          return new Response(png, {
            headers: {
              "content-type": "image/png",
              "cache-control": CACHE_HEADER,
            },
          });
        });
      }
      if (url.pathname === "/" || url.pathname === "") {
        return new Response("NFL Draft Sim share", { headers: { "content-type": "text/plain; charset=utf-8" } });
      }
      return new Response("Not found", { status: 404 });
    } catch {
      return redirectFallback();
    }
  },
};
