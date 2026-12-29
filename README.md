# Titans Draft Room

A static 2027 NFL draft room. The page runs entirely in the browser. There is no server, no account, and no paid API.

## What it does

- Shows the current 2027 draft order, including traded picks and projected compensatory picks when a public order lists them.
- Builds an aggregated board from public rankings. A player gets an aggregated rank only when at least two boards list that player. The page also shows the spread between the highest and lowest rank.
- Lets you control one or more clubs, with Tennessee selected by default.
- Runs CPU picks from aggregated rank, roster gaps, position premium, and an adjustable swing.
- Supports trades of current and 2028 picks on the Jimmy Johnson or Rich Hill chart.
- Grades every pick, every trade, and each club's class.
- Ends on a class report with every pick grade, trade grades, and the overall team draft grade. Download image saves a 1080 by 1920 recap card. Share to X uses the phone share sheet with that image when the browser allows it, and otherwise opens an X post with the team, grade, top picks, and site URL.

Prospect cards show position, college, age, height, weight, the listed measurables, the athleticism test score, production grade, athleticism grade, a short note, and the aggregated rank. Other snapshot columns stay in the data files and are not shown.

## Local use

```bash
npm ci
npm run refresh
npm run dev
```

`npm run build` writes a static site to `dist/`. Open that folder with any static host. Relative paths are used so the same build works at a domain root or a GitHub Pages project path.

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
- `model.json` charts, historical starter rates, and roster gaps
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

1. Create a public repository and push this project to `main`.
2. In the repository settings, set Pages to GitHub Actions.
3. The `Deploy GitHub Pages` workflow publishes `dist/` after each push to `main`.
4. The daily refresh commit on `main` triggers that deploy, so the live page picks up the new JSON.

The site URL is the Pages address for that repository. Share links use whatever address the page is opened from.
