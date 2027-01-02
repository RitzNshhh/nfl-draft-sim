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

The board lists players who are eligible for the 2027 draft. A player must be at least three years removed from high school, so players from the high school classes of 2025 and 2026 (true sophomores and freshmen) are left off. Seniors and players out of eligibility stay, and so do underclassmen who have declared. Players who have announced a return to school are removed. An eligible underclassman who has not announced either way stays only while at least one public big board ranks him, and keeps a muted Undeclared tag. `data/current/eligibility_players.json` holds each player's class and status (senior, declared, undeclared, returning, ineligible). `scripts/refresh-eligibility.mjs` updates those statuses from the NFL.com underclassmen tracker and the public PFN declarations tracker, so new declarations and return announcements are picked up daily. `scripts/build-profiles.mjs` applies the filter on every refresh. After the January 28 championship-game deadline, undeclared underclassmen who have not declared drop off the board. `data/eligibility.json` holds the NFL.com declaration list and the January deadlines. Tankathon ranks come only from its ranked big board; players listed only in its by-school lists (marked NR) stay as unranked candidates, and players no board ranks are placed after the ranked players and compared as late-round prospects rather than undrafted ones. The database itself is never committed.

Prospect cards show position, college, age, height, weight, the listed measurables, the athleticism test score, production grade, athleticism grade, a short note, and the aggregated rank. The glance line names an archetype, a floor comparison, and a ceiling comparison. Those comparisons are historical draftees with a similar position, size, consensus range, and college production. The floor is the weaker NFL outcome in that group. The ceiling is the stronger outcome. Open Profile for a short bio, accolades, and school history. Combine testing is used in the comparison once it is in the snapshot. Recruiting pedigree is used when `prospect_pedigree.csv` is loaded.

Completed drafts stay in this browser under My drafts. A saved draft can reopen its recap and share link. Nothing is uploaded, and there is no account.

Trade offers still use the Jimmy Johnson or Rich Hill chart. Trading up for a quarterback costs more, then edge, offensive tackle, receiver, and cornerback.

Known facts show first on the prospect card. Age, production, and athletic composite come from the weekly snapshot when those fields are present. Combine testing stays in one muted line until the February workouts. The glance line names a play-style archetype, a floor comparison, and a ceiling comparison. Those comparisons match style first, then build, then production and draft range.

Additional eligible seniors and declared underclassmen are saved in `data/current/additional_prospects.json`. Every profile build restores them without duplicating players already on the board, then applies the same eligibility filter. They are ordered with the other unranked players by college production and receive late-round comparisons from the site's own comparison model. `data/current/allstar_games.json` records public 2027 all-star invitations and acceptances, and each board player carries the same information in `allstar_games` as `{game, status, source_url}`. This field is data only and is not shown in the interface.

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
| `combine_pro_day.csv` | Combine and Pro Day testing, Speed Score, and athletic score percentiles |
| `prospect_candidates_2027.csv` | 2027 prospect candidates and college production |
| `team_seasons_recent.csv` | Recent team seasons |
| `franchises.csv` | Franchise ids and names |
| `prospect_measurables.csv` | Optional. Age, height, weight, drills, and athletic score composite |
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
- `eligibility.json` declared underclassmen, returners, and the January deadlines
- `current/eligibility_players.json` class and draft status for each board player, used by the eligibility filter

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

## Ranking sources

Advanced settings on the setup screen has a Rankings dropdown.

- Consensus (default) is the current board. Players that no consensus board ranks show a gray continuation number marked with a small asterisk. A player who sits between consensus-ranked players takes the number of the consensus-ranked player just above him, and players after the last consensus-ranked player continue the numbering in board order, so the Consensus list always reads in numeric order.
- Modified Consensus blends the public baseline with our model. The model share is `modifiedModelWeight` in `data/rankings.json`, currently 0.17 (83% public baseline, 17% our model). Raise this value after combine and pro day testing data arrives, because our model gets more reliable once real testing numbers are in. No confidence weighting is used.
- Ritz Algorithm uses only our model score. It uses no outside rankings.

The choice is kept in the page address as `?rk=modified` or `?rk=ritz` and in this browser. Consensus leaves the address unchanged. Saved draft share codes store the finished picks, not the ranking source.

Small arrows beside a rank compare the Ritz Algorithm rank with the consensus rank, only where a consensus rank exists.

`data/rankings.json` stores each player's model score, his public baseline position, and the comparisons for Modified Consensus and the Ritz Algorithm where they differ from the published consensus comparisons. For those two sources, the comparison's draft-range input is that source's rank. Because our model already uses college production, the production part of the comparison match is weighted down in proportion to how much our model drives the source rank, so production is not counted twice.

The daily refresh runs `scripts/build-rankings.mjs` after `scripts/build-profiles.mjs`. When players leave the board, it drops them and the remaining players keep their relative order in every source. When a player joins the board, it gives him a baseline position but no model score, so he follows every scored player in the Ritz Algorithm order and uses his consensus comparisons in every source until the offline model scores him. The daily refresh does not rescore players or rebuild comparisons.

## Updating testing data

When combine or pro day results arrive, save them as a CSV with a header. Include a `player` column and, ideally, `school`. The drill columns are `ht_in`, `wt_lbs`, `forty`, `ten_split`, `bench`, `vertical`, `broad_jump`, `shuttle`, and `cone`. Then run:

```bash
npm run apply-testing -- path/to/testing.csv
```

The command matches rows to board players, saves the real testing in `data/current/testing_2027.json` so later refreshes keep it, rebuilds the board so athletic scores appear, and reruns the Ritz Algorithm, Modified Consensus, and the comparisons for all three sources. The rerun step needs the offline model files and Python with numpy, scipy, and scikit-learn. Set `DRAFT_MODEL_DIR` to the folder that holds them. If that folder is missing, athletic scores still update and the command says the rankings were not rerun. Add `--dry-run` to see which rows match without writing anything. After testing arrives, review `modifiedModelWeight` as noted above.
