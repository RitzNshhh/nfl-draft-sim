import { useEffect, useMemo, useRef, useState } from "react";
import {
  chartValue,
  cpuSelect,
  cpuWouldAccept,
  formatTradeLine,
  gradePick,
  gradeTrade,
  packageValue,
  teamGrade,
  tradeChance,
  type ChartName,
  type MadePick,
  type MadeTrade,
} from "./engine";
import { publicSiteUrl } from "./config";
import { TEAMS, TEAM_BY_ID } from "./lib/teams";
import { formatHeight } from "./lib/names";
import { chipInk, needLabel, posColor } from "./lib/positions";
import { loadLogoImage, logoUrl } from "./lib/logos";
import type { BoardPayload, BoardPlayer, DraftPickSlot, ModelPayload, NeedsPayload, OrderPayload, TeamNeed } from "./lib/types";

const DRAFT_COUNT_KEY = "nfl-draft-sim-completed";
const FOLLOW_KEY = "nfl-draft-sim-following";
const FOLLOW_URL = "https://x.com/intent/follow?screen_name=RitzNshhh";
const PROFILE_URL = "https://x.com/RitzNshhh";

function readCount() {
  const n = Number(localStorage.getItem(DRAFT_COUNT_KEY) || "0");
  return Number.isFinite(n) ? n : 0;
}

type Pace = "slow" | "normal" | "quick" | "skip";
type Screen = "room" | "board" | "order" | "report";

const PACE_MS: Record<Pace, number> = { slow: 1400, normal: 650, quick: 220, skip: 40 };
const FILTERS = ["All", "QB", "RB", "WR", "TE", "OT", "IOL", "EDGE", "DL", "LB", "CB", "S"];

async function loadJson<T>(file: string): Promise<T> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/${file}`);
  if (!res.ok) throw new Error(`Missing ${file}`);
  return res.json() as Promise<T>;
}

function pending(value: string | number | null | undefined) {
  if (value == null || value === "") return "Testing pending";
  return String(value);
}

function TeamLogo({ team, size = 28 }: { team: string; size?: number }) {
  const info = TEAM_BY_ID[team];
  const [failed, setFailed] = useState(false);
  const color = info?.color || "#013369";
  if (!info || failed || !logoUrl(team)) {
    return (
      <span className="team-badge" style={{ width: size, height: size, background: color, color: chipInk(color) }}>
        {info?.abbr || team}
      </span>
    );
  }
  return (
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
}

function ProspectSheet({ player }: { player: BoardPlayer }) {
  const drills = [
    ["40", player.forty],
    ["10-yd", player.tenSplit],
    ["Vertical", player.vertical],
    ["Broad", player.broadJump],
    ["3-cone", player.cone],
    ["Shuttle", player.shuttle],
    ["Bench", player.bench],
  ] as const;
  const size = player.heightIn || player.weightLbs
    ? `${player.heightIn ? formatHeight(player.heightIn) : "Height pending"} · ${player.weightLbs ? `${player.weightLbs} lb` : "Weight pending"}`
    : "Size pending";
  return (
    <article className="panel card-sheet">
      <div>
        <div className="kicker">
          <span className="pos-chip" style={{ background: posColor(player.posGroup), color: chipInk(posColor(player.posGroup)) }}>{player.position}</span>
          {player.college}
        </div>
        <h2>{player.name}</h2>
      </div>
      <div className="stats">
        <div className="stat"><span className="muted">Aggregated rank</span><b>{player.aggregatedRank ?? "Not aggregated"}</b></div>
        <div className="stat"><span className="muted">Age</span><b>{player.age ?? "Age pending"}</b></div>
        <div className="stat"><span className="muted">Ht / wt</span><b>{size}</b></div>
        <div className="stat"><span className="muted">Production grade</span><b>{player.productionGrade ?? "Grade pending"}{player.productionScore != null ? ` ${Math.round(player.productionScore)}` : ""}</b></div>
        <div className="stat"><span className="muted">Athleticism grade</span><b>{player.athleticismGrade ?? "Testing pending"}{player.athleticismScore != null ? ` ${Math.round(player.athleticismScore)}` : ""}</b></div>
        <div className="stat"><span className="muted">Athletic composite</span><b>{pending(player.ras)}</b></div>
      </div>
      <div className="drills">
        {drills.map(([label, value]) => (
          <div className="drill" key={label}><span className="muted">{label}</span><b className={value == null ? "pending" : undefined}>{pending(value)}</b></div>
        ))}
      </div>
      <p className="note">{player.blurb}</p>
    </article>
  );
}

export function App() {
  const [board, setBoard] = useState<BoardPayload | null>(null);
  const [order, setOrder] = useState<OrderPayload | null>(null);
  const [model, setModel] = useState<ModelPayload | null>(null);
  const [needRows, setNeedRows] = useState<TeamNeed[]>([]);
  const [needsSource, setNeedsSource] = useState("");
  const [followOpen, setFollowOpen] = useState(false);
  const counted = useRef(false);
  const [error, setError] = useState("");
  const [screen, setScreen] = useState<Screen>("room");
  const [controlled, setControlled] = useState<string[]>(["TEN"]);
  const [pace, setPace] = useState<Pace>("normal");
  const [swing, setSwing] = useState(35);
  const [needWeight, setNeedWeight] = useState(55);
  const [chart, setChart] = useState<ChartName>("jimmyJohnson");
  const [clock, setClock] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [started, setStarted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [slots, setSlots] = useState<DraftPickSlot[]>([]);
  const [futures, setFutures] = useState<DraftPickSlot[]>([]);
  const [available, setAvailable] = useState<BoardPlayer[]>([]);
  const [made, setMade] = useState<MadePick[]>([]);
  const [trades, setTrades] = useState<MadeTrade[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [filter, setFilter] = useState("All");
  const [tradeOpen, setTradeOpen] = useState(false);
  const [partner, setPartner] = useState("MIA");
  const [offerMine, setOfferMine] = useState<string[]>([]);
  const [offerTheirs, setOfferTheirs] = useState<string[]>([]);
  const [tradeNote, setTradeNote] = useState("");
  const [busy, setBusy] = useState(false);
  const tradeRef = useRef<HTMLElement>(null);
  const boardCardRef = useRef<HTMLDivElement>(null);
  const live = useRef({ slots, available, cursor, paused, started, controlled, swing, needWeight, chart, model, futures });
  live.current = { slots, available, cursor, paused, started, controlled, swing, needWeight, chart, model, futures };

  useEffect(() => {
    Promise.all([
      loadJson<BoardPayload>("board.json"),
      loadJson<OrderPayload>("order.json"),
      loadJson<ModelPayload>("model.json"),
      loadJson<NeedsPayload>("needs.json").catch(() => null),
    ])
      .then(([b, o, m, n]) => {
        setBoard(b);
        setOrder(o);
        setModel(m);
        setNeedRows(n?.teams?.length ? n.teams : m.needs);
        setNeedsSource(n?.source || m.needsSource);
        setSelectedId(b.players.find((p) => p.aggregatedRank === 1)?.id || b.players[0]?.id || "");
      })
      .catch(() => setError("Draft files did not load. Refresh the page after the data files are in place."));
  }, []);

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
  const selected = available.find((p) => p.id === selectedId) || available[0];
  const shown = available.filter((p) => filter === "All" || p.posGroup === filter);

  function resetToSetup() {
    setStarted(false);
    setScreen("room");
    setTradeOpen(false);
    setFollowOpen(false);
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
    setSlots(order.picks.map((pick) => ({ ...pick })));
    setFutures(order.futurePicks.map((pick) => ({ ...pick })));
    setAvailable(board.players.map((p) => ({ ...p })));
    setMade([]);
    setTrades([]);
    setCursor(0);
    setStarted(true);
    setPaused(false);
    setScreen("room");
    setSeconds(clock);
    setTradeNote("");
  }

  function recordPick(slot: DraftPickSlot, player: BoardPlayer, auto: boolean) {
    if (!model) return;
    const graded = gradePick(player, slot, needsFor(slot.team)[player.posGroup] || 0, model);
    setMade((rows) => [...rows, { slot, player, auto, ...graded }]);
    setAvailable((rows) => rows.filter((row) => row.id !== player.id));
    setCursor((n) => n + 1);
    setSeconds(clock);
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
          const sendValue = packageValue(now.model.charts, now.chart, moverSends);
          const getValue = packageValue(now.model.charts, now.chart, moverGets);
          const holderGets = sendValue;
          const holderGives = getValue;
          if (cpuWouldAccept(holderGives, holderGets, false) && cpuWouldAccept(sendValue, getValue, true)) {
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
        setPaused(true);
        return;
      }
      const drafted: Record<string, number> = {};
      for (const pick of made) {
        if (pick.slot.team !== owner.team || pick.slot.round > 3) continue;
        drafted[pick.player.posGroup] = (drafted[pick.player.posGroup] || 0) + 1;
      }
      const qbLocked = Boolean(needRows.find((row) => row.team === owner.team)?.qbLocked);
      const player = cpuSelect(now.available, owner.team, needsFor(owner.team), now.needWeight, now.swing, {
        round: owner.round,
        drafted,
        qbLocked,
      });
      if (player) recordPick(owner, player, false);
    }, wait);
    return () => window.clearTimeout(id);
  }, [started, paused, cursor, slots, pace, controlled, model, made, needRows]);

  useEffect(() => {
    if (!started || !mine || clock === 0 || paused) return;
    if (seconds <= 0) {
      const player = shown[0];
      if (onClock && player) recordPick(onClock, player, true);
      return;
    }
    const id = window.setTimeout(() => setSeconds((n) => n - 1), 1000);
    return () => window.clearTimeout(id);
  }, [started, mine, clock, seconds, paused, shown, onClock]);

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
    const rest = slots.slice(cursor).filter((pick) => controlled.includes(pick.team));
    const later = futures.filter((pick) => controlled.includes(pick.team));
    return [...rest, ...later];
  }, [slots, cursor, controlled, futures]);
  const theirAssets = useMemo(() => {
    const rest = slots.slice(cursor).filter((pick) => pick.team === partner);
    const later = futures.filter((pick) => pick.team === partner);
    return [...rest, ...later];
  }, [slots, cursor, partner, futures]);

  function pickKey(pick: DraftPickSlot) {
    return `${pick.year}-${pick.overall}`;
  }

  function toggle(list: string[], key: string, setList: (next: string[]) => void) {
    setList(list.includes(key) ? list.filter((item) => item !== key) : [...list, key]);
  }

  function proposeTrade() {
    if (!model) return;
    const minePicks = myAssets.filter((pick) => offerMine.includes(pickKey(pick)));
    const theirPicks = theirAssets.filter((pick) => offerTheirs.includes(pickKey(pick)));
    if (!minePicks.length || !theirPicks.length) {
      setTradeNote("Add at least one pick on each side.");
      return;
    }
    const sent = packageValue(model.charts, chart, minePicks);
    const received = packageValue(model.charts, chart, theirPicks);
    const accepted = cpuWouldAccept(received, sent, false);
    const graded = gradeTrade(sent, received);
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
      from: controlled[0], to: partner, sent: minePicks, received: theirPicks, chart,
      sentValue: sent, receivedValue: received, surplus: graded.surplus, letter: graded.letter, accepted, cpu: false,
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
  }

  const reportTeams = controlled.length ? controlled : ["TEN"];
  const primary = reportTeams[0] || "TEN";
  const primaryGrade = teamGrade(made, trades, primary);
  const myPicks = made.filter((pick) => reportTeams.includes(pick.slot.team));
  const topPicks = [...myPicks].sort((a, b) => b.score - a.score).slice(0, 3);
  const myTrades = trades.filter((trade) => trade.accepted && (reportTeams.includes(trade.from) || reportTeams.includes(trade.to)));
  const doneTrades = trades.filter((trade) => trade.accepted);
  const cardUrl = publicSiteUrl();

  function roundChip(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, label: string, ink: string) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.font = "16px sans-serif";
    ctx.fillText(label, x + 10, y + 20);
  }

  function chipWidth(ctx: CanvasRenderingContext2D, label: string) {
    ctx.font = "16px sans-serif";
    return Math.max(52, Math.ceil(ctx.measureText(label).width) + 20);
  }

  function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let clipped = text;
    while (clipped.length > 1 && ctx.measureText(`${clipped}...`).width > maxWidth) clipped = clipped.slice(0, -1);
    return `${clipped}...`;
  }

  async function renderRecap(useLogos = true): Promise<Blob | null> {
    const pickRows = myPicks;
    const tradeRows = myTrades;
    const tall = pickRows.length > 10 || tradeRows.length > 3;
    const height = tall ? 1920 : 1350;
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const team = TEAM_BY_ID[primary];
    const accent = team?.color || "#013369";
    const secondary = team?.alt || "#ffffff";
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
      ctx.font = "16px sans-serif";
      ctx.fillText(info?.abbr || id, x + 6, y + size / 2 + 5);
    };
    ctx.fillStyle = "#0e1116";
    ctx.fillRect(0, 0, 1080, height);
    ctx.fillStyle = "#013369";
    ctx.fillRect(28, 28, 1024, height - 56);
    ctx.fillStyle = accent;
    ctx.fillRect(72, 132, 168, 8);
    ctx.fillStyle = secondary;
    ctx.fillRect(248, 132, 56, 8);
    ctx.fillStyle = "#ffffff";
    ctx.font = "26px sans-serif";
    ctx.fillText("NFL DRAFT SIM", 72, 96);
    drawMark(primary, 72, 156, 64);
    ctx.fillStyle = "#ffffff";
    ctx.font = "48px sans-serif";
    ctx.fillText(fitText(ctx, team?.name || "Class report", 560), 152, 204);
    ctx.fillStyle = "#ffffff";
    ctx.font = "132px sans-serif";
    ctx.fillText(primaryGrade.letter, 800, 214);
    ctx.fillStyle = "#ffffff";
    ctx.font = "28px sans-serif";
    ctx.fillText(`Overall team draft grade ${primaryGrade.score}`, 152, 258);
    let y = 310;
    if (reportTeams.length > 1) {
      ctx.fillStyle = "#9eb0c6";
      ctx.font = "24px sans-serif";
      ctx.fillText(fitText(ctx, reportTeams.slice(1).map((team) => `${team} ${teamGrade(made, trades, team).letter}`).join("   "), 920), 72, y);
      y += 36;
    }
    ctx.fillStyle = "#d5dde6";
    ctx.font = "22px sans-serif";
    ctx.fillText("EVERY PICK", 72, y);
    y += 28;
    const footer = 78;
    const tradeBlock = 48 + Math.max(1, tradeRows.length) * 40;
    const pickSpace = height - footer - tradeBlock - y;
    const columns = pickRows.length > 12 ? 2 : 1;
    const rowsPerCol = Math.max(1, Math.ceil(pickRows.length / columns));
    const rowH = Math.max(42, Math.floor(pickSpace / rowsPerCol));
    const colW = columns === 2 ? 460 : 920;
    pickRows.forEach((pick, index) => {
      const col = Math.floor(index / rowsPerCol);
      const row = index % rowsPerCol;
      const x = 72 + col * 480;
      const rowY = y + row * rowH;
      const mid = rowY + Math.floor(rowH / 2);
      ctx.fillStyle = "#9eb0c6";
      ctx.font = "24px sans-serif";
      ctx.fillText(String(pick.slot.overall), x, mid + 8);
      const chipW = chipWidth(ctx, pick.player.position);
      const chipY = mid - 15;
      const chipColor = posColor(pick.player.posGroup);
      ctx.fillStyle = chipColor;
      roundChip(ctx, x + 56, chipY, chipW, 30, pick.player.position, chipInk(chipColor));
      ctx.fillStyle = "#f4f7fb";
      ctx.font = "26px sans-serif";
      ctx.fillText(fitText(ctx, pick.player.name, colW - chipW - 160), x + 68 + chipW, mid + 8);
      ctx.fillStyle = "#ffffff";
      ctx.font = "28px sans-serif";
      ctx.fillText(pick.letter, x + colW - 52, mid + 8);
    });
    y += rowsPerCol * rowH + 28;
    ctx.fillStyle = "#d5dde6";
    ctx.font = "22px sans-serif";
    ctx.fillText("TRADES", 72, y);
    y += 36;
    ctx.font = "22px sans-serif";
    if (!tradeRows.length) {
      ctx.fillStyle = "#9eb0c6";
      ctx.fillText("No completed trades.", 72, y);
    }
    for (const trade of tradeRows) {
      const partner = trade.from === primary ? trade.to : trade.from;
      drawMark(partner, 72, y - 24, 28);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(fitText(ctx, formatTradeLine(trade, primary), 880), 110, y);
      y += 36;
    }
    ctx.fillStyle = "#b7c0ca";
    ctx.font = "22px sans-serif";
    ctx.fillText(fitText(ctx, cardUrl, 620), 72, height - 64);
    ctx.fillStyle = "#ffffff";
    ctx.fillText("Built by @RitzNshhh", 700, height - 64);
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((next) => resolve(next), "image/png"));
      if (!blob && useLogos) return renderRecap(false);
      return blob;
    } catch {
      if (useLogos) return renderRecap(false);
      return null;
    }
  }

  async function downloadImage() {
    setBusy(true);
    try {
      const blob = await renderRecap();
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "nfl-draft-sim.png";
      link.click();
      URL.revokeObjectURL(url);
    } finally {
      setBusy(false);
    }
  }

  async function shareToX() {
    const pageUrl = cardUrl;
    const text = `${TEAM_BY_ID[primary]?.name || primary} class grade ${primaryGrade.letter} (${primaryGrade.score}). Top picks: ${topPicks.map((pick) => `${pick.player.name} (${pick.letter})`).join(", ") || "none yet"}. Built by @RitzNshhh ${pageUrl}`;
    const blob = await renderRecap();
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
    const intent = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(pageUrl)}`;
    window.open(intent, "_blank", "noopener,noreferrer");
  }

  if (error) return <main className="app"><p>{error}</p></main>;
  if (!board || !order || !model) return <main className="app"><p>Loading the draft room.</p></main>;

  const done = started && cursor >= slots.length;

  return (
    <main className="app">
      <header className="top">
        <div className="brand">
          <strong>NFL Draft Sim</strong>
          <span>2027 class · public boards · no account</span>
          <a className="built-by" href={PROFILE_URL} target="_blank" rel="noreferrer">Built by @RitzNshhh</a>
        </div>
        <nav className="nav">
          {(["room", "board", "order", "report"] as Screen[]).map((item) => (
            <button key={item} aria-current={screen === item ? "page" : undefined} onClick={() => setScreen(item)}>
              {item === "room" ? "Room" : item === "board" ? "Board" : item === "order" ? "Order" : "Report"}
            </button>
          ))}
        </nav>
      </header>

      {screen === "board" && (
        <section className="stack">
          <div className="panel">
            <p className="kicker">Aggregated rank</p>
            <p>Average of public boards that listed the player. Spread is the gap between the highest and lowest rank. A player on one board is not given an aggregated rank.</p>
            <p className="muted">Updated {new Date(board.updatedAt).toLocaleString()}.</p>
            {board.sources.map((source) => (
              <p className="muted" key={source.id}>{source.label}{source.ok ? "" : " unavailable"}{source.note ? `. ${source.note}` : ""}</p>
            ))}
          </div>
          <div className="grid-2">
            <div className="panel list">
              {board.players.filter((p) => p.aggregatedRank).slice(0, 120).map((player) => (
                <button className="player" key={player.id} aria-pressed={player.id === selectedId} onClick={() => {
                  setSelectedId(player.id);
                  if (window.matchMedia("(max-width: 800px)").matches) {
                    window.setTimeout(() => boardCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
                  }
                }}>
                  <b>{player.aggregatedRank}</b>
                  <span>{player.name}<br /><span className="muted">{player.position} · {player.college}</span></span>
                  <span className="muted">spread {player.spread ?? 0}</span>
                </button>
              ))}
            </div>
            {board.players.find((player) => player.id === selectedId) && (
              <div className="board-card" ref={boardCardRef}>
                <ProspectSheet player={board.players.find((player) => player.id === selectedId)!} />
              </div>
            )}
          </div>
        </section>
      )}

      {screen === "order" && (
        <section className="stack">
          <div className="panel">
            <p>{order.source}</p>
            <p className="muted">{order.compensatoryProjected ? "Compensatory picks are included as public projections. The league has not awarded them yet." : "No compensatory picks are listed in the current public order."}</p>
          </div>
          <div className="panel list">
            {order.picks.map((pick) => (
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

      {screen === "room" && !started && (
        <section className="stack">
          <div className="panel stack">
            <p className="kicker">Your clubs</p>
            <h1>Pick who you run.</h1>
            <p className="muted">Tennessee starts selected. Add any other clubs you want on the clock.</p>
            <div className="teams">
              {TEAMS.map((team) => (
                <button
                  key={team.id}
                  className="team-chip"
                  style={{ background: team.color, color: chipInk(team.color), borderColor: team.alt }}
                  aria-pressed={controlled.includes(team.id)}
                  onClick={() => setControlled((rows) => rows.includes(team.id) ? rows.filter((id) => id !== team.id) : [...rows, team.id])}
                >
                  <TeamLogo team={team.id} size={22} />
                  {team.abbr}
                </button>
              ))}
            </div>
          </div>
          <div className="grid-2">
            <div className="panel stack">
              <label className="field">Pace
                <select value={pace} onChange={(e) => setPace(e.target.value as Pace)}>
                  <option value="slow">Slow</option>
                  <option value="normal">Normal</option>
                  <option value="quick">Quick</option>
                  <option value="skip">Skip to my pick</option>
                </select>
              </label>
              <label className="field">Board swing {swing}
                <input type="range" min={0} max={100} value={swing} onChange={(e) => setSwing(Number(e.target.value))} />
              </label>
              <label className="field">Roster need weight {needWeight}
                <input type="range" min={0} max={100} value={needWeight} onChange={(e) => setNeedWeight(Number(e.target.value))} />
              </label>
            </div>
            <div className="panel stack">
              <label className="field">Trade chart
                <select value={chart} onChange={(e) => setChart(e.target.value as ChartName)}>
                  <option value="jimmyJohnson">Jimmy Johnson</option>
                  <option value="richHill">Rich Hill</option>
                </select>
              </label>
              <label className="field">Your clock
                <select value={clock} onChange={(e) => setClock(Number(e.target.value))}>
                  <option value={0}>Off</option>
                  <option value={45}>45 seconds</option>
                  <option value={90}>90 seconds</option>
                </select>
              </label>
              <button className="primary" onClick={startDraft} disabled={controlled.length === 0}>Open the draft</button>
            </div>
          </div>
        </section>
      )}

      {screen === "room" && started && !done && (
        <section className="stack">
          <div className="clock" style={{ ["--team-accent" as string]: TEAM_BY_ID[onClock?.team || "TEN"]?.color || "#ffffff" }}>
            <div className="clock-team">
              {onClock && <TeamLogo team={onClock.team} size={40} />}
              <div>
                <div className="kicker">Pick {onClock?.overall} · Round {onClock?.round}</div>
                <b>{TEAM_BY_ID[onClock?.team || ""]?.name || "Complete"}</b>
                <div className="muted">{onClock && onClock.originalTeam !== onClock.team ? `Originally ${onClock.originalTeam}` : "Own pick"}{mine && clock ? ` · ${seconds}s` : ""}</div>
              </div>
            </div>
            <div className="row">
              <button className="ghost" onClick={() => setPaused((v) => !v)}>{paused ? "Resume" : "Pause"}</button>
              <button className="ghost" onClick={() => { setTradeOpen(true); window.setTimeout(() => tradeRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 0); }}>Trade desk</button>
              <button className="ghost" onClick={undo}>Undo my pick</button>
            </div>
            {onClock && (
              <div className="need-list clock-needs">
                {(needRows.find((row) => row.team === onClock.team)?.ranked || needRows.find((row) => row.team === onClock.team)?.top.map((pos) => ({ pos })) || []).slice(0, 4).map((row) => (
                  <span key={row.pos}><b style={{ color: posColor(row.pos) }}>{row.pos}</b> {needLabel(needsFor(onClock.team)[row.pos] || 0)}</span>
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
              <label className="field">Call
                <span className="partner-pick">
                  <TeamLogo team={partner} size={28} />
                  <select value={partner} onChange={(e) => setPartner(e.target.value)}>
                    {TEAMS.filter((team) => !controlled.includes(team.id)).map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
                  </select>
                </span>
              </label>
              <div className="trade-grid">
                <div className="trade-list">
                  <h3 className="trade-side"><TeamLogo team={onClock && controlled.includes(onClock.team) ? onClock.team : primary} size={24} /> You send</h3>
                  {myAssets.map((pick) => (
                    <label className="check" key={pickKey(pick)}>
                      <input type="checkbox" checked={offerMine.includes(pickKey(pick))} onChange={() => toggle(offerMine, pickKey(pick), setOfferMine)} />
                      {pick.year} R{pick.round} #{pick.year === 2027 ? pick.overall : "future"} ({chartValue(model.charts, chart, pick)})
                    </label>
                  ))}
                </div>
                <div className="trade-list">
                  <h3 className="trade-side"><TeamLogo team={partner} size={24} /> You receive</h3>
                  {theirAssets.map((pick) => (
                    <label className="check" key={pickKey(pick)}>
                      <input type="checkbox" checked={offerTheirs.includes(pickKey(pick))} onChange={() => toggle(offerTheirs, pickKey(pick), setOfferTheirs)} />
                      {pick.year} R{pick.round} #{pick.year === 2027 ? pick.overall : "future"} ({chartValue(model.charts, chart, pick)})
                    </label>
                  ))}
                </div>
              </div>
              <p>Your side {packageValue(model.charts, chart, myAssets.filter((p) => offerMine.includes(pickKey(p))))}. Their side {packageValue(model.charts, chart, theirAssets.filter((p) => offerTheirs.includes(pickKey(p))))}.</p>
              {tradeNote && <p className="banner">{tradeNote}</p>}
              <button className="primary" onClick={proposeTrade}>Send offer</button>
            </section>
          )}
          <div className="filters">
            {FILTERS.map((item) => (
              <button key={item} className="chip" aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</button>
            ))}
          </div>
          <div className="grid-2">
            <div className="panel">
              <div className="row" style={{ justifyContent: "space-between" }}>
                <h2>Available</h2>
                {mine && selected && <button className="primary" onClick={() => onClock && recordPick(onClock, selected, false)}>Select {selected.name}</button>}
              </div>
              <div className="list">
                {shown.slice(0, 80).map((player) => (
                  <button key={player.id} className="player" aria-pressed={player.id === selected?.id} onClick={() => setSelectedId(player.id)}>
                    <b>{player.aggregatedRank ?? "·"}</b>
                    <span>{player.name}<br /><span className="muted">{player.position} · {player.college}</span></span>
                    <span className="muted">{player.productionGrade || "Pending"}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="stack">
              {onClock && (
                <div className="panel">
                  <p className="kicker">Roster gaps</p>
                  <ol className="need-rank">
                    {(needRows.find((row) => row.team === onClock.team)?.ranked || []).map((row) => (
                      <li key={row.pos}><b style={{ color: posColor(row.pos) }}>{row.pos}</b> {needLabel(needsFor(onClock.team)[row.pos] || 0)}</li>
                    ))}
                  </ol>
                  <p className="muted">{needsSource}</p>
                </div>
              )}
              {selected && <ProspectSheet player={selected} />}
            </div>
          </div>
        </section>
      )}

      {(screen === "report" || (screen === "room" && done)) && (
        <section className="stack">
          <div className="panel report-hero" style={{ ["--team-accent" as string]: TEAM_BY_ID[primary]?.color || "#d50a0a" }}>
            <div>
              <p className="kicker report-team"><TeamLogo team={primary} size={28} /> {TEAM_BY_ID[primary]?.name}</p>
              <h1>Class report</h1>
              <p className="muted">Pick grades weigh board value, roster fit, position value, and historical starter rates. Trades use the selected chart.</p>
            </div>
            <div className="big-grade">{made.length ? primaryGrade.letter : ""}</div>
          </div>
          {made.length === 0 && <p className="muted">Finish a draft to see pick grades, trade grades, and the team draft grade.</p>}
          {made.length > 0 && (
            <>
              <div className="row">
                <button className="primary" onClick={downloadImage} disabled={busy}>Download image</button>
                <button className="ghost" onClick={shareToX}>Share to X</button>
                <button className="ghost" onClick={resetToSetup}>Start another draft</button>
              </div>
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
              <div className="panel log">
                <h2>Your picks</h2>
                {myPicks.map((pick) => (
                  <div className="pick-row" key={`mine-${pick.slot.year}-${pick.slot.overall}`} style={{ ["--team-accent" as string]: TEAM_BY_ID[pick.slot.team]?.color || "transparent" }}>
                    <TeamLogo team={pick.slot.team} size={24} />
                    <b>{pick.slot.overall}</b>
                    <span>{pick.slot.team}</span>
                    <span><span className="pos-chip" style={{ background: posColor(pick.player.posGroup), color: chipInk(posColor(pick.player.posGroup)) }}>{pick.player.position}</span> {pick.player.name}</span>
                    <span className="grade">{pick.letter}</span>
                    <span className="muted pick-note">{pick.note}</span>
                  </div>
                ))}
              </div>
              <div className="panel stack">
                <h2>Trade grades</h2>
                {myTrades.length === 0 && <p className="muted">No completed trades for your clubs.</p>}
                {myTrades.map((trade, index) => (
                  <p className="team-line" key={index}><TeamLogo team={trade.from === primary ? trade.to : trade.from} size={22} />{formatTradeLine(trade, reportTeams.includes(trade.from) ? trade.from : trade.to)}</p>
                ))}
              </div>
              <div className="grid-2">
                <div className="panel">
                  <h2>League grades</h2>
                  <div className="league-grades">
                    {TEAMS.filter((team) => made.some((pick) => pick.slot.team === team.id)).map((team) => {
                      const grade = teamGrade(made, trades, team.id);
                      return <p className="team-line" key={team.id}><TeamLogo team={team.id} size={22} /><b>{team.abbr}</b> {grade.letter} <span className="muted">{grade.score}</span></p>;
                    })}
                  </div>
                </div>
                <div className="panel">
                  <h2>All trades</h2>
                  {doneTrades.length === 0 && <p className="muted">No completed trades.</p>}
                  {doneTrades.map((trade, index) => (
                    <p className="team-line" key={index}><TeamLogo team={trade.from} size={22} />{formatTradeLine(trade, trade.from)}</p>
                  ))}
                </div>
              </div>
              <div className="panel log">
                <h2>Every pick</h2>
                {made.map((pick) => (
                  <div className="pick-row" key={`${pick.slot.year}-${pick.slot.overall}`} style={{ ["--team-accent" as string]: TEAM_BY_ID[pick.slot.team]?.color || "transparent" }}>
                    <TeamLogo team={pick.slot.team} size={24} />
                    <b>{pick.slot.overall}</b>
                    <span>{pick.slot.team}</span>
                    <span><span className="pos-chip" style={{ background: posColor(pick.player.posGroup), color: chipInk(posColor(pick.player.posGroup)) }}>{pick.player.position}</span> {pick.player.name}</span>
                    <span className="grade">{pick.letter}</span>
                    <span className="muted pick-note">{pick.note}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      <footer className="site-foot">
        <a className="built-by" href={PROFILE_URL} target="_blank" rel="noreferrer">Built by @RitzNshhh</a>
      </footer>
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
