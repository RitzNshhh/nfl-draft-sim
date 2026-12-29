# NFL Draft Sim share Worker

This Worker serves share pages and per-draft preview images. It has no bindings and no secrets.

## Build

From the repository root:

```bash
npm install
npm run build:worker
```

The build writes:

- `worker/dist/index.js` as the ES module entry
- `worker/dist/resvg.wasm` as the renderer module

`worker/wrangler.toml` uses:

- name: `nfl-draft-sim-share`
- main: `dist/index.js`
- compatibility_date: `2026-12-01`
- workers_dev: `true`
- bindings: none

## Local check

```bash
npm run build:worker
npx wrangler dev --config worker/wrangler.toml --local --port 8787
```

Then open `http://127.0.0.1:8787/d/<code>` and `http://127.0.0.1:8787/og/<code>.png`.

## Deploy with the Cloudflare API

Upload the built files with a multipart request. Replace the account id and API token in your own shell. Do not commit either value.

Module parts:

- `index.js` with type `application/javascript+module`
- `resvg.wasm` with type `application/wasm`

The JavaScript imports the wasm file as `./resvg.wasm`, so the uploaded part name must stay `resvg.wasm`.

```bash
ACCOUNT_ID="your-account-id"
API_TOKEN="your-api-token"

curl -X PUT "https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/workers/scripts/nfl-draft-sim-share" \
  -H "Authorization: Bearer ${API_TOKEN}" \
  -F 'metadata={"main_module":"index.js","compatibility_date":"2026-12-01","bindings":[]};type=application/json' \
  -F 'index.js=@worker/dist/index.js;type=application/javascript+module' \
  -F 'resvg.wasm=@worker/dist/resvg.wasm;type=application/wasm'
```

After the upload, enable the `workers.dev` route for `nfl-draft-sim-share` if it is not already on. The site expects:

`https://nfl-draft-sim-share.ritznshhh.workers.dev`

If the account subdomain is different, change `SHARE_BASE` in `src/config.ts` and rebuild the site.

## Routes

- `GET /d/<code>` returns a small HTML page with Open Graph tags, then sends people to `https://ritznshhh.github.io/nfl-draft-sim/?d=<code>`.
- `GET /og/<code>.png` returns a 1200x630 PNG for that draft.
- A bad code never throws. The image route redirects to `https://ritznshhh.github.io/nfl-draft-sim/og-v2.jpg`.
