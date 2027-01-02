import { cpSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

function copyStaticData(): Plugin {
  const files = ["board.json", "order.json", "model.json", "meta.json", "needs.json", "rankings.json"];
  const copy = () => {
    const dest = resolve("public/data");
    mkdirSync(dest, { recursive: true });
    for (const file of files) cpSync(resolve("data", file), resolve(dest, file));
  };
  return {
    name: "copy-static-data",
    buildStart: copy,
    configureServer() {
      copy();
    },
  };
}

function productionCsp(): Plugin {
  const policy = [
    "default-src 'self'",
    "script-src 'self' https://static.cloudflareinsights.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://a.espncdn.com",
    "font-src 'self'",
    "connect-src 'self' https://cloudflareinsights.com",
    "base-uri 'self'",
    "object-src 'none'",
  ].join("; ");
  return {
    name: "production-csp",
    transformIndexHtml(html, ctx) {
      if (ctx.server) return html;
      return html.replace(
        "</head>",
        `    <meta http-equiv="Content-Security-Policy" content="${policy}" />\n  </head>`,
      );
    },
  };
}

export default defineConfig({
  base: "/nfl-draft-sim/",
  plugins: [react(), copyStaticData(), productionCsp()],
});
