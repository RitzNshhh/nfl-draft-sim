import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  chartValue,
  cpuSelect,
  cpuWouldAccept,
  earliestPick,
  formatTradeLine,
  gradePick,
  gradeTrade,
  packageValue,
  pricedPackage,
  teamGrade,
  tradeChance,
  tradeUpPremium,
  tradesUp,
  type ChartName,
  type MadePick,
  type MadeTrade,
} from "./engine";
import { publicSiteUrl, SHARE_BASE } from "./config";
import { decodeShare, encodeShare, type SharedDraft } from "./lib/shareCode";
import { applyRankingSource, parseRankingSource, RANKING_SOURCES, type RankingSource, type RankingsPayload } from "./lib/rankings";
import { TEAMS, TEAM_BY_ID } from "./lib/teams";
import { formatHeight } from "./lib/names";
import { chipInk, needLabel, posColor } from "./lib/positions";
import { loadLogoImage, logoUrl } from "./lib/logos";
import type { BoardPayload, BoardPlayer, DraftPickSlot, ModelPayload, NeedsPayload, OrderPayload, TeamNeed } from "./lib/types";

const DRAFT_COUNT_KEY = "nfl-draft-sim-completed";
const FOLLOW_KEY = "nfl-draft-sim-following";
const DRAFTS_KEY = "nfl-draft-sim-drafts";
const RANKING_KEY = "nfl-draft-sim-rankings";

function readRankingSource(): RankingSource {
  try {
    const fromUrl = parseRankingSource(new URLSearchParams(window.location.search).get("rk"));
    if (fromUrl) return fromUrl;
    return parseRankingSource(localStorage.getItem(RANKING_KEY)) || "consensus";
  } catch {
    return "consensus";
  }
}

function readDrafts(): SavedDraft[] {
  try {
    const rows = JSON.parse(localStorage.getItem(DRAFTS_KEY) || "[]");
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}
const FOLLOW_URL = "https://x.com/intent/follow?screen_name=RitzNshhh";
const PROFILE_URL = "https://x.com/RitzNshhh";
const FAIR_BAND = 40;

function readCount() {
  const n = Number(localStorage.getItem(DRAFT_COUNT_KEY) || "0");
  return Number.isFinite(n) ? n : 0;
}

type Pace = "slow" | "normal" | "quick" | "skip";
type Screen = "room" | "board" | "order" | "report" | "drafts";
type SavedDraft = {
  id: string;
  savedAt: string;
  team: string;
  teamName: string;
  rounds: number;
  letter: string;
  score: number;
  code: string;
};
type RecapFormat = "feed" | "story";

const PACE_MS: Record<Pace, number> = { slow: 1400, normal: 650, quick: 220, skip: 40 };
const PACE_CLOCK: Record<Pace, number> = { slow: 90, normal: 45, quick: 25, skip: 15 };
const FILTERS = ["All", "QB", "RB", "WR", "TE", "OT", "IOL", "EDGE", "DL", "LB", "CB", "S"];

async function loadJson<T>(file: string): Promise<T> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/${file}`);
  if (!res.ok) throw new Error(`Missing ${file}`);
  return res.json() as Promise<T>;
}

function isPhone() {
  return window.matchMedia("(max-width: 800px)").matches;
}

function supportedRoundCount(picks: DraftPickSlot[], playerCount: number) {
  let total = 0;
  let supported = 1;
  for (let round = 1; round <= 7; round++) {
    total += picks.filter((pick) => pick.round === round).length;
    if (total <= playerCount) supported = round;
    else break;
  }
  return supported;
}

function roundWord(round: number) {
  if (round === 1) return "1st";
  if (round === 2) return "2nd";
  if (round === 3) return "3rd";
  return `${round}th`;
}

function pickLabel(pick: DraftPickSlot) {
  const base = `${pick.year} ${roundWord(pick.round)} round`;
  return pick.year === 2027 ? `${base} · #${pick.overall}` : base;
}

function shortPickNote(pick: MadePick) {
  const rank = pick.player.aggregatedRank;
  const board = rank ? `Board #${rank}` : "Unranked";
  if (pick.note.includes("Big need")) return `${board} · Fills big need`;
  if (pick.note.includes("Need at")) return `${board} · Fills a need`;
  return `${board} · Depth`;
}

function tradeBalance(sent: number, received: number) {
  const delta = received - sent;
  if (sent === 0 && received === 0) return { delta, label: "Add picks to compare value", marker: 50 };
  if (Math.abs(delta) <= FAIR_BAND) return { delta, label: "Even", marker: 50 };
  const span = Math.max(240, Math.abs(delta) * 1.4);
  const marker = Math.max(8, Math.min(92, 50 + (delta / span) * 42));
  if (delta > 0) return { delta, label: `You win by ${delta} pts`, marker };
  return { delta, label: `They win by ${Math.abs(delta)} pts`, marker };
}

function TeamLogo({ team, size = 28, well = false }: { team: string; size?: number; well?: boolean }) {
  const info = TEAM_BY_ID[team];
  const [failed, setFailed] = useState(false);
  const color = info?.color || "#013369";
  const mark = !info || failed || !logoUrl(team) ? (
    <span className="team-badge" style={{ width: size, height: size, background: color, color: chipInk(color) }}>
      {info?.abbr || team}
    </span>
  ) : (
    <img
      className="team-logo"
      src={logoUrl(team)}
      alt=""
      width={size}
      height={size}
      crossOrigin="anonymous"
      onError={() => setFailed(true)}
    />
  );
  if (!well) return mark;
  return <span className="logo-well">{mark}</span>;
}

// Saved drafts may still contain the older comparison labels.
function compName(value: string): string {
  return value.replace(/, (?:19|20)\d{2}, .*$/, "");
}

// Hover (desktop) or tap (touch) explanation for one profile element. Plain sentences only.
function Tip({ text, label, children, plain = false, className = "" }: { text?: string | null; label: string; children: ReactNode; plain?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const id = useId();
  const wrap = useRef<HTMLSpanElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const canHover = typeof window !== "undefined" && window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;
  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => {
      if (wrap.current && !wrap.current.contains(event.target as Node)) setOpen(false);
    };
    const esc = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const hide = () => setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [open]);
  useLayoutEffect(() => {
    if (!open || !bubble.current || !wrap.current) {
      setPos(null);
      return;
    }
    // Fixed position so scrolling panels never clip it; keep it inside the screen, above the trigger if there is no room below.
    const anchor = wrap.current.getBoundingClientRect();
    const box = bubble.current.getBoundingClientRect();
    const margin = 10;
    const left = Math.max(margin, Math.min(anchor.left, window.innerWidth - box.width - margin));
    const below = anchor.bottom + 6;
    const top = below + box.height > window.innerHeight - margin ? Math.max(margin, anchor.top - box.height - 6) : below;
    setPos({ top, left });
  }, [open]);
  if (!text) return <>{children}</>;
  return (
    <span
      className={"tip" + (open ? " is-open" : "") + (plain ? " tip-plain" : "") + (className ? " " + className : "")}
      ref={wrap}
      onMouseEnter={canHover ? () => setOpen(true) : undefined}
      onMouseLeave={canHover ? () => setOpen(false) : undefined}
    >
      <button
        type="button"
        className="tip-trigger"
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        aria-label={label + ". More info"}
        onClick={(event) => {
          // Rows and cards are clickable themselves; opening a tip should not also select the player.
          if (plain) event.stopPropagation();
          setOpen((value) => !value);
        }}
      >
        {children}
        {!plain && <span className="tip-icon" aria-hidden="true">i</span>}
      </button>
      {open && (
        <span role="tooltip" id={id} ref={bubble} className="tip-bubble" style={pos ? { top: pos.top, left: pos.left } : { top: 0, left: 0, visibility: "hidden" }}>
          {text}
        </span>
      )}
    </span>
  );
}

const DURABILITY_LABEL = { healthy: "Healthy", caution: "Caution", warning: "Injury concern" } as const;

function RankGap({ player }: { player: BoardPlayer }) {
  const gap = player.rankGap;
  if (gap == null || gap === 0) return null;
  const up = gap > 0;
  return (
    <Tip plain text={player.rankGapTip} label={(up ? "Ritz Algorithm ranks him higher" : "Ritz Algorithm ranks him lower") + " than consensus"} className="rank-gap-tip">
      <span className={"rank-gap " + (up ? "rank-gap-up" : "rank-gap-down")}>
        <span aria-hidden="true">{up ? "▲" : "▼"}</span>{Math.abs(gap)}
      </span>
    </Tip>
  );
}

function RankCell({ player }: { player: BoardPlayer }) {
  const rank = player.displayRank !== undefined ? player.displayRank : player.aggregatedRank;
  return (
    <b className="rank-cell">
      {player.rankContinuation ? (
        <Tip plain text={player.tips?.rank} label="Rank from our model" className="rank-cont-tip">
          <span className="rank-cont">{rank}<sup aria-hidden="true">*</sup></span>
        </Tip>
      ) : (
        <span>{rank ?? ""}</span>
      )}
      <RankGap player={player} />
    </b>
  );
}

function ProspectSheet({ player, onClose }: { player: BoardPlayer; onClose?: () => void }) {
  const tips = player.tips || {};
  const athTested = player.athleticismScore != null;
  const drills = [
    ["40", player.forty],
    ["10-yd", player.tenSplit],
    ["Vertical", player.vertical],
    ["Broad", player.broadJump],
    ["3-cone", player.cone],
    ["Shuttle", player.shuttle],
    ["Bench", player.bench],
  ] as const;
  const knownDrills = drills.filter(([, value]) => value != null);
  return (
    <article className="panel card-sheet">
      <div className="prospect-top">
        <div>
          <div className="kicker">
            <span className="pos-chip" style={{ background: posColor(player.posGroup), color: chipInk(posColor(player.posGroup)) }}>{player.position}</span>
            {player.college}
            {player.undeclared && <span className="undeclared">Undeclared</span>}
          </div>
          <h2 className="prospect-name">{player.name}</h2>
        </div>
        {onClose && <button className="ghost sheet-close" onClick={onClose}>Close</button>}
      </div>
      <div className="stats">
        {(player.displayRank !== undefined ? player.displayRank : player.aggregatedRank) != null && (
          <div className="stat">
            <Tip text={tips.rank} label={player.rankLabel || "Aggregated rank"}><span className="muted">{player.rankLabel || "Aggregated rank"}</span></Tip>
            <b className={"rank-focal" + (player.rankContinuation ? " rank-cont" : "")}>
              {player.displayRank !== undefined ? player.displayRank : player.aggregatedRank}
              {player.rankContinuation && <sup className="rank-cont-mark" aria-hidden="true">*</sup>}
              <RankGap player={player} />
            </b>
          </div>
        )}
        {player.age != null && <div className="stat"><span className="muted">Age</span><b>{player.age}</b></div>}
        {player.heightIn != null && player.weightLbs != null && <div className="stat"><span className="muted">Ht / wt</span><b>{formatHeight(player.heightIn)} · {player.weightLbs} lb</b></div>}
        {player.productionGrade && <div className="stat"><Tip text={tips.production} label="Production grade"><span className="muted">Production grade</span></Tip><b>{player.productionGrade}{player.productionScore != null ? ` ${Math.round(player.productionScore)}` : ""}</b></div>}
        <div className="stat"><Tip text={tips.athleticism} label="Athletic score"><span className="muted">Athletic score</span></Tip>{athTested ? <b>{player.athleticismScore!.toFixed(1)}<span className="stat-unit"> / 10</span></b> : <b className="stat-pending">Not tested yet</b>}</div>
      </div>
      {knownDrills.length > 0 && (
        <div className="drills">
          {knownDrills.map(([label, value]) => (
            <div className="drill" key={label}><span className="muted">{label}</span><b>{value}</b></div>
          ))}
        </div>
      )}
      {(player.archetype || player.floorComp || player.ceilingComp || player.durability) && (
        <dl className="glance">
          {player.archetype && <div><dt>Archetype</dt><dd><Tip text={tips.archetype} label={"Archetype, " + player.archetype}>{player.archetype}</Tip></dd></div>}
          {player.ceilingComp && <div><dt>Ceiling</dt><dd><Tip text={tips.ceiling} label={"Ceiling comparison, " + compName(player.ceilingComp)}>{compName(player.ceilingComp)}</Tip></dd></div>}
          {player.floorComp && <div><dt>Floor</dt><dd><Tip text={tips.floor} label={"Floor comparison, " + compName(player.floorComp)}>{compName(player.floorComp)}</Tip></dd></div>}
          {player.durability && (
            <div>
              <dt>Durability</dt>
              <dd>
                <Tip text={tips.durability} label={"Durability, " + (player.durability.label || DURABILITY_LABEL[player.durability.level])}>
                  <span className={"dur-badge dur-" + player.durability.level}>{player.durability.label || DURABILITY_LABEL[player.durability.level]}</span>
                </Tip>
              </dd>
            </div>
          )}
        </dl>
      )}
      {(player.bio || player.eligibility || player.conference || player.accolades?.length || player.schools?.length || player.college || player.transfers?.length || player.floorComp || player.ceilingComp) && <details className="profile-more">
        <summary>Profile</summary>
        {player.bio && <p>{player.bio}</p>}
        {(player.eligibility || player.conference) && <p className="muted">{[player.eligibility, player.conference].filter(Boolean).join(" · ")}</p>}
        {player.accolades?.includes("Top-tier college production at his position.") && <p>Top-tier college production at his position.</p>}
        {player.accolades?.some((item) => item !== "Top-tier college production at his position.") && <p><b>Accolades and awards.</b> {player.accolades.filter((item) => item !== "Top-tier college production at his position.").join(" ")}</p>}
        {(player.schools?.length || player.college) ? <p><b>Schools.</b> {(player.schools && player.schools.length ? player.schools : [player.college]).filter(Boolean).join(", ")}</p> : null}
        {player.transfers?.length ? <p><b>Transfer history.</b> {player.transfers.join(", ")}</p> : null}
        {(player.floorComp || player.ceilingComp) && <p className="muted">Ceiling and floor are former NFL players matched to his projected range: the best case is about the top 8 percent of outcomes for prospects like him, the downside case about the bottom 20 percent. Tap or hover a name to see why.</p>}
      </details>}
    </article>
  );
}

export function App() {
  const [board, setBoard] = useState<BoardPayload | null>(null);
  const [rankings, setRankings] = useState<RankingsPayload | null>(null);
  const [rankSource, setRankSource] = useState<RankingSource>(() => readRankingSource());
  const [order, setOrder] = useState<OrderPayload | null>(null);
  const [model, setModel] = useState<ModelPayload | null>(null);
  const [needRows, setNeedRows] = useState<TeamNeed[]>([]);
  const [followOpen, setFollowOpen] = useState(false);
  const counted = useRef(false);
  const [error, setError] = useState("");
  const [screen, setScreen] = useState<Screen>("room");
  const [controlled, setControlled] = useState<string[]>(["TEN"]);
  const [pace, setPace] = useState<Pace>("normal");
  const [rounds, setRounds] = useState(7);
  const [poolEnded, setPoolEnded] = useState(false);
  const [swing, setSwing] = useState(35);
  const [needWeight, setNeedWeight] = useState(55);
  const [chart, setChart] = useState<ChartName>("jimmyJohnson");
  const [clock, setClock] = useState(45);
  const [seconds, setSeconds] = useState(45);
  const [started, setStarted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [slots, setSlots] = useState<DraftPickSlot[]>([]);
  const [futures, setFutures] = useState<DraftPickSlot[]>([]);
  const [available, setAvailable] = useState<BoardPlayer[]>([]);
  const [made, setMade] = useState<MadePick[]>([]);
  const [trades, setTrades] = useState<MadeTrade[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [hoverId, setHoverId] = useState("");
  const [filter, setFilter] = useState("All");
  const [tradeOpen, setTradeOpen] = useState(false);
  const [tradeTab, setTradeTab] = useState<"send" | "receive">("send");
  const [partner, setPartner] = useState("MIA");
  const [offerMine, setOfferMine] = useState<string[]>([]);
  const [offerTheirs, setOfferTheirs] = useState<string[]>([]);
  const [tradeNote, setTradeNote] = useState("");
  const [tradeError, setTradeError] = useState("");
  const [busy, setBusy] = useState(false);
  const [shared, setShared] = useState<SharedDraft | null>(null);
  const [shareError, setShareError] = useState(false);
  const [toast, setToast] = useState("");
  const [savedDrafts, setSavedDrafts] = useState<SavedDraft[]>(() => readDrafts());
  const [openDraft, setOpenDraft] = useState<SavedDraft | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const tradeRef = useRef<HTMLElement>(null);
  const pickClock = clock > 0 ? clock : PACE_CLOCK[pace];
  const live = useRef({ slots, available, cursor, paused, started, controlled, swing, needWeight, chart, model, futures, pickClock });
  live.current = { slots, available, cursor, paused, started, controlled, swing, needWeight, chart, model, futures, pickClock };

  useEffect(() => {
    Promise.all([
      loadJson<BoardPayload>("board.json"),
      loadJson<OrderPayload>("order.json"),
      loadJson<ModelPayload>("model.json"),
      loadJson<NeedsPayload>("needs.json").catch(() => null),
      loadJson<RankingsPayload>("rankings.json").catch(() => null),
    ])
      .then(([b, o, m, n, rk]) => {
        setRankings(rk);
        setBoard(b);
        setOrder(o);
        setModel(m);
        setNeedRows(n?.teams?.length ? n.teams : m.needs);
        const initialSource = rk ? readRankingSource() : "consensus";
        const first = applyRankingSource(b.players, rk, initialSource)[0];
        setSelectedId(first?.id || "");
        setRounds(supportedRoundCount(o.picks, b.players.length));
      })
      .catch(() => setError("The draft could not be loaded. Please refresh the page."));
  }, []);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("d");
    if (!code) return;
    const draft = decodeShare(code);
    if (draft) setShared(draft);
    else setShareError(true);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(""), 4200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const viewPlayers = useMemo(() => (board ? applyRankingSource(board.players, rankings, rankings ? rankSource : "consensus") : []), [board, rankings, rankSource]);
  const viewById = useMemo(() => new Map(viewPlayers.map((player) => [player.id, player])), [viewPlayers]);

  function chooseRankingSource(next: RankingSource) {
    setRankSource(next);
    try {
      localStorage.setItem(RANKING_KEY, next);
    } catch {
      // Storage can be unavailable in private windows; the URL still carries the choice.
    }
    const url = new URL(window.location.href);
    if (next === "consensus") url.searchParams.delete("rk");
    else url.searchParams.set("rk", next);
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    const top = applyRankingSource(board?.players || [], rankings, rankings ? next : "consensus")[0];
    if (top) setSelectedId(top.id);
  }

  const needsFor = (team: string) => {
    const base = needRows.find((row) => row.team === team)?.needs || model?.needs.find((row) => row.team === team)?.needs || {};
    const liveNeeds: Record<string, number> = { ...base };
    for (const pick of made) {
      if (pick.slot.team !== team) continue;
      const pos = pick.player.posGroup;
      liveNeeds[pos] = Math.max(0, (liveNeeds[pos] || 0) - 0.28);
    }
    return liveNeeds;
  };
  const onClock = slots[cursor];
  const mine = onClock ? controlled.includes(onClock.team) : false;
  const selected = available.find((p) => p.id === selectedId) || viewById.get(selectedId) || available[0] || viewPlayers[0];
  const shown = available.filter((p) => filter === "All" || p.posGroup === filter);
  const ticker = [...made].filter((pick) => pick.slot.round <= rounds);
  const tickerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = tickerRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [ticker.length]);
  const orderPicks = order?.picks.filter((pick) => pick.round <= rounds) ?? [];
  const roundsLabel = rounds === 1 ? "1 Round" : `${rounds} Rounds`;

  function cpuContext(team: string, round: number) {
    const drafted: Record<string, number> = {};
    for (const pick of made) {
      if (pick.slot.team !== team || pick.slot.round > 3) continue;
      drafted[pick.player.posGroup] = (drafted[pick.player.posGroup] || 0) + 1;
    }
    return {
      round,
      drafted,
      qbLocked: Boolean(needRows.find((row) => row.team === team)?.qbLocked),
    };
  }

  function resetToSetup() {
    setStarted(false);
    setScreen("room");
    setTradeOpen(false);
    setFollowOpen(false);
    setSheetOpen(false);
    setShared(null);
    setShareError(false);
    if (new URLSearchParams(window.location.search).has("d")) {
      const keep = rankSource !== "consensus" ? `?rk=${rankSource}` : "";
      window.history.replaceState({}, "", window.location.pathname + keep);
    }
  }

  function currentShareCode() {
    return encodeShare({
      teams: reportTeams,
      rounds,
      letter: primaryGrade.letter,
      score: primaryGrade.score,
      picks: myPicks.map((pick) => ({
        overall: pick.slot.overall,
        team: pick.slot.team,
        playerId: pick.player.id,
        name: pick.player.name,
        position: pick.player.position,
        grade: pick.letter,
      })),
      trades: myTrades.map((trade) => formatTradeLine(trade, primary)),
    });
  }

  function shareLink() {
    return `${SHARE_BASE}/d/${currentShareCode()}`;
  }

  function shareText() {
    const club = TEAM_BY_ID[primary]?.short || primary;
    return `My ${club} 2027 mock draft: ${primaryGrade.letter} (${primaryGrade.score}) 🏈 Run yours: ${shareLink()}`;
  }

  function unlockDrafting() {
    localStorage.setItem(FOLLOW_KEY, "1");
    setFollowOpen(false);
    startDraft();
  }

  function startDraft() {
    if (!board || !order || !model || controlled.length === 0) return;
    const unlocked = localStorage.getItem(FOLLOW_KEY) === "1";
    if (!unlocked && readCount() >= 2) {
      setFollowOpen(true);
      return;
    }
    counted.current = false;
    setSlots(order.picks.filter((pick) => pick.round <= rounds).map((pick) => ({ ...pick })));
    setFutures(order.futurePicks.map((pick) => ({ ...pick })));
    setAvailable(viewPlayers.map((p) => ({ ...p })));
    setMade([]);
    setTrades([]);
    setCursor(0);
    setPoolEnded(false);
    setStarted(true);
    setPaused(false);
    setScreen("room");
    setSeconds(pickClock);
    setTradeNote("");
    setTradeError("");
    setSheetOpen(false);
  }

  function recordPick(slot: DraftPickSlot, player: BoardPlayer, auto: boolean) {
    if (!model) return;
    const graded = gradePick(player, slot, needsFor(slot.team)[player.posGroup] || 0, model);
    setMade((rows) => [...rows, { slot, player, auto, ...graded }]);
    setAvailable((rows) => rows.filter((row) => row.id !== player.id));
    setCursor((n) => n + 1);
    setSeconds(pickClock);
    setSheetOpen(false);
  }

  function openPlayer(id: string) {
    setSelectedId(id);
    if (isPhone()) setSheetOpen(true);
  }

  function draftPlayer(player: BoardPlayer) {
    if (!mine || !onClock) return;
    recordPick(onClock, player, false);
  }

  useEffect(() => {
    if (!started || paused || !model) return;
    const slot = slots[cursor];
    if (!slot) return;
    if (controlled.includes(slot.team)) return;
    const wait = PACE_MS[pace];
    const id = window.setTimeout(() => {
      const now = live.current;
      const current = now.slots[now.cursor];
      if (!current || !now.model || now.controlled.includes(current.team)) return;
      let nextSlots = now.slots;
      let nextFutures = now.futures;
      if (Math.random() < tradeChance(current.overall)) {
        const later = now.slots.find((pick, index) => index > now.cursor && index < now.cursor + 12 && pick.team !== current.team && !now.controlled.includes(pick.team));
        const sweetener = later ? now.futures.find((pick) => pick.team === later.team && pick.round === 3) : undefined;
        if (later && sweetener) {
          const moverSends = [later, sweetener];
          const moverGets = [current];
          const targetPos = now.available[0]?.posGroup || "";
          const premium = tradeUpPremium(targetPos);
          const moverUp = tradesUp(moverGets, moverSends);
          const sendValue = packageValue(now.model.charts, now.chart, moverSends);
          const getValue = pricedPackage(now.model.charts, now.chart, moverGets, moverUp ? earliestPick(moverGets) : null, moverUp ? premium : 1);
          if (cpuWouldAccept(getValue, sendValue, false) && cpuWouldAccept(sendValue, getValue, true)) {
            const swap = (pick: DraftPickSlot) => {
              if (pick.year === current.year && pick.overall === current.overall) return { ...pick, team: later.team };
              if (pick.year === later.year && pick.overall === later.overall) return { ...pick, team: current.team };
              if (pick.year === sweetener.year && pick.overall === sweetener.overall) return { ...pick, team: current.team };
              return pick;
            };
            nextSlots = now.slots.map(swap);
            nextFutures = now.futures.map(swap);
            const graded = gradeTrade(sendValue, getValue);
            setSlots(nextSlots);
            setFutures(nextFutures);
            setTrades((rows) => [...rows, {
              from: later.team, to: current.team, sent: moverSends, received: moverGets, chart: now.chart,
              sentValue: sendValue, receivedValue: getValue, surplus: graded.surplus, letter: graded.letter, accepted: true, cpu: true,
            }]);
          }
        }
      }
      const owner = nextSlots[now.cursor];
      if (now.controlled.includes(owner.team)) {
        setSeconds(now.pickClock);
        return;
      }
      const drafted: Record<string, number> = {};
      for (const pick of made) {
        if (pick.slot.team !== owner.team || pick.slot.round > 3) continue;
        drafted[pick.player.posGroup] = (drafted[pick.player.posGroup] || 0) + 1;
      }
      if (!now.available.length) {
        setPoolEnded(true);
        setCursor(now.slots.length);
        return;
      }
      const player = cpuSelect(now.available, owner.team, needsFor(owner.team), now.needWeight, now.swing, {
        round: owner.round,
        drafted,
        qbLocked: Boolean(needRows.find((row) => row.team === owner.team)?.qbLocked),
      });
      if (player) recordPick(owner, player, false);
    }, wait);
    return () => window.clearTimeout(id);
  }, [started, paused, cursor, slots, pace, controlled, model, made, needRows]);

  useEffect(() => {
    if (!started || !mine || paused) return;
    if (seconds <= 0) {
      if (!onClock || !model) return;
      if (!available.length) {
        setPoolEnded(true);
        setCursor(slots.length);
        return;
      }
      const player = cpuSelect(available, onClock.team, needsFor(onClock.team), needWeight, 0, cpuContext(onClock.team, onClock.round));
      if (player) recordPick(onClock, player, true);
      return;
    }
    const id = window.setTimeout(() => setSeconds((n) => n - 1), 1000);
    return () => window.clearTimeout(id);
  }, [started, mine, seconds, paused, available, onClock, model, needWeight]);

  useEffect(() => {
    if (started && mine && !paused) setSeconds(pickClock);
  }, [cursor, started]);

  useEffect(() => {
    if (started && cursor >= slots.length && slots.length > 0) {
      setScreen("report");
      if (!counted.current) {
        counted.current = true;
        localStorage.setItem(DRAFT_COUNT_KEY, String(readCount() + 1));
      }
    }
  }, [started, cursor, slots.length]);

  const myAssets = useMemo(() => {
    const rest = slots.slice(cursor).filter((pick) => controlled.includes(pick.team) && pick.round <= rounds);
    const later = futures.filter((pick) => controlled.includes(pick.team));
    return [...rest, ...later];
  }, [slots, cursor, controlled, futures, rounds]);
  const theirAssets = useMemo(() => {
    const rest = slots.slice(cursor).filter((pick) => pick.team === partner && pick.round <= rounds);
    const later = futures.filter((pick) => pick.team === partner);
    return [...rest, ...later];
  }, [slots, cursor, partner, futures, rounds]);

  function pickKey(pick: DraftPickSlot) {
    return `${pick.year}-${pick.overall}`;
  }

  function toggle(list: string[], key: string, setList: (next: string[]) => void) {
    setList(list.includes(key) ? list.filter((item) => item !== key) : [...list, key]);
  }

  const sentPicks = myAssets.filter((pick) => offerMine.includes(pickKey(pick)));
  const receivedPicks = theirAssets.filter((pick) => offerTheirs.includes(pickKey(pick)));
  const targetPlayer = selected || [...available].sort((a, b) => (a.aggregatedRank ?? a.sortRank) - (b.aggregatedRank ?? b.sortRank))[0];
  const targetPos = targetPlayer?.posGroup || "";
  const premium = tradeUpPremium(targetPos);
  const userUp = tradesUp(receivedPicks, sentPicks);
  const partnerUp = tradesUp(sentPicks, receivedPicks);
  const sentValue = model ? pricedPackage(model.charts, chart, sentPicks, partnerUp ? earliestPick(sentPicks) : null, partnerUp ? premium : 1) : 0;
  const receivedValue = model ? pricedPackage(model.charts, chart, receivedPicks, userUp ? earliestPick(receivedPicks) : null, userUp ? premium : 1) : 0;
  const balance = tradeBalance(sentValue, receivedValue);
  const premiumNote = premium > 1 && (userUp || partnerUp)
    ? `The earlier pick is priced for ${targetPos}, a ${Math.round((premium - 1) * 100)}% trade-up premium.`
    : "";

  function proposeTrade() {
    if (!model) return;
    if (!sentPicks.length || !receivedPicks.length) {
      setTradeError("Add at least one pick on each side.");
      setTradeNote("");
      return;
    }
    setTradeError("");
    const accepted = cpuWouldAccept(receivedValue, sentValue, false);
    const graded = gradeTrade(sentValue, receivedValue);
    if (accepted) {
      const move = (pick: DraftPickSlot) => {
        if (offerMine.includes(pickKey(pick)) && controlled.includes(pick.team)) return { ...pick, team: partner };
        if (offerTheirs.includes(pickKey(pick)) && pick.team === partner) return { ...pick, team: controlled[0] };
        return pick;
      };
      setSlots((rows) => rows.map(move));
      setFutures((rows) => rows.map(move));
      setTradeNote(
        graded.surplus >= 0
          ? `${TEAM_BY_ID[partner]?.short || partner} accepts. Your side gains ${graded.surplus} chart points.`
          : `${TEAM_BY_ID[partner]?.short || partner} accepts. Your side gives up ${Math.abs(graded.surplus)} chart points.`,
      );
    } else {
      setTradeNote(`${TEAM_BY_ID[partner]?.short || partner} declines. Their side would be short on the ${chart === "jimmyJohnson" ? "Jimmy Johnson" : "Rich Hill"} chart.`);
    }
    setTrades((rows) => [...rows, {
      from: controlled[0], to: partner, sent: sentPicks, received: receivedPicks, chart,
      sentValue, receivedValue, surplus: graded.surplus, letter: graded.letter, accepted, cpu: false,
    }]);
    setOfferMine([]);
    setOfferTheirs([]);
  }

  function undo() {
    const last = made[made.length - 1];
    if (!last || !controlled.includes(last.slot.team)) return;
    setMade((rows) => rows.slice(0, -1));
    setAvailable((rows) => [last.player, ...rows.filter((p) => p.id !== last.player.id)]);
    setCursor((n) => Math.max(0, n - 1));
    setPaused(true);
    setSeconds(pickClock);
  }

  const reportTeams = controlled.length ? controlled : ["TEN"];
  const primary = reportTeams[0] || "TEN";
  const primaryGrade = teamGrade(made, trades, primary);
  const myPicks = made.filter((pick) => reportTeams.includes(pick.slot.team));
  const myTrades = trades.filter((trade) => trade.accepted && (reportTeams.includes(trade.from) || reportTeams.includes(trade.to)));
  const doneTrades = trades.filter((trade) => trade.accepted);
  const cardUrl = publicSiteUrl();

  useEffect(() => {
    if (!started || cursor < slots.length || slots.length === 0 || !made.length) return;
    const code = currentShareCode();
    const row: SavedDraft = {
      id: code,
      savedAt: new Date().toISOString(),
      team: primary,
      teamName: TEAM_BY_ID[primary]?.name || primary,
      rounds,
      letter: primaryGrade.letter,
      score: primaryGrade.score,
      code,
    };
    setSavedDrafts((rows) => {
      const next = [row, ...rows.filter((item) => item.id !== code)].slice(0, 20);
      localStorage.setItem(DRAFTS_KEY, JSON.stringify(next));
      return next;
    });
  }, [started, cursor, slots.length]);
  const oneClub = reportTeams.length === 1;
  const clubSummary = controlled.length === 0
    ? "No clubs selected."
    : `${controlled.length} club${controlled.length === 1 ? "" : "s"} selected: ${controlled.map((id) => TEAM_BY_ID[id]?.short || id).join(", ")}.`;

  function roundChip(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, label: string, ink: string) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.font = "700 22px 'Source Sans 3', sans-serif";
    ctx.fillText(label, x + 10, y + 24);
  }

  function chipWidth(ctx: CanvasRenderingContext2D, label: string) {
    ctx.font = "700 22px 'Source Sans 3', sans-serif";
    return Math.max(64, Math.ceil(ctx.measureText(label).width) + 20);
  }

  function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let clipped = text;
    while (clipped.length > 1 && ctx.measureText(`${clipped}...`).width > maxWidth) clipped = clipped.slice(0, -1);
    return `${clipped}...`;
  }

  async function renderRecap(format: RecapFormat = "feed", useLogos = true): Promise<Blob | null> {
    await document.fonts?.load("700 36px 'Source Sans 3'");
    await document.fonts?.load("700 64px 'Barlow Condensed'");
    const pickRows = myPicks;
    const tradeRows = myTrades;
    const height = format === "story" ? 1920 : 1350;
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const team = TEAM_BY_ID[primary];
    const logos = new Map<string, HTMLImageElement | null>();
    if (useLogos) {
      const ids = new Set<string>([primary, ...tradeRows.flatMap((trade) => [trade.from, trade.to])]);
      await Promise.all([...ids].map(async (id) => logos.set(id, await loadLogoImage(id))));
    }
    const drawMark = (id: string, x: number, y: number, size: number) => {
      const img = useLogos ? logos.get(id) : null;
      if (img) {
        ctx.drawImage(img, x, y, size, size);
        return;
      }
      const info = TEAM_BY_ID[id];
      const fill = info?.color || "#013369";
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, size, size);
      ctx.fillStyle = chipInk(fill);
      ctx.font = "700 18px 'Source Sans 3', sans-serif";
      ctx.fillText(info?.abbr || id, x + 8, y + size / 2 + 6);
    };
    ctx.fillStyle = "#0e1116";
    ctx.fillRect(0, 0, 1080, height);
    ctx.fillStyle = "#013369";
    ctx.fillRect(28, 28, 1024, height - 56);
    ctx.fillStyle = "#8eb6e8";
    ctx.fillRect(72, 148, 220, 8);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 30px 'Barlow Condensed', sans-serif";
    ctx.fillText(rounds === 1 ? "2027 MOCK DRAFT · 1 ROUND" : `2027 MOCK DRAFT · ${rounds} ROUNDS`, 72, 96);
    drawMark(primary, 72, 172, 96);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 48px 'Barlow Condensed', sans-serif";
    ctx.fillText(fitText(ctx, team?.name || "Class report", 520), 188, 214);
    ctx.font = "700 28px 'Source Sans 3', sans-serif";
    ctx.fillText(`Overall team draft grade ${primaryGrade.score}`, 188, 254);
    ctx.font = "700 120px 'Barlow Condensed', sans-serif";
    ctx.fillText(primaryGrade.letter, 790, 230);
    ctx.font = "700 36px 'Barlow Condensed', sans-serif";
    ctx.fillText(String(primaryGrade.score), 930, 230);
    let y = 300;
    if (reportTeams.length > 1) {
      ctx.fillStyle = "#d5e4f5";
      ctx.font = "600 24px 'Source Sans 3', sans-serif";
      ctx.fillText(fitText(ctx, reportTeams.slice(1).map((id) => `${id} ${teamGrade(made, trades, id).letter} ${teamGrade(made, trades, id).score}`).join("   "), 920), 72, y);
      y += 36;
    }
    ctx.fillStyle = "#d5e4f5";
    ctx.font = "700 24px 'Source Sans 3', sans-serif";
    ctx.fillText("EVERY PICK", 72, y);
    y += 18;
    const footer = 88;
    const tradeBlock = tradeRows.length ? 36 + tradeRows.length * 40 : 0;
    const pickSpace = height - footer - tradeBlock - y - 12;
    const twoCol = pickRows.length > 10;
    const columns = twoCol ? 2 : 1;
    const maxRows = twoCol ? Math.max(1, Math.floor(pickSpace / 52) * 2) : Math.max(1, Math.floor(pickSpace / 56));
    const visible = pickRows.slice(0, maxRows);
    const hidden = pickRows.length - visible.length;
    const rowsPerCol = Math.max(1, Math.ceil(visible.length / columns));
    const rowH = Math.max(format === "story" ? 58 : 52, Math.floor(pickSpace / rowsPerCol));
    const colW = columns === 2 ? 460 : 920;
    const nameSize = columns === 2 ? 32 : 34;
    visible.forEach((pick, index) => {
      const col = Math.floor(index / rowsPerCol);
      const row = index % rowsPerCol;
      const x = 72 + col * 480;
      const rowY = y + row * rowH;
      const mid = rowY + Math.floor(rowH / 2);
      ctx.strokeStyle = "rgba(255,255,255,0.16)";
      ctx.beginPath();
      ctx.moveTo(x, rowY + rowH - 1);
      ctx.lineTo(x + colW - 16, rowY + rowH - 1);
      ctx.stroke();
      ctx.fillStyle = "#d5e4f5";
      ctx.font = "700 24px 'Source Sans 3', sans-serif";
      ctx.fillText(String(pick.slot.overall), x, mid + 8);
      const chipW = chipWidth(ctx, pick.player.position);
      const chipColor = posColor(pick.player.posGroup);
      ctx.fillStyle = chipColor;
      roundChip(ctx, x + 56, mid - 16, chipW, 32, pick.player.position, chipInk(chipColor));
      ctx.fillStyle = "#ffffff";
      ctx.font = `700 ${nameSize}px 'Source Sans 3', sans-serif`;
      ctx.fillText(fitText(ctx, pick.player.name, colW - chipW - 170), x + 68 + chipW, mid + 10);
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 32px 'Barlow Condensed', sans-serif";
      const grade = pick.letter;
      ctx.fillText(grade, x + colW - 16 - ctx.measureText(grade).width, mid + 10);
    });
    y += rowsPerCol * rowH + 16;
    if (hidden > 0) {
      ctx.fillStyle = "#d5e4f5";
      ctx.font = "600 24px 'Source Sans 3', sans-serif";
      ctx.fillText(`+${hidden} more`, 72, y + 8);
      y += 32;
    }
    if (tradeRows.length) {
      ctx.fillStyle = "#d5e4f5";
      ctx.font = "700 24px 'Source Sans 3', sans-serif";
      ctx.fillText("TRADES", 72, y + 8);
      y += 40;
      ctx.font = "600 22px 'Source Sans 3', sans-serif";
      for (const trade of tradeRows) {
        const other = trade.from === primary ? trade.to : trade.from;
        drawMark(other, 72, y - 24, 28);
        ctx.fillStyle = "#ffffff";
        ctx.fillText(fitText(ctx, formatTradeLine(trade, primary), 880), 110, y);
        y += 36;
      }
    }
    ctx.fillStyle = "#d5e4f5";
    ctx.font = "600 28px 'Source Sans 3', sans-serif";
    ctx.fillText(fitText(ctx, cardUrl, 600), 72, height - 64);
    ctx.fillStyle = "#ffffff";
    ctx.fillText("Built by @RitzNshhh", 680, height - 64);
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((next) => resolve(next), "image/png"));
      if (!blob && useLogos) return renderRecap(format, false);
      return blob;
    } catch {
      if (useLogos) return renderRecap(format, false);
      return null;
    }
  }

  async function downloadImage(format: RecapFormat = "feed") {
    setBusy(true);
    try {
      const blob = await renderRecap(format);
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = format === "story" ? "nfl-draft-sim-story.png" : "nfl-draft-sim.png";
      link.click();
      URL.revokeObjectURL(url);
    } finally {
      setBusy(false);
    }
  }

  async function shareToX() {
    const text = shareText();
    const link = shareLink();
    const blob = await renderRecap("feed");
    const file = blob ? new File([blob], "nfl-draft-sim.png", { type: "image/png" }) : null;
    const mobile = window.matchMedia("(max-width: 800px), (pointer: coarse)").matches;
    if (mobile && file && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], text, title: "NFL Draft Sim" });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    const copiedToast = "Recap image copied. Paste it into your post with Ctrl+V (Cmd+V on Mac).";
    let copied = false;
    if (blob && navigator.clipboard && typeof ClipboardItem !== "undefined") {
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (!copied && blob) {
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "nfl-draft-sim.png";
      anchor.click();
      URL.revokeObjectURL(url);
    }
    setToast(copiedToast);
    const intent = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(link)}`;
    window.open(intent, "_blank", "noopener,noreferrer");
  }

  function groupedPicks(picks: DraftPickSlot[]) {
    const years = [...new Set(picks.map((pick) => pick.year))].sort((a, b) => a - b);
    return years.map((year) => ({ year, picks: picks.filter((pick) => pick.year === year) }));
  }

  function renderTradeSide(title: string, team: string, picks: DraftPickSlot[], selectedKeys: string[], setKeys: (next: string[]) => void, side: "send" | "receive") {
    if (!model) return null;
    return (
      <div className={`trade-list ${side === "send" ? "send-side" : "receive-side"}`}>
        <h3 className="trade-side"><TeamLogo team={team} size={24} /> {title}</h3>
        {groupedPicks(picks).map((group) => (
          <div key={group.year}>
            <p className="trade-year">{group.year}</p>
            {group.picks.map((pick) => (
              <label className="check" key={pickKey(pick)}>
                <input type="checkbox" checked={selectedKeys.includes(pickKey(pick))} onChange={() => toggle(selectedKeys, pickKey(pick), setKeys)} />
                <span>{pickLabel(pick)}</span>
                <span className="trade-pts">{chartValue(model.charts, chart, pick)} pts</span>
              </label>
            ))}
          </div>
        ))}
      </div>
    );
  }

  if (error) return <main className="app"><p>{error}</p></main>;
  if (!board || !order || !model) return <main className="app"><p>Loading the draft room.</p></main>;

  const done = started && (cursor >= slots.length || poolEnded);
  const setup = screen === "room" && !started;
  const sheetPlayer = selected;

  return (
    <main className="app">
      <header className={setup ? "top setup" : "top"}>
        <div className="brand">
          <strong>NFL Draft Sim</strong>
          <span className="tagline">2027 class · No account needed</span>
          <a className="built-by" href={PROFILE_URL} target="_blank" rel="noreferrer">Built by @RitzNshhh</a>
        </div>
        <nav className="nav">
          {(["room", "board", "order", "report", "drafts"] as Screen[]).map((item) => (
            <button key={item} aria-current={screen === item ? "page" : undefined} onClick={() => { setOpenDraft(null); setScreen(item); }}>
              {item === "room" ? "Room" : item === "board" ? "Board" : item === "order" ? "Order" : item === "report" ? "Report" : "My drafts"}
            </button>
          ))}
        </nav>
      </header>

      {(shared || shareError) && (
        <section className="stack">
          <div className="panel report-hero">
            <div>
              <p className="kicker">Shared draft</p>
              <h1>{shared ? `${TEAM_BY_ID[shared.teams[0]]?.name || shared.teams[0]}` : "Shared draft"}</h1>
              <p className="muted">{shared ? (shared.rounds === 1 ? "1 Round" : `${shared.rounds} Rounds`) : "This shared draft link is invalid or incomplete."}</p>
            </div>
            {shared && (
              <div>
                <div className="big-grade">{shared.letter}</div>
                <div className="hero-score">{shared.score}</div>
              </div>
            )}
          </div>
          {shared && shared.picks.length > 0 && (
            <div className="panel log">
              <h2>Picks</h2>
              {shared.picks.map((pick) => (
                <div className="pick-row" key={`${pick.team}-${pick.overall}`}>
                  <b>{pick.overall}</b>
                  <span><span className="pos-chip" style={{ background: posColor(pick.position), color: chipInk(posColor(pick.position)) }}>{pick.position}</span> {pick.name}</span>
                  <span className="grade">{pick.grade}</span>
                </div>
              ))}
            </div>
          )}
          {shared && shared.trades.length > 0 && (
            <div className="panel stack">
              <h2>Trades</h2>
              {shared.trades.map((trade) => <p key={trade}>{trade}</p>)}
            </div>
          )}
          <div className="row">
            <button className="primary" onClick={resetToSetup}>Run your own draft</button>
          </div>
        </section>
      )}

      {!shared && !shareError && screen === "drafts" && (
        <section className="stack">
          <div className="panel stack">
            <p className="kicker">My drafts</p>
            <h1>Saved on this device.</h1>
            <p className="muted">Completed drafts stay in this browser. Open a recap or its share link. Nothing is uploaded.</p>
          </div>
          {openDraft && (
            <div className="panel stack">
              <p className="kicker">{openDraft.teamName}</p>
              <h2>{openDraft.letter} ({openDraft.score})</h2>
              <p className="muted">{openDraft.rounds === 1 ? "1 Round" : `${openDraft.rounds} Rounds`} · {new Date(openDraft.savedAt).toLocaleString()}</p>
              <div className="row">
                <button className="primary" onClick={() => { window.location.href = `${window.location.pathname}?d=${openDraft.code}`; }}>Open recap</button>
                <button className="ghost" onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(`${SHARE_BASE}/d/${openDraft.code}`);
                    setToast("Share link copied.");
                  } catch {
                    setToast("The share link could not be copied.");
                  }
                }}>Copy share link</button>
                <button className="ghost" onClick={() => setOpenDraft(null)}>Back to list</button>
              </div>
            </div>
          )}
          {!openDraft && savedDrafts.length === 0 && <p className="muted">Finish a draft to save it here.</p>}
          {!openDraft && savedDrafts.map((draft) => (
            <button className="panel draft-save" key={draft.id} onClick={() => setOpenDraft(draft)}>
              <span><b>{draft.teamName}</b><span className="muted"> · {draft.rounds === 1 ? "1 Round" : `${draft.rounds} Rounds`}</span></span>
              <span className="grade">{draft.letter} {draft.score}</span>
            </button>
          ))}
        </section>
      )}

      {!shared && !shareError && screen === "board" && (
        <section className="stack">
          <div className="grid-2">
            <div className="panel">
              <div className="list-head board-row"><span>Rank</span><span>Player</span><span>Position / school</span></div>
              <div className="list">
                {viewPlayers.map((player) => (
                  <div
                    className="player board-row"
                    role="button"
                    tabIndex={0}
                    key={player.id}
                    aria-selected={player.id === selectedId}
                    onClick={() => openPlayer(player.id)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        openPlayer(player.id);
                      }
                    }}
                  >
                    <RankCell player={player} />
                    <span className="player-copy"><span className="player-name">{player.name}{player.undeclared ? <span className="undeclared">Undeclared</span> : null}</span><span className="muted pos-school-inline">{player.position} · {player.college}</span></span>
                    <span className="muted pos-school">{player.position} · {player.college}</span>
                  </div>
                ))}
              </div>
            </div>
            {sheetPlayer && !isPhoneSafe() && (
              <div className="board-card">
                <ProspectSheet player={sheetPlayer} />
              </div>
            )}
          </div>
        </section>
      )}

      {!shared && !shareError && screen === "order" && (
        <section className="stack">
          {order.compensatoryProjected && <p className="muted">Projected draft order, including traded and compensatory picks.</p>}
          <div className="panel list">
            {orderPicks.map((pick) => (
              <div className="player order-row" key={pick.overall}>
                <b>{pick.overall}</b>
                <TeamLogo team={pick.team} size={24} />
                <span>{TEAM_BY_ID[pick.team]?.short || pick.team}{pick.originalTeam !== pick.team ? ` via ${pick.originalTeam}` : ""}</span>
                <span className="muted">R{pick.round}{pick.compensatory ? " comp" : ""} {order.standings.find((row) => row.team === pick.originalTeam)?.record || ""}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {!shared && !shareError && setup && (
        <section className="stack">
          <div className="panel stack">
            <p className="kicker">Your clubs</p>
            <h1>Pick who you run.</h1>
            <p className="muted">Tennessee starts selected. Add any other clubs you want on the clock.</p>
            <p className="club-summary">{clubSummary}</p>
            <div className="teams">
              {TEAMS.map((team) => {
                const on = controlled.includes(team.id);
                return (
                  <button
                    key={team.id}
                    className="team-chip"
                    style={{ ["--team-accent" as string]: team.color }}
                    aria-pressed={on}
                    onClick={() => setControlled((rows) => on ? rows.filter((id) => id !== team.id) : [...rows, team.id])}
                  >
                    <TeamLogo team={team.id} size={22} well />
                    {team.abbr}
                    {on && <span className="team-check" aria-hidden="true">✓</span>}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="panel stack">
            <div className="setup-controls">
              <label className="field">Pace
                <select value={pace} onChange={(e) => setPace(e.target.value as Pace)}>
                  <option value="slow">Slow</option>
                  <option value="normal">Normal</option>
                  <option value="quick">Quick</option>
                  <option value="skip">Skip to my pick</option>
                </select>
                <span className="hint">Pace sets how quickly CPU clubs make their picks.</span>
              </label>
              <label className="field">Rounds
                <select value={rounds} onChange={(e) => setRounds(Number(e.target.value))}>
                  {[1, 2, 3, 4, 5, 6, 7].map((count) => {
                    const supported = order ? count <= supportedRoundCount(order.picks, board.players.length) : true;
                    return <option key={count} value={count}>{supported ? count : `${count}, board may run out`}</option>;
                  })}
                </select>
                <span className="hint">The current board supports {order ? supportedRoundCount(order.picks, board.players.length) : 7} rounds. A longer draft ends if the board runs out.</span>
              </label>
            </div>
            <details className="advanced">
              <summary>Advanced settings</summary>
              <div className="stack">
                <label className="field">Rankings
                  <select value={rankings ? rankSource : "consensus"} onChange={(e) => chooseRankingSource(e.target.value as RankingSource)} disabled={!rankings}>
                    {RANKING_SOURCES.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                  </select>
                  <span className="hint">{RANKING_SOURCES.find((option) => option.id === (rankings ? rankSource : "consensus"))?.hint} Rankings set the board order, the rank numbers, CPU picks, and player comparisons.</span>
                </label>
                <label className="field">Board swing {swing}
                  <input type="range" min={0} max={100} value={swing} onChange={(e) => setSwing(Number(e.target.value))} />
                  <span className="hint">Board swing adds randomness so CPU clubs do not always take the same player.</span>
                </label>
                <label className="field">Roster need weight {needWeight}
                  <input type="range" min={0} max={100} value={needWeight} onChange={(e) => setNeedWeight(Number(e.target.value))} />
                  <span className="hint">Roster need weight raises the chance a club drafts for its roster gaps.</span>
                </label>
                <label className="field">Trade chart
                  <select value={chart} onChange={(e) => setChart(e.target.value as ChartName)}>
                    <option value="jimmyJohnson">Jimmy Johnson</option>
                    <option value="richHill">Rich Hill</option>
                  </select>
                  <span className="hint">Trade chart sets the point values used to judge trade offers.</span>
                </label>
                <label className="field">Your clock
                  <select value={clock} onChange={(e) => setClock(Number(e.target.value))}>
                    <option value={0}>Off</option>
                    <option value={45}>45 seconds</option>
                    <option value={90}>90 seconds</option>
                  </select>
                  <span className="hint">Your clock sets the countdown on each of your picks. Off uses the pace setting instead.</span>
                </label>
              </div>
            </details>
            <div className="setup-actions">
              <button className="primary" onClick={startDraft} disabled={controlled.length === 0}>Open the draft</button>
            </div>
          </div>
          <div className="sticky-open">
            <button className="primary" onClick={startDraft} disabled={controlled.length === 0}>Open the draft</button>
          </div>
        </section>
      )}

      {!shared && !shareError && screen === "room" && started && !done && (
        <section className="stack">
          <div className="ticker" aria-label="Players drafted so far" ref={tickerRef}>
            {ticker.length === 0 && <span className="ticker-empty">No picks yet.</span>}
            {ticker.map((pick) => (
              <span className="ticker-item" key={`${pick.slot.year}-${pick.slot.overall}`}>
                <b>{pick.slot.overall}</b>
                <TeamLogo team={pick.slot.team} size={20} />
                <span>{pick.player.name}</span>
                <span className="pos-chip" style={{ background: posColor(pick.player.posGroup), color: chipInk(posColor(pick.player.posGroup)) }}>{pick.player.position}</span>
              </span>
            ))}
          </div>
          <div className="clock" style={{ ["--team-accent" as string]: TEAM_BY_ID[onClock?.team || "TEN"]?.color || "#ffffff" }}>
            <div className="clock-team">
              {onClock && <TeamLogo team={onClock.team} size={40} />}
              <div>
                <div className="kicker">Pick {onClock?.overall} · Round {onClock?.round}{onClock && onClock.originalTeam !== onClock.team ? ` · via ${onClock.originalTeam}` : ""}</div>
                <b>{TEAM_BY_ID[onClock?.team || ""]?.name || "Complete"}</b>
                <div className="timer" aria-live="polite">
                  {mine ? (
                    <>
                      <span className="timer-value">{seconds}</span>
                      <span className="muted">{paused ? "Paused" : "seconds left"}</span>
                    </>
                  ) : (
                    <span className="muted">{paused ? "Paused" : "CPU on the clock"}</span>
                  )}
                </div>
              </div>
            </div>
            <div className="clock-actions">
              <button className="pause-btn" onClick={() => setPaused((v) => !v)}>{paused ? "Resume" : "Pause"}</button>
              <button className="ghost" onClick={() => { setTradeOpen(true); window.setTimeout(() => tradeRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 0); }}>Trade desk</button>
              <button className="ghost" onClick={undo}>Undo</button>
            </div>
            {onClock && (
              <div className="need-list clock-needs">
                {(needRows.find((row) => row.team === onClock.team)?.ranked || []).slice(0, 3).map((row) => (
                  <span className="need-chip" key={row.pos}>
                    <span className="pos-chip" style={{ background: posColor(row.pos), color: chipInk(posColor(row.pos)) }}>{row.pos}</span>
                    {needLabel(needsFor(onClock.team)[row.pos] || 0)}
                  </span>
                ))}
              </div>
            )}
          </div>
          {tradeOpen && model && (
            <section className="panel stack" ref={tradeRef}>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <h2>Trade desk</h2>
                <button className="ghost" onClick={() => setTradeOpen(false)}>Close</button>
              </div>
              {premiumNote && <p className="muted">{premiumNote}</p>}
              <label className="field">Propose trade
                <span className="partner-pick">
                  <TeamLogo team={partner} size={28} />
                  <select value={partner} onChange={(e) => setPartner(e.target.value)}>
                    {TEAMS.filter((team) => !controlled.includes(team.id)).map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
                  </select>
                </span>
              </label>
              <div className="trade-tabs">
                <button className="chip" aria-pressed={tradeTab === "send"} onClick={() => setTradeTab("send")}>You send</button>
                <button className="chip" aria-pressed={tradeTab === "receive"} onClick={() => setTradeTab("receive")}>You receive</button>
              </div>
              <div className={`trade-grid ${tradeTab === "send" ? "mobile-send" : "mobile-receive"}`}>
                {renderTradeSide("You send", onClock && controlled.includes(onClock.team) ? onClock.team : primary, myAssets, offerMine, setOfferMine, "send")}
                {renderTradeSide("You receive", partner, theirAssets, offerTheirs, setOfferTheirs, "receive")}
              </div>
              <div className="trade-totals">
                <p><span>You send</span><b>{sentValue} pts</b></p>
                <p><span>You receive</span><b>{receivedValue} pts</b></p>
                <p><span>Difference</span><b>{balance.delta > 0 ? "+" : ""}{balance.delta} pts</b></p>
              </div>
              <div className="value-bar">
                <div className="value-track" aria-hidden="true">
                  <span className="value-fair" />
                  <span className="value-marker" style={{ left: `${balance.marker}%` }} />
                </div>
                <p className="value-label">{balance.label}</p>
                <p className="sr-only" aria-live="polite">{balance.label}. You send {sentValue} points. You receive {receivedValue} points.</p>
              </div>
              {tradeError && <p className="banner" role="alert">{tradeError}</p>}
              {tradeNote && <p className="trade-note">{tradeNote}</p>}
              <button className="primary" onClick={proposeTrade}>Send offer</button>
            </section>
          )}
          <div className="filters-wrap">
            <div className="filters">
              {FILTERS.map((item) => (
                <button key={item} className="chip" aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</button>
              ))}
            </div>
          </div>
          <div className="grid-2">
            <div className="panel">
              <h2>Available</h2>
              <div className="list-head"><span>Rank</span><span>Player</span><span>Position / school</span><span></span></div>
              <div className="list">
                {shown.slice(0, 80).map((player) => {
                  const active = hoverId === player.id || selectedId === player.id;
                  return (
                    <div
                      key={player.id}
                      className="player"
                      role="button"
                      tabIndex={0}
                      aria-selected={player.id === selected?.id}
                      onMouseEnter={() => setHoverId(player.id)}
                      onMouseLeave={() => setHoverId((current) => current === player.id ? "" : current)}
                      onFocus={() => { setSelectedId(player.id); setHoverId(player.id); }}
                      onClick={() => openPlayer(player.id)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          openPlayer(player.id);
                        }
                      }}
                    >
                      <RankCell player={player} />
                      <span className="player-copy"><span className="player-name">{player.name}{player.undeclared ? <span className="undeclared">Undeclared</span> : null}</span><span className="muted pos-school-inline">{player.position} · {player.college}</span></span>
                      <span className="muted pos-school">{player.position} · {player.college}</span>
                      {mine && active ? (
                        <button className="primary draft-inline" onClick={(event) => { event.stopPropagation(); draftPlayer(player); }}>Draft</button>
                      ) : <span />}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="stack board-card">
              {selected && !isPhoneSafe() && <ProspectSheet player={selected} />}
              {onClock && (
                <div className="panel">
                  <p className="kicker">Roster gaps</p>
                  <ol className="need-rank">
                    {(needRows.find((row) => row.team === onClock.team)?.ranked || []).map((row) => (
                      <li key={row.pos}><span className="pos-chip" style={{ background: posColor(row.pos), color: chipInk(posColor(row.pos)) }}>{row.pos}</span> {needLabel(needsFor(onClock.team)[row.pos] || 0)}</li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {!shared && !shareError && (screen === "report" || (screen === "room" && done)) && (
        <section className="stack">
          <div className="panel report-hero">
            <div>
              <p className="kicker report-team"><TeamLogo team={primary} size={36} /> {TEAM_BY_ID[primary]?.name}</p>
              <h1>Class report</h1>
              <p className="muted">{roundsLabel}</p>
              {poolEnded && <p className="muted">The draft ended because the board had no players left.</p>}
              <p className="muted">Pick grades weigh board value, roster fit, position value, and historical starter rates. Trades use the selected chart.</p>
            </div>
            <div>
              <div className="big-grade">{made.length ? primaryGrade.letter : ""}</div>
              {made.length > 0 && <div className="hero-score">{primaryGrade.score}</div>}
            </div>
          </div>
          {made.length === 0 && <p className="muted">Finish a draft to see pick grades, trade grades, and the team draft grade.</p>}
          {made.length > 0 && (
            <>
              <div className="row">
                <button className="primary" onClick={() => downloadImage("feed")} disabled={busy}>Download image</button>
                <button className="ghost" onClick={() => downloadImage("story")} disabled={busy}>Download story image</button>
                <button className="ghost" onClick={shareToX}>Share to X</button>
                <button className="ghost" onClick={resetToSetup}>Start another draft</button>
              </div>
              {!oneClub && (
                <div className="panel stack">
                  <h2>Overall team draft grade</h2>
                  {reportTeams.map((team) => {
                    const grade = teamGrade(made, trades, team);
                    return (
                      <p className="recap-grade" key={team}>
                        <span className="team-line"><TeamLogo team={team} size={24} /><b>{TEAM_BY_ID[team]?.name || team}</b> <span className="muted">{grade.score}</span></span>
                        <span className="grade">{grade.letter}</span>
                      </p>
                    );
                  })}
                </div>
              )}
              {myPicks.length > 0 && (
              <div className="panel log">
                <h2>Your picks</h2>
                {myPicks.map((pick) => (
                  <div className={oneClub ? "pick-row" : "pick-row with-team"} key={`mine-${pick.slot.year}-${pick.slot.overall}`}>
                    {!oneClub && <TeamLogo team={pick.slot.team} size={24} />}
                    <b>{pick.slot.overall}</b>
                    {!oneClub && <span>{pick.slot.team}</span>}
                    <span><span className="pos-chip" style={{ background: posColor(pick.player.posGroup), color: chipInk(posColor(pick.player.posGroup)) }}>{pick.player.position}</span> {pick.player.name}</span>
                    <span className="grade">{pick.letter}</span>
                    <span className="muted pick-note">{shortPickNote(pick)}</span>
                  </div>
                ))}
              </div>
              )}
              {myTrades.length > 0 && (
                <div className="panel stack">
                  <h2>Trade grades</h2>
                  {myTrades.map((trade, index) => (
                    <p className="team-line" key={index}><TeamLogo team={trade.from === primary ? trade.to : trade.from} size={22} />{formatTradeLine(trade, reportTeams.includes(trade.from) ? trade.from : trade.to)}</p>
                  ))}
                </div>
              )}
              <div className="panel">
                <h2>League grades</h2>
                <div className="league-grades">
                  {TEAMS.filter((team) => made.some((pick) => pick.slot.team === team.id)).map((team) => {
                    const grade = teamGrade(made, trades, team.id);
                    return <p className="team-line" key={team.id}><TeamLogo team={team.id} size={22} /><b>{team.abbr}</b> {grade.letter} <span className="muted">{grade.score}</span></p>;
                  })}
                </div>
              </div>
              {doneTrades.length > 0 && (
                <details className="panel fold">
                  <summary>All trades</summary>
                  {doneTrades.map((trade, index) => (
                    <p className="team-line" key={index}><TeamLogo team={trade.from} size={22} />{formatTradeLine(trade, trade.from)}</p>
                  ))}
                </details>
              )}
              <details className="panel fold log">
                <summary>Every pick</summary>
                {made.map((pick) => (
                  <div className="pick-row with-team" key={`${pick.slot.year}-${pick.slot.overall}`}>
                    <TeamLogo team={pick.slot.team} size={24} />
                    <b>{pick.slot.overall}</b>
                    <span>{pick.slot.team}</span>
                    <span><span className="pos-chip" style={{ background: posColor(pick.player.posGroup), color: chipInk(posColor(pick.player.posGroup)) }}>{pick.player.position}</span> {pick.player.name}</span>
                    <span className="grade">{pick.letter}</span>
                    <span className="muted pick-note">{shortPickNote(pick)}</span>
                  </div>
                ))}
              </details>
            </>
          )}
        </section>
      )}

      {sheetOpen && sheetPlayer && (
        <div className="sheet-back" role="presentation" onClick={() => setSheetOpen(false)}>
          <div className="sheet" role="dialog" aria-label={sheetPlayer.name} onClick={(event) => event.stopPropagation()}>
            <ProspectSheet player={sheetPlayer} onClose={() => setSheetOpen(false)} />
            {started && !done && mine && available.some((player) => player.id === sheetPlayer.id) && (
              <button className="primary sheet-draft" onClick={() => draftPlayer(sheetPlayer)}>Draft {sheetPlayer.name}</button>
            )}
          </div>
        </div>
      )}

      <footer className="site-foot">
        <a className="built-by" href={PROFILE_URL} target="_blank" rel="noreferrer">Built by @RitzNshhh</a>
      </footer>
      {toast && <div className="toast" role="status">{toast}</div>}
      {followOpen && (
        <div className="modal-back" role="presentation">
          <div className="modal" role="dialog" aria-labelledby="follow-title">
            <p className="kicker">NFL Draft Sim</p>
            <h2 id="follow-title">Follow @RitzNshhh on X to keep drafting</h2>
            <p className="muted">You have finished two drafts on this device. Follow @RitzNshhh on X to keep going. This is an honor system, and the page cannot check follows.</p>
            <a className="primary follow-btn" href={FOLLOW_URL} target="_blank" rel="noreferrer" onClick={unlockDrafting}>Follow @RitzNshhh</a>
            <button className="text-link" onClick={unlockDrafting}>Already following</button>
            <button className="text-link" onClick={() => setFollowOpen(false)}>Not now</button>
          </div>
        </div>
      )}
    </main>
  );
}

function isPhoneSafe() {
  return typeof window !== "undefined" && window.matchMedia("(max-width: 800px)").matches;
}
