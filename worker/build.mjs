import { build } from "esbuild";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const worker = resolve(root, "worker");
const dist = resolve(worker, "dist");

function b64(path) {
  return readFileSync(path).toString("base64");
}

writeFileSync(
  resolve(worker, "src/font-data.ts"),
  `export const BARLOW_B64 = ${JSON.stringify(b64(resolve(worker, "fonts/BarlowCondensed-Bold.subset.ttf")))};\nexport const SOURCE_B64 = ${JSON.stringify(b64(resolve(worker, "fonts/SourceSans3-Bold.subset.ttf")))};\n`,
);

mkdirSync(dist, { recursive: true });
copyFileSync(resolve(root, "node_modules/@resvg/resvg-wasm/index_bg.wasm"), resolve(dist, "resvg.wasm"));
copyFileSync(resolve(root, "node_modules/@resvg/resvg-wasm/index_bg.wasm"), resolve(worker, "src/resvg.wasm"));

await build({
  absWorkingDir: root,
  entryPoints: [resolve(worker, "src/index.ts")],
  outfile: resolve(dist, "index.js"),
  bundle: true,
  format: "esm",
  platform: "neutral",
  target: "es2022",
  conditions: ["workerd", "worker", "browser"],
  mainFields: ["module", "main"],
  external: ["*.wasm"],
  plugins: [{
    name: "wasm-path",
    setup(buildApi) {
      buildApi.onResolve({ filter: /\.wasm$/ }, () => ({ path: "./resvg.wasm", external: true }));
    },
  }],
});

console.log("wrote worker/dist/index.js and worker/dist/resvg.wasm");
