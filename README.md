# NFL Draft Sim

A static 2027 NFL draft simulator for all 32 teams. The page runs entirely in the browser. There is no server, no account, and no paid API. Tennessee starts selected.

## What it does

- Shows the current 2027 draft order, including traded picks and projected compensatory picks when a public order lists them.
- Builds an aggregated board from public rankings. A player gets an aggregated rank only when at least two boards list that player. The page also shows the spread between the highest and lowest rank.
- Lets you control one or more clubs, with Tennessee selected by default.
- Runs CPU picks from aggregated rank, roster gaps, position premium, and an adjustable swing.
- Supports trades of current and 2028 picks on the Jimmy Johnson or Rich Hill chart.
- Grades every pick, every trade, and each club's class.
- Ends on a class report with every pick grade, completed trade grades, and the overall team draft grade. Download image saves a recap card at 1080 by 1350, or 1080 by 1920 when the class is longer. The card and the X post credit Built by @RitzNshhh. Share to X uses the phone share sheet with that image when the browser allows it, and otherwise opens an X post with the team, grade, top picks, and the public URL in `src/config.ts`.
- After two completed drafts on a device, starting another draft shows a follow prompt for @RitzNshhh. Follow or Already following unlocks drafting on that device. The page does not check follows.

Prospect cards show position, college, age, height, weight, the listed measurables, the athleticism test score, production grade, athleticism grade, a short note, and the aggregated rank. Other snapshot columns stay in the data files and are not shown.

Birth dates, 2027 combine and Pro Day measurables, and many production grades stay pending until the February combine. The card shows Age pending, Grade pending, or Testing pending instead of a blank.

## Local use

```bash
npm ci
npm run refresh
npm run dev
```

`npm run build` writes a static site to `dist/`. The Vite base path is `/nfl-draft-sim/`, so preview and GitHub Pages both serve the app under that path.

## Data files

Weekly snapshots from the club database belong in `data/snapshots/<date>/` and should also be copied into `data/current/` before `npm run refresh`.

| File | Purpose |
| --- | --- |
| `draft_picks_history.csv` | Draft picks from 1966 onward, with outcomes and chart values |
| `combine_pro_day.csv` | Combine and Pro Day testing, Speed Score, and RAS-style percentiles |
| `prospect_candidates_2027.csv` | 2027 prospect candidates and college production |
| `team_seasons_recent.csv` | Recent team seasons |
| `franchises.csv` | Franchise ids and names |
| `prospect_measurables.csv` | Optional. Age, height, weight, drills, and RAS-style composite |
| `player_family.csv` | Optional. Pro-athlete relatives, keyed by player name and college, plus `master_player_id` when present |
| `prospect_pedigree.csv` | Optional. `pedigree_score` and a short family summary, same keys |
| `prospect_context.csv` | Optional. College teammates drafted, by round, second contracts, and average teammate NFL experience |

Header templates for the optional files are in `data/templates/`.

Published JSON lives in `data/`:

- `board.json` aggregated board
- `order.json` current order and 2028 trade assets
- `model.json` charts and historical starter rates
- `needs.json` ranked team needs from ESPN depth charts and rosters, OverTheCap contracts via nflverse, and 2026 nflverse team efficiency
- `meta.json` refresh notes

## Keeping the order and board current

The workflow `.github/workflows/refresh-data.yml` runs daily and can also be started by hand. It fetches public pages, rewrites the JSON files, and commits them. It uses no API keys and no repository secrets beyond the default Actions token.

Sources tried on each refresh:

- NFL Mock Draft Database consensus board, when the public page is reachable. If that page blocks the fetch, the workflow keeps the last public snapshot and says so in the board notes.
- Tankathon big board and full draft order
- CBS Sports prospect rankings
- Pro Football Network big board
- ESPN standings and active rosters

A source that fails is skipped. The refresh stops only if the merged board or the draft order cannot be built.

## GitHub Pages

1. Create the public repository `nfl-draft-sim` and push this project to `main`.
2. In the repository settings, set Pages to GitHub Actions.
3. The `Deploy GitHub Pages` workflow publishes `dist/` after each push to `main`.
4. The daily refresh commit on `main` triggers that deploy, so the live page picks up the new JSON.

The Vite base path is `/nfl-draft-sim/`. The live URL is `https://ritznshhh.github.io/nfl-draft-sim/`. That address is set in `src/config.ts` and in the page metadata. The recap card and the X post use it.

The daily refresh also rebuilds `data/needs.json`. CPU picks weigh aggregated board rank, position premium, and those needs, with a small swing. A team with a young starting quarterback under contract through 2027 rarely takes a quarterback in the first two rounds, and no club takes three players from the same position group in the first three rounds.

Team marks load from ESPN's public logo CDN at `https://a.espncdn.com`. The production content security policy allows that host for images. The recap export requests those images with cross-origin anonymous access, and falls back to team-color abbreviation badges if a logo cannot be drawn.
