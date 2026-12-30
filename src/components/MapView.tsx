import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Crosshair,
  FlaskConical,
  GraduationCap,
  Keyboard,
  Maximize2,
  Pin,
  PinOff,
  Play,
  Route,
  Rows3,
  Search,
  Share2,
  Sparkles,
  Sun,
  Sunrise,
  Waypoints,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { FullGraphResponse, LearningPathResponse, MasteryPoint, SimilarIdea, StartupRecall } from "../types/lumen";
import { api } from "../lib/tauri";
import { heaviestMixup } from "../lib/starts";
import { liftOf } from "../lib/lift";
import { LIT, alongEdge, analyse, announce, route as findRoute, simulate, type Simulation } from "../lib/graphMath";
import { layoutConcepts, masteryWord } from "../lib/light";
import { canReplay, growthOf, masteriesAfter, stepMs } from "../lib/growth";
import { DemoNote } from "./DemoNote";
import { HEAD_W, PHONE_W, SkyCanvas, type Lens, type MapLayout, type Shadow, type SkyHandle } from "./SkyCanvas";
import { Inspector } from "./Inspector";
import { Composer } from "./Composer";
import { GrowBar } from "./GrowBar";
import { SlidingThumb } from "./SlidingThumb";
import { SubjectIcon } from "./SubjectIcon";
import { SUBJECTS } from "../lib/subjects";
import { later } from "../lib/later";

const ShareSky = later(() => import("./ShareSky").then((m) => m.ShareSky));

interface MapViewProps {
  graph: FullGraphResponse;
  recall: StartupRecall | null;
  path: LearningPathResponse | null;
  onShowPath: (conceptId: string) => void;
  onClearPath: () => void;
  onTeach: (conceptId: string, name: string) => void;
  onSend: (text: string) => void;
  /** A reply is being written; the box keeps what you type until it's done. */
  busy?: boolean;
  flashId: string | null;
  theme: string;
  canTeach: boolean;
  /** Select a concept from outside (the Ctrl+K palette); n changes on every request. */
  selectRequest?: { id: string; n: number } | null;
  /** Every recorded change in mastery, for replaying how the map grew. */
  history?: MasteryPoint[];
  /** Replay or share the map from outside (Ctrl+K). */
  showRequest?: "grow" | "share" | null;
  /** Compare maps with a friend. Desktop only. */
  onStudy?: () => void;
  /** That request has been taken up. */
  onShown?: () => void;
  /** This is the made-up learner's map, and nobody has said they know that yet. */
  maya?: { onMine: () => void; onTour: () => void; onClose: () => void };
  /** The browser demo: says what it is, until closed. */
  demo?: { onFirst: () => void; onDrawings: () => void; onClose: () => void };
  /** The idea whose last mix-up has just been cleared. */
  lifted?: { id: string; n: number } | null;
  onLiftSeen?: () => void;
  /** The lesson left open last time. */
  resume?: { title: string; waiting: boolean; onOpen: () => void };
  /** Open the review room for fading ideas. */
  onReview?: () => void;
  /** Take an idea you added back off the map. */
  onRemoveIdea?: (id: string) => Promise<void>;
}

const NO_SHADOWS: Shadow[] = [];
const ignore = () => {};

/** From this width up, the column stays when the inspector opens (see app.css). */
const WIDE = 1560;

const LAYOUTS: { id: MapLayout; label: string; Icon: typeof Sun; hint: string }[] = [
  { id: "radiant", label: "Radiant", Icon: Sun, hint: "Foundations at the centre, one ring per step" },
  { id: "constellation", label: "Constellation", Icon: Sparkles, hint: "Live physics: drag ideas, they pull on each other" },
  { id: "ladder", label: "Ladder", Icon: Rows3, hint: "Left to right, in the order you'd learn them" },
];

const LENS_TEXT: Record<Lens, string> = {
  mastery: "Brighter means better understood. Lines fade where your knowledge stops, and a soft halo marks what to learn next.",
  frontier: "Every prerequisite is lit: these are ready to learn now. Dotted rings are one step away.",
  review: "These are fading since you last reviewed them. Their rings breathe.",
  shadows: "A misconception throws violet onto every idea built on it.",
};

const LAYOUT_KEY = "lumen.mapLayout";

export const MapView: React.FC<MapViewProps> = ({
  graph,
  maya,
  demo,
  recall,
  path,
  onShowPath,
  onClearPath,
  onTeach,
  onSend,
  busy,
  flashId,
  theme,
  canTeach,
  selectRequest,
  history,
  showRequest,
  onShown,
  onStudy,
  onReview,
  resume,
  lifted,
  onLiftSeen,
  onRemoveIdea,
}) => {
  const sky = useRef<SkyHandle>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<string | null>(selectRequest?.id ?? null);
  const [subject, setSubject] = useState<string | null>(null);
  const [layout, setLayoutRaw] = useState<MapLayout>(
    () => (localStorage.getItem(LAYOUT_KEY) as MapLayout) || "radiant"
  );
  const [lens, setLens] = useState<Lens>("mastery");
  const [trace, setTrace] = useState(true);
  const [query, setQuery] = useState("");
  const [route, setRoute] = useState<string[] | null>(null);
  const [routeFrom, setRouteFrom] = useState<string | null>(null);
  const [routeMiss, setRouteMiss] = useState<string | null>(null);
  const [sim, setSim] = useState<Simulation | null>(null);
  // Ideas close in meaning (Relate vector search) that the map does not link to the selected idea.
  const [similarAll, setSimilarAll] = useState<SimilarIdea[]>([]);
  useEffect(() => {
    let live = true;
    setSimilarAll([]);
    if (selected) {
      api
        .getSimilarIdeas(selected)
        .then((r) => live && setSimilarAll(r))
        .catch(() => {});
    }
    return () => {
      live = false;
    };
  }, [selected]);
  const similarOpen = useMemo(() => similarAll.filter((s) => !s.linked), [similarAll]);
  const similarIds = useMemo(() => similarOpen.map((s) => s.id), [similarOpen]);
  const [menu, setMenu] = useState<{ id: string | null; x: number; y: number } | null>(null);
  const [help, setHelp] = useState(false);
  const [width, setWidth] = useState(() => window.innerWidth);
  const compact = width < 1240;
  const phone = width <= PHONE_W;
  useEffect(() => {
    const on = () => setWidth(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);

  const setLayout = useCallback((l: MapLayout) => {
    setLayoutRaw(l);
    localStorage.setItem(LAYOUT_KEY, l);
  }, []);

  const analysis = useMemo(() => analyse(graph.concepts, graph.edges), [graph.concepts, graph.edges]);

  useEffect(() => {
    if (!selectRequest) return;
    setSubject(null);
    setSelected(selectRequest.id);
    requestAnimationFrame(() => sky.current?.flyTo(selectRequest.id, true));
  }, [selectRequest]);

  const idByName = useMemo(() => new Map(graph.concepts.map((c) => [c.name, c.id])), [graph.concepts]);
  const shadows: Shadow[] = useMemo(
    () =>
      (recall?.unresolved_misconceptions ?? []).map((m) => ({
        rootId: m.root_concept_id,
        blocked: m.blocked_concepts.map((n) => idByName.get(n)).filter(Boolean) as string[],
      })),
    [recall, idByName]
  );

  const shown: FullGraphResponse = useMemo(() => {
    if (!subject) return graph;
    const keep = new Set(graph.concepts.filter((c) => c.subject === subject).map((c) => c.id));
    return {
      ...graph,
      concepts: graph.concepts.filter((c) => keep.has(c.id)),
      edges: graph.edges.filter((e) => keep.has(e.source) && keep.has(e.target)),
    };
  }, [graph, subject]);

  const lift = useMemo(
    () => (lifted && analysis.byId.has(lifted.id) ? liftOf(analysis, lifted.id, lifted.n) : null),
    // Not the analysis: the map may be read again while it plays.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lifted]
  );
  useEffect(() => {
    if (!lift) return;
    // The whole sky, with nothing chosen: this is about all of it.
    setSubject(null);
    setSelected(null);
    setLens("mastery");
    sky.current?.fit();
  }, [lift]);

  // ---- how the map grew: its history, played back in place of today
  const growth = useMemo(() => {
    const depth = layoutConcepts(shown.concepts, shown.edges).byId;
    return growthOf(shown.concepts, history ?? [], (id) => depth.get(id)?.depth ?? 0);
  }, [shown, history]);
  const [grow, setGrow] = useState<{ at: number; playing: boolean } | null>(null);
  const [sharing, setSharing] = useState(false);
  const canGrow = canReplay(growth);
  const growEnd = growth.steps.length + 1;
  const then = useMemo(() => (grow && grow.at < growEnd ? masteriesAfter(growth, grow.at) : null), [grow, growth, growEnd]);
  const masteryNow = (c: { id: string; mastery: number }) => then?.get(c.id) ?? c.mastery;
  const startGrowing = useCallback(() => {
    setSelected(null);
    setSim(null);
    setRoute(null);
    setRouteFrom(null);
    setRouteMiss(null);
    setMenu(null);
    setHelp(false);
    setQuery("");
    setLens("mastery");
    onClearPath();
    sky.current?.fit();
    setGrow({ at: 0, playing: true });
  }, [onClearPath]);
  useEffect(() => {
    if (!grow?.playing) return;
    if (grow.at >= growEnd) {
      setGrow({ at: growEnd, playing: false });
      return;
    }
    // A breath before the first light and before today; an even pace between.
    const wait = grow.at === 0 || grow.at === growEnd - 1 ? 1100 : stepMs(growth.steps.length);
    const t = window.setTimeout(() => {
      const s = growth.steps[grow.at];
      if (s) sky.current?.flare(s.id, 0.35 + 0.65 * s.mastery);
      setGrow({ at: grow.at + 1, playing: true });
    }, wait);
    return () => window.clearTimeout(t);
  }, [grow, growEnd, growth]);
  // Another subject is another history: start it from the beginning.
  useEffect(() => setGrow((g) => (g ? (canGrow ? { at: 0, playing: true } : null) : g)), [growth, canGrow]);
  useEffect(() => {
    if (!showRequest) return;
    if (showRequest === "share") setSharing(true);
    else {
      // One subject may have too little to play; the whole map has enough.
      if (!canGrow) setSubject(null);
      startGrowing();
    }
    onShown?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showRequest]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    return new Set(shown.concepts.filter((c) => c.name.toLowerCase().includes(q)).map((c) => c.id));
  }, [query, shown.concepts]);
  const matchList = useMemo(
    () => (matches ? shown.concepts.filter((c) => matches.has(c.id)).slice(0, 6) : []),
    [matches, shown.concepts]
  );

  const lit = graph.concepts.filter((c) => masteryNow(c) >= LIT).length;
  // From the map, not from recall: recall carries only the first five.
  const due = graph.concepts.filter((c) => c.due_for_review);
  const worst = heaviestMixup(recall);
  const shadowCount = new Set(shadows.flatMap((s) => [s.rootId, ...s.blocked])).size;
  const avg = graph.concepts.reduce((s, c) => s + masteryNow(c), 0) / Math.max(1, graph.concepts.length);

  const name = (id: string) => analysis.byId.get(id)?.name ?? id;

  const select = useCallback(
    (id: string | null, shift: boolean) => {
      setMenu(null);
      if (id && (routeFrom || (shift && selected)) && (routeFrom ?? selected) !== id) {
        const from = routeFrom ?? selected!;
        const r = findRoute(analysis, from, id);
        setRouteFrom(null);
        if (r) {
          setRoute(r);
          setRouteMiss(null);
        } else {
          setRoute(null);
          setRouteMiss(`${name(from)} and ${name(id)} aren't connected on this map.`);
        }
        setSelected(id);
        return;
      }
      setSelected(id);
      if (!id) setRouteFrom(null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [routeFrom, selected, analysis]
  );

  const runSim = useCallback(
    (id: string) => setSim((s) => (s?.id === id ? null : simulate(analysis, id))),
    [analysis]
  );

  // A selection that has left the map (removed, or filtered out by subject) is
  // no selection: otherwise the sky stays dimmed and the Inspector's space kept.
  useEffect(() => {
    if (selected && !analysis.byId.has(selected)) setSelected(null);
  }, [selected, analysis]);

  // What a screen reader hears: the selected idea and where it connects, or why
  // a step along the connections went nowhere.
  const [said, setSaid] = useState("");
  useEffect(() => {
    setSaid(selected ? announce(analysis, selected, masteryWord) : "");
  }, [selected, analysis]);

  // Keyboard: the map is fully drivable without a mouse.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (grow) {
        // While the history plays, only its own keys mean anything.
        if (document.querySelector(".palette, .modal-backdrop")) return;
        if (e.key === "Escape") setGrow(null);
        else if (e.key === " " && el.tagName !== "BUTTON") {
          e.preventDefault();
          setGrow({ ...grow, playing: !grow.playing });
        }
        return;
      }
      const typing = el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable;
      if (e.key === "Escape") {
        if (typing && el === searchRef.current) {
          setQuery("");
          searchRef.current?.blur();
          return;
        }
        if (typing || document.querySelector(".palette")) return;
        if (menu) setMenu(null);
        else if (help) setHelp(false);
        else if (sim) setSim(null);
        else if (route || routeFrom || routeMiss) {
          setRoute(null);
          setRouteFrom(null);
          setRouteMiss(null);
        } else if (lens !== "mastery") setLens("mastery");
        else setSelected(null);
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector(".palette, .modal-backdrop, .review, .tour")) return;
      const k = e.key;
      const arrows: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      };
      if (arrows[k]) {
        e.preventDefault();
        if (!selected) {
          const start = [...analysis.byId.values()].sort((a, b) => b.importance - a.importance)[0];
          if (start) setSelected(start.id);
          return;
        }
        const next = sky.current?.step(selected, ...arrows[k]);
        if (next) select(next, false);
      } else if (selected && (k === "[" || k === "]")) {
        // Along the connections: [ down to what holds it up, ] up to what it opens.
        e.preventDefault();
        const next = alongEdge(analysis, selected, k === "[" ? "down" : "up");
        if (next) select(next, false);
        else setSaid(`${name(selected)} ${k === "[" ? "rests on nothing: a foundation" : "opens nothing yet"}.`);
      } else if (k === "/") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (k === "f") sky.current?.fit();
      else if (k === "+" || k === "=") sky.current?.zoomBy(1.35);
      else if (k === "-" || k === "_") sky.current?.zoomBy(1 / 1.35);
      else if (k === "l") setLayout(LAYOUTS[(LAYOUTS.findIndex((x) => x.id === layout) + 1) % LAYOUTS.length].id);
      else if (k === "t") setTrace((t) => !t);
      else if (k === "1") setLens("mastery");
      else if (k === "2") setLens("frontier");
      else if (k === "3") setLens("review");
      else if (k === "4") setLens("shadows");
      else if (k === "?") setHelp((h) => !h);
      else if (selected && k === "s") runSim(selected);
      else if (selected && k === "p") onShowPath(selected);
      else if (selected && k === "r") setRouteFrom(selected);
      else if (selected && k === "Enter" && canTeach) onTeach(selected, name(selected));
      else if (selected && k === " ") {
        e.preventDefault();
        sky.current?.flyTo(selected, true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grow, menu, help, sim, route, routeFrom, routeMiss, lens, selected, layout, analysis, select, runSim, canTeach]);

  const lenses: { id: Lens; label: string; count: number; key: string }[] = [
    { id: "mastery", label: "Lit", count: lit, key: "1" },
    { id: "frontier", label: "Ready next", count: analysis.frontier.size, key: "2" },
    { id: "review", label: "Fading", count: due.length, key: "3" },
    { id: "shadows", label: "In shadow", count: shadowCount, key: "4" },
  ];
  const empty = graph.concepts.length === 0;
  const subjects = SUBJECTS.map(({ id, label }) => {
    const own = graph.concepts.filter((c) => c.subject === id);
    return { id: id as string | null, label, lit: own.filter((c) => masteryNow(c) >= LIT).length, total: own.length };
  }).filter((s) => s.total > 0 || s.id === subject);
  const layoutIndex = LAYOUTS.findIndex((l) => l.id === layout);
  // On a narrow window an open inspector leaves no room for the notices.
  const showDock = !!(worst || due.length > 0 || resume) && !(compact && selected);
  // The map keeps clear of the dock (notices and the composer). Its height
  // depends on how many notices there are, so measure it rather than guess.
  const dockRef = useRef<HTMLDivElement | null>(null);
  const [dockH, setDockH] = useState(0);
  useEffect(() => {
    const el = dockRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setDockH(Math.round(el.getBoundingClientRect().height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <section className={`map-view ${selected ? "has-inspector" : ""} ${grow ? "is-growing" : ""}`} aria-label="Your map">
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {said}
      </p>
      <SkyCanvas
        ref={sky}
        graph={shown}
        analysis={analysis}
        shadows={grow ? NO_SHADOWS : shadows}
        path={path}
        route={route}
        routeFrom={routeFrom}
        selectedId={selected}
        onSelect={grow ? ignore : select}
        onContext={(id, x, y) => {
          if (grow) return;
          if (id) setSelected(id);
          setMenu({ id, x, y });
        }}
        flashId={flashId}
        bottomInset={phone && selected ? Math.round(window.innerHeight * 0.55) : dockH > 0 ? Math.max(100, dockH + 22 + 14) : showDock ? 160 : 100}
        rightInset={selected && !phone ? 400 : 0}
        leftInset={phone || (selected && width < WIDE) ? 0 : HEAD_W}
        theme={theme}
        layout={layout}
        lens={lens}
        trace={trace}
        matches={matches}
        sim={sim}
        similar={similarIds}
        masteries={then}
        lift={grow ? null : lift}
        still={sharing}
      />

      <header className="map-head">
        <h1 className="map-title">
          {empty ? (
            "No ideas yet"
          ) : (
            <>
              <span>
                {lit} of {graph.concepts.length}
              </span>{" "}
              ideas {lit === 1 ? "is" : "are"} lit
            </>
          )}
        </h1>
        {!empty && (
          <>
            <p className="map-meter">
              <Meter value={avg} />
              {Math.round(avg * 100)}% overall
            </p>

            <div className="lens-group" role="group" aria-label="Lens">
              {lenses.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  className={`lens lens-${l.id} ${lens === l.id ? "on" : ""}`}
                  aria-pressed={lens === l.id}
                  onClick={() => setLens(lens === l.id && l.id !== "mastery" ? "mastery" : l.id)}
                  title={`${LENS_TEXT[l.id]}  (${l.key})`}
                >
                  <i aria-hidden="true" />
                  <span>{l.label}</span>
                  <strong>{l.count}</strong>
                  {lens === l.id && <small>{LENS_TEXT[l.id]}</small>}
                </button>
              ))}
            </div>
          </>
        )}

        {subjects.length > 1 && (
          <div className="subject-list" role="group" aria-label="Show subject">
            {[{ id: null, label: "Everything", lit, total: graph.concepts.length }, ...subjects].map((s) => (
              <button
                key={s.label}
                type="button"
                className={`subject-row ${subject === s.id ? "on" : ""}`}
                aria-pressed={subject === s.id}
                aria-label={`${s.label}, ${s.lit} of ${s.total} lit`}
                onClick={() => setSubject(s.id)}
              >
                <SubjectIcon subject={s.id} />
                <span>{s.label}</span>
                <Meter value={s.lit / Math.max(1, s.total)} />
                <em>
                  {s.lit}/{s.total}
                </em>
              </button>
            ))}
          </div>
        )}
        {path && (
          <button type="button" className="btn btn-quiet path-clear" onClick={onClearPath}>
            Hide the path to {path.target_name}
          </button>
        )}
      </header>

      {/* Tools: find, layout, trace, zoom. */}
      <div className="map-tools">
        <div className={`map-search ${query ? "has-q" : ""}`}>
          <Search size={15} aria-hidden="true" />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && matchList[0]) {
                select(matchList[0].id, false);
                sky.current?.flyTo(matchList[0].id, true);
                setQuery("");
                searchRef.current?.blur();
              }
            }}
            placeholder="Find on map"
            aria-label="Find an idea on the map"
          />
          {query ? (
            <button type="button" className="map-search-x" onClick={() => setQuery("")} aria-label="Clear">
              <X size={13} />
            </button>
          ) : (
            <kbd>/</kbd>
          )}
          {query && (
            <ul className="map-search-results">
              {matchList.length === 0 && <li className="empty">Nothing by that name</li>}
              {matchList.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => {
                      select(c.id, false);
                      sky.current?.flyTo(c.id, true);
                      setQuery("");
                    }}
                  >
                    <i style={{ opacity: 0.3 + c.mastery * 0.7 }} />
                    {c.name}
                    <span>{Math.round(c.mastery * 100)}%</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="layout-group" role="group" aria-label="Layout">
          <SlidingThumb value={layout} />
          {LAYOUTS.map(({ id, label, Icon, hint }) => (
            <button
              key={id}
              type="button"
              className={`seg layout-btn ${layout === id ? "on" : ""}`}
              aria-pressed={layout === id}
              onClick={() => setLayout(id)}
              title={`${label}: ${hint}  (L)`}
            >
              <Icon size={14} strokeWidth={1.7} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {!empty && (
          <div className="tool-cluster map-show">
            {canGrow && (
              <button
                type="button"
                className={`tool ${grow ? "on" : ""}`}
                aria-pressed={!!grow}
                onClick={() => (grow ? setGrow(null) : startGrowing())}
                title="Watch your map light up, in the order you learned it"
              >
                <Play size={14} />
                <span>Watch it grow</span>
              </button>
            )}
            <button type="button" className="tool" onClick={() => setSharing(true)} title="Save or copy a picture of your map">
              <Share2 size={14} />
              <span>Share</span>
            </button>
          </div>
        )}

        <div className="tool-cluster">
          <button
            type="button"
            className={`tool ${trace ? "on" : ""}`}
            onClick={() => setTrace((t) => !t)}
            title="Trace: light up everything a selected idea rests on and opens  (T)"
            aria-pressed={trace}
          >
            <Waypoints size={15} />
          </button>
          <button type="button" className="tool" onClick={() => sky.current?.zoomBy(1 / 1.35)} title="Zoom out  (−)" aria-label="Zoom out">
            <ZoomOut size={15} />
          </button>
          <button type="button" className="tool" onClick={() => sky.current?.fit()} title="Fit the map  (F)" aria-label="Fit">
            <Maximize2 size={14} />
          </button>
          <button type="button" className="tool" onClick={() => sky.current?.zoomBy(1.35)} title="Zoom in  (+)" aria-label="Zoom in">
            <ZoomIn size={15} />
          </button>
          <button
            type="button"
            className={`tool ${help ? "on" : ""}`}
            onClick={() => setHelp((h) => !h)}
            title="Gestures and keys  (?)"
            aria-label="Gestures and keys"
          >
            <Keyboard size={15} />
          </button>
        </div>

        {help && (
          <div className="map-help" role="dialog" aria-label="Gestures and keys">
            <dl>
              <dt>Drag</dt>
              <dd>move the sky, or grab an idea</dd>
              <dt>Scroll</dt>
              <dd>zoom toward the pointer</dd>
              <dt>Double-click</dt>
              <dd>fly to an idea; empty sky to fit</dd>
              <dt>Shift-click</dt>
              <dd>route from the selected idea to another</dd>
              <dt>Right-click</dt>
              <dd>everything you can do with an idea</dd>
              <dt>← ↑ → ↓</dt>
              <dd>walk to a neighbouring idea</dd>
              <dt>[ · ]</dt>
              <dd>down to what it rests on · up to what it opens</dd>
              <dt>1 2 3 4</dt>
              <dd>lenses: lit, ready, fading, shadow</dd>
              <dt>L · T · F</dt>
              <dd>layout · trace · fit</dd>
              <dt>S · P · R</dt>
              <dd>what-if · path · route from selected</dd>
              <dt>Enter</dt>
              <dd>teach me the selected idea</dd>
            </dl>
          </div>
        )}
      </div>

      {/* What's happening on the map right now. */}
      <div className="map-banners">
        {lift && !grow && (
          <div className="banner banner-lift" role="status">
            <Sunrise size={15} />
            <p>
              The shadow on <strong>{name(lift.rootId)}</strong> has lifted.
              {lift.reach.size > 0 &&
                ` ${lift.reach.size} ${lift.reach.size === 1 ? "idea that rests on it is" : "ideas that rest on it are"} out of its shade.`}
            </p>
            <button type="button" className="icon-btn" onClick={onLiftSeen} aria-label="Dismiss">
              <X size={14} />
            </button>
          </div>
        )}
        {routeFrom && !route && (
          <div className="banner">
            <Route size={15} />
            <p>
              Routing from <strong>{name(routeFrom)}</strong>. Click any idea to see how they connect.
            </p>
            <button type="button" className="icon-btn" onClick={() => setRouteFrom(null)} aria-label="Cancel route">
              <X size={14} />
            </button>
          </div>
        )}
        {routeMiss && (
          <div className="banner">
            <Route size={15} />
            <p>{routeMiss}</p>
            <button type="button" className="icon-btn" onClick={() => setRouteMiss(null)} aria-label="Dismiss">
              <X size={14} />
            </button>
          </div>
        )}
        {route && (
          <div className="banner banner-route">
            <Route size={15} />
            <ol className="route-steps">
              {route.map((id, i) => (
                <li key={id}>
                  <button type="button" onClick={() => select(id, false)}>
                    <b>{i + 1}</b>
                    {name(id)}
                  </button>
                </li>
              ))}
            </ol>
            <button type="button" className="icon-btn" onClick={() => setRoute(null)} aria-label="Clear route">
              <X size={14} />
            </button>
          </div>
        )}
        {sim && (
          <div className="banner banner-sim">
            <FlaskConical size={15} />
            <p>
              If you mastered <strong>{name(sim.id)}</strong>,{" "}
              {sim.newlyReady.length > 0 ? (
                <>
                  {sim.newlyReady.length} {sim.newlyReady.length === 1 ? "idea becomes" : "ideas become"} ready to learn:{" "}
                  {sim.newlyReady.map((id, i) => (
                    <React.Fragment key={id}>
                      {i > 0 && ", "}
                      <button type="button" className="link-btn" onClick={() => select(id, false)}>
                        {name(id)}
                      </button>
                    </React.Fragment>
                  ))}
                  .
                </>
              ) : (
                <>nothing new opens yet: what it leads to still rests on other ideas.</>
              )}{" "}
              Its light reaches {sim.ripple.size} {sim.ripple.size === 1 ? "idea" : "ideas"} downstream.
            </p>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!canTeach}
              onClick={() => onTeach(sim.id, name(sim.id))}
            >
              Teach me it
            </button>
            <button type="button" className="icon-btn" onClick={() => setSim(null)} aria-label="End what-if">
              <X size={14} />
            </button>
          </div>
        )}
      </div>

      <div className="map-dock" ref={dockRef}>
        {grow && (
          <GrowBar
            growth={growth}
            at={grow.at}
            playing={grow.playing}
            onSeek={(at) => setGrow((g) => g && { ...g, at })}
            onPlay={(playing) => setGrow((g) => g && { ...g, playing })}
            onClose={() => setGrow(null)}
          />
        )}
        {demo && !grow && (
          <DemoNote
            phone={phone}
            onFirst={demo.onFirst}
            onDrawings={demo.onDrawings}
            onClose={demo.onClose}
            onMixUp={
              worst
                ? () => {
                    setSelected(worst.root_concept_id);
                    sky.current?.flyTo(worst.root_concept_id, false);
                  }
                : undefined
            }
          />
        )}
        {maya && !grow && (
          <div className="maya" role="note">
            <p>
              <strong>This is Maya's sky.</strong> She's a made-up learner.
            </p>
            <button type="button" className="btn-ghost-sm" onClick={maya.onTour}>
              Show me around
            </button>
            <button type="button" className="btn btn-sm" onClick={maya.onMine}>
              Make my own
            </button>
            <button type="button" className="rail-icon" onClick={maya.onClose} aria-label="Close this message" title="Close">
              <X size={14} strokeWidth={1.6} />
            </button>
          </div>
        )}
        {/* One thing at a time: her mix-up is open beside the map already. */}
        {showDock && !grow && !maya && !demo && (
          <div className="notices">
            {resume && (
              <div className="notice is-resume">
                <button type="button" className="notice-what" onClick={resume.onOpen}>
                  <span className="notice-mark" aria-hidden="true" />
                  <span>{resume.waiting ? `A question is waiting in ${resume.title}` : `You were on ${resume.title}`}</span>
                </button>
                <button type="button" className="btn btn-sm" onClick={resume.onOpen}>
                  Carry on
                </button>
              </div>
            )}
            {worst && (
              <div className="notice is-shadow">
                <button
                  type="button"
                  className="notice-what"
                  onClick={() => {
                    setLens("shadows");
                    setSelected(worst.root_concept_id);
                    sky.current?.flyTo(worst.root_concept_id, false);
                  }}
                >
                  <span className="notice-mark" aria-hidden="true" />
                  <span>Mix-up on {worst.root_concept_name}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!canTeach}
                  onClick={() =>
                    onSend(
                      `Help me fix my misconception about ${worst.root_concept_name} (\`${worst.root_concept_id}\`): "${worst.statement}"`
                    )
                  }
                >
                  Clear it up
                </button>
              </div>
            )}
            {due.length > 0 && (
              <div className="notice is-due">
                <button
                  type="button"
                  className="notice-what"
                  title={some(due.map((c) => c.name))}
                  onClick={() => setLens("review")}
                >
                  <span className="notice-mark" aria-hidden="true" />
                  <span>
                    {due.length} {due.length === 1 ? "idea is" : "ideas are"} fading
                  </span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    onReview ? onReview() : onSend(`Quiz me on what's fading: ${due.slice(0, 5).map((c) => c.name).join(", ")}.`)
                  }
                >
                  Review
                </button>
              </div>
            )}
          </div>
        )}
        {!grow && (
          <Composer
            placeholder="What do you want to understand?"
            onSend={onSend}
            busy={busy}
            disabled={!canTeach}
            disabledHint="The demo tutor is off. Choose Demo to turn it back on."
            large
          />
        )}
      </div>

      {sharing && (
        <ShareSky
          graph={shown}
          growth={growth}
          subject={subject ? (SUBJECTS.find((s) => s.id === subject)?.label ?? null) : null}
          onClose={() => setSharing(false)}
          onStudy={
            onStudy &&
            (() => {
              setSharing(false);
              onStudy();
            })
          }
        />
      )}

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={
            menu.id
              ? [
                  {
                    label: `Teach me ${name(menu.id)}`,
                    Icon: GraduationCap,
                    disabled: !canTeach,
                    run: () => onTeach(menu.id!, name(menu.id!)),
                    hint: "Enter",
                  },
                  { label: "Fly here", Icon: Crosshair, run: () => sky.current?.flyTo(menu.id!, true), hint: "Space" },
                  { label: "Show the path to it", Icon: Waypoints, run: () => onShowPath(menu.id!), hint: "P" },
                  { label: "What if I mastered it?", Icon: FlaskConical, run: () => runSim(menu.id!), hint: "S" },
                  { label: "Route from here…", Icon: Route, run: () => setRouteFrom(menu.id!), hint: "R" },
                  ...(layout === "constellation"
                    ? [
                        sky.current?.isPinned(menu.id)
                          ? { label: "Unpin", Icon: PinOff, run: () => sky.current?.setPinned(menu.id!, false) }
                          : { label: "Pin in place", Icon: Pin, run: () => sky.current?.setPinned(menu.id!, true) },
                      ]
                    : []),
                ]
              : [
                  { label: "Fit the map", Icon: Maximize2, run: () => sky.current?.fit(), hint: "F" },
                  {
                    label: `Next layout: ${LAYOUTS[(layoutIndex + 1) % LAYOUTS.length].label}`,
                    Icon: LAYOUTS[(layoutIndex + 1) % LAYOUTS.length].Icon,
                    run: () => setLayout(LAYOUTS[(layoutIndex + 1) % LAYOUTS.length].id),
                    hint: "L",
                  },
                  ...(layout === "constellation"
                    ? [{ label: "Unpin everything", Icon: PinOff, run: () => sky.current?.unpinAll() }]
                    : []),
                ]
          }
        />
      )}

      {selected && analysis.byId.has(selected) && (
        <Inspector
          conceptId={selected}
          analysis={analysis}
          onClose={() => setSelected(null)}
          onSelect={(id) => {
            setSelected(id);
            sky.current?.flyTo(id, false);
          }}
          onShowPath={onShowPath}
          onTeach={onTeach}
          onSimulate={runSim}
          onRouteFrom={(id) => setRouteFrom(id)}
          simulating={sim?.id === selected}
          canTeach={canTeach}
          onRemove={onRemoveIdea}
          similar={similarOpen}
        />
      )}
    </section>
  );
};

/** A bar that fills with light, 0 to 1. */
const Meter: React.FC<{ value: number }> = ({ value }) => (
  <span className="meter" style={{ ["--v" as string]: value }} aria-hidden="true">
    <i />
  </span>
);

/** The first few names, and how many more. */
const some = (names: string[]) => names.slice(0, 6).join(", ") + (names.length > 6 ? ` and ${names.length - 6} more` : "");

interface MenuItem {
  label: string;
  Icon: typeof Sun;
  run: () => void;
  hint?: string;
  disabled?: boolean;
}

const ContextMenu: React.FC<{ x: number; y: number; items: MenuItem[]; onClose: () => void }> = ({
  x,
  y,
  items,
  onClose,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener("pointerdown", away, true);
    ref.current?.querySelector("button")?.focus();
    return () => window.removeEventListener("pointerdown", away, true);
  }, [onClose]);
  return (
    <div ref={ref} className="ctx-menu" style={{ left: x, top: y }} role="menu">
      {items.map(({ label, Icon, run, hint, disabled }) => (
        <button
          key={label}
          type="button"
          role="menuitem"
          disabled={disabled}
          onClick={() => {
            onClose();
            run();
          }}
        >
          <Icon size={14} />
          <span>{label}</span>
          {hint && <kbd>{hint}</kbd>}
        </button>
      ))}
    </div>
  );
};
