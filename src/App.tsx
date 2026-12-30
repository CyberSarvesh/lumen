import { BookOpen, FilePlus, FileText, Flame, FolderInput, NotebookPen, Orbit, Package, PackageOpen, Palette, Play, Plus, Puzzle, Settings, Shapes, Share2, Sparkles, Users } from "lucide-react";
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { allManifests, componentById, titlesOf } from "@components/index";
import type { PendingComponentAction } from "@components/types";
import { canReplay, growthOf } from "./lib/growth";
import { api, isTauriRuntime, onTauriEvent } from "./lib/tauri";
import type {
  StartState,
  ApiKeyStatus,
  AssessorOutcome,
  CheckCardData,
  FullGraphResponse,
  LearningPathResponse,
  MasteryPoint,
  NotebookPage,
  QueryTrace,
  StartupRecall,
  TutorTurn,
  VaultNote,
  VaultSuggestion,
  VaultRequest,
  ExplainOutcome,
} from "./types/lumen";
import { Rail, type View } from "./components/Rail";
import { PluginRooms, type Picked } from "./components/PluginRooms";
import { usePlugins } from "./components/usePlugins";
import { PLUGIN_ICONS } from "./components/pluginIcons";
import { MapView } from "./components/MapView";
import type { SettingsSection } from "./components/SettingsModal";
import { normalizeCheckCard } from "./lib/checkCard";
import { TitleBar } from "./components/TitleBar";
import type { PaletteAction } from "./components/CommandPalette";
import type { CheckAnswer } from "./components/CheckCard";
import { demoLesson } from "./lib/demoLesson";
import { clearPreviewHistory, recordPreviewPoint } from "./lib/history";
import { explainDelta, scoreExplanation } from "./lib/explain";
import { addLearnerConcept, removeLearnerConcept, saveAdded } from "./lib/growMap";
import { noteExcerpt, noteFor } from "./lib/keep";
import { currentPack, setCurrentPack, type PackId } from "./lib/demoPacks";
import { PreviewMenu } from "./components/PreviewMenu";
import { demoCheckFeedback, demoReply, playDemoReply, type DemoReply } from "./lib/demoTutor";

const DEMO_TUTOR_KEY = "lumen.demoTutor";
/** Set when the made-up learner is chosen, until the learner has read whose map it is. */
const MAYA_KEY = "lumen.maya";
const DEMO_NOTE_KEY = "lumen.demoNote";
const STUCK_KEY = "lumen.stuckOn";
import type { ReviewRating } from "./components/ReviewMode";

// The map is the front door; the other rooms (and KaTeX, which only they use)
// load the first time you walk into them.
const LessonView = lazy(() => import("./components/LessonView").then((m) => ({ default: m.LessonView })));
const NotesView = lazy(() => import("./components/NotesView").then((m) => ({ default: m.NotesView })));
const VaultView = lazy(() => import("./components/VaultView").then((m) => ({ default: m.VaultView })));
const OpenPack = lazy(() => import("./components/OpenPack").then((m) => ({ default: m.OpenPack })));
const StudyTogether = lazy(() => import("./components/StudyTogether").then((m) => ({ default: m.StudyTogether })));
const AddPlugin = lazy(() => import("./components/AddPlugin").then((m) => ({ default: m.AddPlugin })));
const MakePack = lazy(() => import("./components/MakePack").then((m) => ({ default: m.MakePack })));
const FindSky = lazy(() => import("./components/FindSky").then((m) => ({ default: m.FindSky })));
const ReviewMode = lazy(() => import("./components/ReviewMode").then((m) => ({ default: m.ReviewMode })));
/** A link to the page of drawings, which reads the rest of it (lib/gallery.ts). */
const isDrawingLink = (hash: string) => /^#draw(\/|$)/.test(hash);
const Gallery = later(() => import("./components/Gallery").then((m) => m.Gallery));
const SettingsModal = later(() => import("./components/SettingsModal").then((m) => m.SettingsModal));
const CommandPalette = later(() => import("./components/CommandPalette").then((m) => m.CommandPalette));
const WelcomeTour = later(() => import("./components/WelcomeTour").then((m) => m.WelcomeTour));
const StartChooser = later(() => import("./components/StartChooser").then((m) => m.StartChooser));
const BringNotes = later(() => import("./components/BringNotes").then((m) => m.BringNotes));
const MapDocument = later(() => import("./components/MapDocument").then((m) => m.MapDocument));
import { darkSky, forgetDemo } from "./lib/demo";
import { blocking, loadMySky, saveMySky, setLiveMixUps, skyOf, withMixUps } from "./lib/mixUps";
import { mixUpsIn, type Level, type Placed } from "./lib/placement";
import { applyTheme, CUSTOM_KEY, LAUNCH_KEY, modeOf, savedChoice, THEMES, themeOf, type Choice } from "./lib/themes";
import { lessonName, lessonTitle } from "./lib/lessonTitle";
import { leftOff, type LeftOff } from "./lib/leftOff";
import { lastShadow } from "./lib/lift";
import { forTutor, ideaOnMap, inWritten, lessonAskedFor, lessonById, pastIt, reply as replyTo, verdictOn, withIdeas, type Say, type WrittenLesson } from "./lib/written";
import { heaviestMixup } from "./lib/starts";
import type { MisconceptionNode } from "./types/lumen";
import { explainTutorError } from "./lib/tutorError";
import { replayActions } from "./lib/replay";
import type { LessonSummary } from "./lib/tauri";
import { TOURED_KEY } from "./lib/toured";
import { RedrawingContext } from "./lib/redrawing";
import { later } from "./lib/later";


/**
 * Run a state change as a View Transition where the webview supports it, so
 * moving between rooms cross-fades instead of cutting. Falls back to a plain update.
 */
function withTransition(update: () => void, kind: "view" | "theme" = "view") {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!doc.startViewTransition || reduce) {
    update();
    return;
  }
  document.documentElement.dataset.vt = kind;
  const t = doc.startViewTransition(() => flushSync(update)) as { finished?: Promise<void> };
  t.finished?.finally(() => delete document.documentElement.dataset.vt);
}

/** The size and weight of the icons in the Ctrl+K list. */
const ICON = { size: 16, strokeWidth: 1.6 };

const LESSON_KEY = "lumen.lesson";
/** Broken drawings sent back per reply; each one is a request to the model. */
const MAX_REDRAWS = 3;

/** The screen's copy of the last lesson, if any. */
function readSavedLesson(): { sessionId: string; turns: TutorTurn[]; anchors: Record<string, string>; focusId: string | null; path?: LearningPathResponse | null } | null {
  try {
    const raw = localStorage.getItem(LESSON_KEY);
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v.sessionId === "string" && Array.isArray(v.turns) ? { anchors: {}, focusId: null, ...v } : null;
  } catch {
    return null;
  }
}

export const App: React.FC = () => {
  const desktop = isTauriRuntime();
  const [view, setViewRaw] = useState<View>("map");
  const viewRef = useRef<View>("map");
  viewRef.current = view;
  const setView = useCallback((v: View) => {
    if (v === viewRef.current) return;
    withTransition(() => setViewRaw(v));
  }, []);
  const plugins = usePlugins();
  const openRoom = plugins.running.find((p) => p.room && view === `plugin:${p.id}`) ?? null;
  // Its room goes when a plugin is paused or removed.
  useEffect(() => {
    if (view.startsWith("plugin:") && !openRoom) setViewRaw("map");
  }, [view, openRoom]);
  const [addingPlugin, setAddingPlugin] = useState(false);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [showPalette, setShowPalette] = useState(false);
  const [settingsStart, setSettingsStart] = useState<SettingsSection>();
  const [mapShow, setMapShow] = useState<"grow" | "share" | null>(null);
  const [mapSelect, setMapSelect] = useState<{ id: string; n: number } | null>(null);
  // Put on before the first render: the map canvas reads its colours from the
  // CSS variables on mount, and an effect here would run after the child's.
  const [choice, setChoice] = useState<Choice>(() => {
    const saved = savedChoice();
    applyTheme(saved);
    return saved;
  });
  const theme = modeOf(themeOf(choice));
  const [graph, setGraph] = useState<FullGraphResponse | null>(null);
  const [history, setHistory] = useState<MasteryPoint[]>([]);
  const [recall, setRecall] = useState<StartupRecall | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [path, setPath] = useState<LearningPathResponse | null>(null);
  const [mapPath, setMapPath] = useState(false); // draw the path on the map only when asked
  const [focusId, setFocusId] = useState<string | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  /** The idea whose last mix-up was just cleared: the map shows its shadow going, the same way. */
  const [lifted, setLifted] = useState<{ id: string; n: number } | null>(null);
  // A flash plays when the map shows it (now, or on your next visit), once:
  // leaving the map clears it, so it doesn't replay every time you come back.
  const lastView = useRef(view);
  useEffect(() => {
    if (lastView.current === "map" && view !== "map") {
      setFlashId(null);
      setLifted(null);
    }
    lastView.current = view;
  }, [view]);
  const [notes, setNotes] = useState<NotebookPage[]>([]);
  const [vault, setVault] = useState<VaultNote[]>([]);
  const [suggestions, setSuggestions] = useState<VaultSuggestion[]>([]);
  const [notesTab, setNotesTab] = useState<"vault" | "sessions">(
    () => (localStorage.getItem("lumen.notesTab") as "vault" | "sessions") ?? "vault"
  );
  const [anchors, setAnchors] = useState<Record<string, string>>({});
  // The lesson's id on the desktop; the screen's copy of the lesson is kept under it.
  const [lessonId, setLessonId] = useState<string | null>(null);
  const [lessons, setLessons] = useState<LessonSummary[]>([]);
  /** The lesson from last time, offered on the map until you go to a lesson. */
  const [resume, setResume] = useState<LeftOff | null>(null);
  useEffect(() => {
    if (view === "lesson") setResume(null);
  }, [view]);
  // A queue: the tutor sends several actions in a row, sometimes before the
  // instrument has loaded, and each one has to reach it.
  const [actions, setActions] = useState<PendingComponentAction[]>([]);
  const actionHandled = useCallback((id: string) => setActions((q) => q.filter((a) => a.id !== id)), []);
  const [turns, setTurns] = useState<TutorTurn[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [apiKeyStatus, setApiKeyStatus] = useState<ApiKeyStatus>({
    configured: false,
    provider: "gemini",
    model: "gemini-3.5-flash",
    providers: [],
  });
  const [showSettings, setShowSettings] = useState(false);
  const [showReview, setShowReview] = useState(false);
  // Desktop: how the learner began (null until read), and the "Start over" dialog.
  const [startState, setStartState] = useState<StartState | null>(desktop ? null : "sample");
  const [startingOver, setStartingOver] = useState(false);
  /** "Find my starting sky": every idea, dark, while its questions are asked. */
  const [findingSky, setFindingSky] = useState<{ graph: FullGraphResponse; quick: boolean } | null>(null);
  const askAbout = useCallback((quick: boolean) => void darkSky().then((graph) => setFindingSky({ graph, quick }), (e) => console.error("Could not begin:", e)), []);
  const findSky = useCallback(() => askAbout(false), [askAbout]);
  const firstStar = useCallback(() => askAbout(true), [askAbout]);
  /** "See what it can draw". In the browser a link can open it: #draw/molecule/water. */
  const [drawings, setDrawings] = useState<string | null>(() => (!desktop && isDrawingLink(window.location.hash) ? window.location.hash : null));
  const showDrawings = useCallback(() => setDrawings("#draw"), []);
  const closeDrawings = useCallback(() => {
    if (!desktop) window.history.replaceState(null, "", window.location.pathname + window.location.search);
    setDrawings(null);
  }, [desktop]);
  useEffect(() => {
    if (desktop) return;
    const onHash = () => isDrawingLink(window.location.hash) && setDrawings(window.location.hash);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [desktop]);
  const [theirs, setTheirs] = useState<boolean | null>(null);
  useEffect(() => {
    if (!startingOver) return setTheirs(null);
    // If that can't be told, ask anyway.
    api.holdsTheirWork().then(setTheirs, () => setTheirs(true));
  }, [startingOver]);
  const [bringingNotes, setBringingNotes] = useState(false);
  /** Reading a document onto this map, or onto a new one. */
  const [mappingDocument, setMappingDocument] = useState<"add" | "fresh" | null>(null);
  const [openingPack, setOpeningPack] = useState<"add" | "fresh" | null>(null);
  const [makingPack, setMakingPack] = useState(false);
  const [studying, setStudying] = useState(false);
  // In the app you ask for the tour. The browser preview has no start screen, so it opens with it.
  const [showTour, setShowTour] = useState(false);
  // The browser demo says what it is until it is told to stop.
  const [demoNote, setDemoNote] = useState(() => !desktop && localStorage.getItem(DEMO_NOTE_KEY) !== "off");
  const [maya, setMaya] = useState(() => localStorage.getItem(MAYA_KEY) !== null);
  const showMaya = useCallback((on: boolean) => {
    if (on) localStorage.setItem(MAYA_KEY, "1");
    else localStorage.removeItem(MAYA_KEY);
    setMaya(on);
  }, []);
  /** What they said they were stuck on, before there was a model to teach it. Kept, since fetching a key can take a while. */
  const [stuckOn, setStuckOnRaw] = useState<string | null>(() => localStorage.getItem(STUCK_KEY));
  const setStuckOn = useCallback((text: string | null) => {
    if (text) localStorage.setItem(STUCK_KEY, text);
    else localStorage.removeItem(STUCK_KEY);
    setStuckOnRaw(text);
  }, []);
  const focusRef = useRef<string | null>(null);
  // Browser preview only: which demo dataset is loaded, and a generation number
  // that remounts the rooms when it changes so nothing from the old data lingers.
  const [pack, setPack] = useState<PackId>(() => currentPack().id);
  const [dataGen, setDataGen] = useState(0);
  // For plugins: a new map is not news, and a lesson beginning is.
  const [swapping, setSwapping] = useState(false);
  const [lessonsBegun, setLessonsBegun] = useState(0);
  // Browser preview only: the scripted demo tutor answers in the lesson (on unless turned off).
  const [demoTutor, setDemoTutor] = useState(() => !desktop && localStorage.getItem(DEMO_TUTOR_KEY) !== "off");
  const stopDemo = useRef<(() => void) | null>(null);
  /** Whether anything can teach here: the real tutor, or in the preview the demo one. */
  const canTeach = desktop || demoTutor;
  const graphRef = useRef<FullGraphResponse | null>(null);
  graphRef.current = graph;

  const chooseTheme = useCallback((next: Choice, origin?: { x: number; y: number }) => {
    const root = document.documentElement;
    root.style.setProperty("--vt-x", `${origin?.x ?? window.innerWidth / 2}px`);
    root.style.setProperty("--vt-y", `${origin?.y ?? window.innerHeight / 2}px`);
    const apply = () => {
      // Now, not after render, so canvases redraw before the transition's snapshot.
      applyTheme(next);
      setChoice(next);
    };
    // Dragging in a colour picker changes the same theme many times a second.
    if (next.id === root.getAttribute("data-palette")?.split("-")[0]) apply();
    else withTransition(apply, "theme");
  }, []);

  // Keyboard: Ctrl+K finds an idea or note, Ctrl+N starts a note, Ctrl+1/2/3
  // moves between rooms (Ctrl+E, read/edit, lives in the vault).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === ",") {
        e.preventDefault();
        setShowSettings((s) => !s);
      } else if (k === "k") {
        e.preventDefault();
        setShowPalette((s) => !s);
      } else if (k === "n" && !e.shiftKey) {
        // A new vault note, from anywhere.
        e.preventDefault();
        setVaultRequest({ kind: "new", n: Date.now() });
        setNotesTab("vault");
        setView("notes");
      } else if (k === "1" || k === "2" || k === "3") {
        e.preventDefault();
        setView(k === "1" ? "map" : k === "2" ? "lesson" : "notes");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setView]);
  const turnsRef = useRef<TutorTurn[]>([]);
  turnsRef.current = turns;
  /** The latest reply, until it has ended and its drawings have been checked. */
  const [unchecked, setUnchecked] = useState<{ id: string; saved: boolean } | null>(null);
  const [redrawing, setRedrawing] = useState<ReadonlySet<string>>(new Set());
  const streamingRef = useRef(false);
  streamingRef.current = isStreaming;
  const lessonIdRef = useRef<string | null>(null);
  lessonIdRef.current = lessonId;

  /** Put a saved lesson page back on screen. */
  const showLesson = useCallback((saved: NonNullable<ReturnType<typeof readSavedLesson>>) => {
    setTurns(saved.turns.map((t) => ({ ...t, streaming: false } as TutorTurn)));
    setAnchors(saved.anchors ?? {});
    if (saved.focusId) setFocusId(saved.focusId);
    if (saved.path) setPath(saved.path);
    setActions(replayActions(saved.turns, saved.anchors ?? {}));
  }, []);

  useEffect(() => {
    focusRef.current = focusId;
  }, [focusId]);

  const refreshGraph = useCallback(async () => {
    try {
      const [g, r, h] = await Promise.all([
        api.getFullGraph(null),
        api.getStartupRecall(),
        api.getMasteryHistory(null).catch(() => [] as MasteryPoint[]),
      ]);
      setGraph(g);
      setRecall(r);
      setHistory(h);
    } catch (err) {
      setLoadError(String(err));
    }
  }, []);

  // Ideas fade by the (UTC) day, so a window left open overnight catches up when used.
  useEffect(() => {
    let day = new Date().toISOString().slice(0, 10);
    const onFocus = () => {
      const now = new Date().toISOString().slice(0, 10);
      if (now === day) return;
      day = now;
      refreshGraph();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refreshGraph]);

  const refreshNotes = useCallback(async () => {
    try {
      setNotes(await api.listNotes());
    } catch (err) {
      console.error("Failed to load notes:", err);
    }
  }, [desktop]);

  const refreshVault = useCallback(async () => {
    try {
      const [v, sg] = await Promise.all([api.listVaultNotes(), api.listVaultSuggestions()]);
      setVault(v);
      setSuggestions(sg);
    } catch (err) {
      console.error("Failed to load the vault:", err);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem("lumen.notesTab", notesTab);
  }, [notesTab]);

  /** Browser preview: load the current dataset pack into every room. */
  const startPreview = useCallback(async () => {
    await refreshGraph();
    refreshVault();
    refreshNotes();
    const p = currentPack();
    if (p.sampleLesson) {
      // Show a sample lesson so the design can be judged with content.
      const lesson = demoLesson();
      setTurns(lesson.turns);
      setAnchors(lesson.anchors);
      setFocusId(lesson.focusId);
      api.getLearningPath(lesson.pathTargetId).then(setPath).catch(() => {});
    } else if (p.focus) {
      setFocusId(p.focus);
      api.getLearningPath(p.focus).then(setPath).catch(() => {});
    }
  }, [refreshGraph, refreshNotes, refreshVault]);

  /** Browser preview: forget everything on screen from the old data, then load `next`. */
  const switchPack = useCallback(
    (next: PackId) => {
      stopDemo.current?.();
      setCurrentPack(next);
      clearPreviewHistory();
      setPack(next);
      setGraph(null);
      setRecall(null);
      setHistory([]);
      setLoadError(null);
      setPath(null);
      setMapPath(false);
      setFocusId(null);
      setFlashId(null);
      setMapSelect(null);
      setTurns([]);
      setAnchors({});
      setActions([]);
      setIsStreaming(false);
      setNotes([]);
      setVault([]);
      setSuggestions([]);
      setDataGen((n) => n + 1);
      void startPreview();
    },
    [startPreview]
  );

  /**
   * Browser preview: an empty map, and nothing the preview saved in this browser
   * (every `lumen.` key) except the theme and the welcome-tour flag. The menu asks first.
   */
  const startBlank = useCallback(() => {
    const keep = new Set(["lumen.theme", CUSTOM_KEY, LAUNCH_KEY, TOURED_KEY]);
    for (const k of Object.keys(localStorage)) if (k.startsWith("lumen.") && !keep.has(k)) localStorage.removeItem(k);
    setNotesTab("vault");
    setDemoTutor(true);
    switchPack("blank");
  }, [switchPack]);

  // Your own sky in the demo is kept as it changes.
  useEffect(() => {
    if (desktop || pack !== "mine" || !graph?.concepts.length) return;
    saveMySky(skyOf(graph));
    // The next time it is read, it is this one.
    forgetDemo();
  }, [desktop, pack, graph]);

  // Startup: read the learner's graph (from Relate, or the demo snapshot in a browser).
  useEffect(() => {
    (async () => {
      if (!desktop) {
        await startPreview();
        return;
      }
      await refreshGraph();
      refreshVault();
      try {
        setStartState(await api.getStartState());
        await api.registerComponents(allManifests);
        const [pages, keyStat] = await Promise.all([api.listNotes(), api.getApiKeyStatus()]);
        setNotes(pages);
        setApiKeyStatus(keyStat);
        // Pick the lesson up where it was left.
        const lesson = await api.getLesson();
        const kept = readSavedLesson();
        // A copy kept by the screen alone, from before lessons were saved to disk.
        const old = kept && kept.sessionId === lesson.session_id && lesson.messages > 0 ? kept : null;
        const saved = (lesson.screen ?? old ?? lesson.rebuilt) as ReturnType<typeof readSavedLesson>;
        if (saved?.turns) showLesson(saved);
        setLessonId(lesson.session_id);
        const list = await api.listLessons();
        setLessons(list);
        if (saved?.turns && viewRef.current !== "lesson") {
          setResume(leftOff(saved.turns, list.find((l) => l.session_id === lesson.session_id)?.title || lessonName(saved.turns, undefined, [], titlesOf(saved.anchors ?? {}))));
        }
      } catch (err) {
        console.error("Startup failed:", err);
      }
    })();
  }, [desktop, refreshGraph, refreshNotes, refreshVault, startPreview]);

  // Save the lesson on screen beside the tutor's conversation (desktop only).
  useEffect(() => {
    if (!desktop || !lessonId || isStreaming || turns.length === 0) return;
    api
      .saveLesson(lessonId, lessonName(turns, focus?.name ?? path?.target_name, graph?.concepts ?? [], titlesOf(anchors)), { sessionId: lessonId, turns, anchors, focusId, path })
      .then(() => api.listLessons())
      .then(setLessons)
      .catch((err) => console.error("Could not save the lesson:", err));
  }, [desktop, lessonId, turns, anchors, focusId, path, isStreaming]);

  /** An empty lesson page. */
  const clearLesson = useCallback(() => {
    setTurns([]);
    setAnchors({});
    setActions([]);
    setIsStreaming(false);
    setPath(null);
    setMapPath(false);
    setResume(null);
    localStorage.removeItem(LESSON_KEY);
  }, []);

  /** A fresh lesson, with a tutor that starts clean. The old one stays in the list. */
  const newLesson = useCallback(async () => {
    stopDemo.current?.();
    if (desktop) {
      const l = await api.newLesson();
      setLessonId(l.session_id);
    }
    clearLesson();
    setFocusId(null);
  }, [desktop, clearLesson]);

  /** What "New lesson" does from anywhere: go to an empty page, ready to type. */
  const startLesson = useCallback(async () => {
    if (streamingRef.current) return setView("lesson");
    setView("lesson");
    // Already empty: nothing to leave behind, so don't open another.
    if (turnsRef.current.length === 0) {
      clearLesson();
      setFocusId(null);
    } else {
      await newLesson();
    }
    window.setTimeout(() => document.querySelector<HTMLTextAreaElement>(".lesson-composer textarea")?.focus(), 60);
  }, [setView, clearLesson, newLesson]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !e.shiftKey || e.altKey || e.key.toLowerCase() !== "l") return;
      if (document.querySelector(".modal-backdrop")) return;
      e.preventDefault();
      void startLesson();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [startLesson]);

  const openLesson = useCallback(
    async (id: string) => {
      setView("lesson");
      if (streamingRef.current || id === lessonIdRef.current) return;
      const l = await api.openLesson(id);
      const saved = (l.screen ?? l.rebuilt) as ReturnType<typeof readSavedLesson>;
      clearLesson();
      setFocusId(null);
      if (saved?.turns) showLesson(saved);
      setLessonId(l.session_id);
    },
    [setView, clearLesson, showLesson]
  );

  const deleteLesson = useCallback(
    async (id: string) => {
      if (streamingRef.current) return;
      await api.deleteLesson(id);
      if (id === lessonIdRef.current) await newLesson();
      setLessons(await api.listLessons());
    },
    [newLesson]
  );

  /** Begin (or begin again) as a blank or sample learner: nothing of the old map lingers. */
  const begin = useCallback(
    async (kind: "blank" | "sample", start = () => api.startLearner(kind)) => {
      setSwapping(true);
      try {
        const g = await start();
        await newLesson();
        setFocusId(null);
        setGraph(g);
      } finally {
        setSwapping(false);
      }
      setStartState(kind);
      setStartingOver(false);
      setStuckOn(null);
      showMaya(kind === "sample");
      setView("map");
      await api.registerComponents(allManifests);
      refreshGraph();
      refreshVault();
      refreshNotes();
    },
    [newLesson, refreshGraph, refreshVault, refreshNotes, setView, showMaya]
  );

  /** Maya's sky, opened at the idea she has wrong: the point of Lumen in one look. */
  const lookAround = useCallback(async () => {
    await begin("sample");
    const stuck = heaviestMixup(await api.getStartupRecall().catch(() => null));
    if (stuck) setMapSelect({ id: stuck.root_concept_id, n: Date.now() });
  }, [begin]);

  /** Make the map the answers lit. */
  const beginFrom = useCallback(
    async (levels: Level[], so: Placed[]) => {
      if (desktop) {
        await begin("blank", () =>
          api.startFromAnswers(
            levels,
            so.map(({ question: q, said, sure }) => ({
              concept_id: q.idea,
              prompt: q.prompt,
              kind: "mcq",
              options: q.options,
              expected_answer: q.answer,
              answer_given: said ?? "I'm not sure yet",
              // A guess doesn't show what someone believes.
              misconception_hint: sure ? q.mixUp : undefined,
              misconception_answer: sure ? q.trap : undefined,
              confidence: said === null ? undefined : sure ? 0.85 : 0.25,
              unsure: said === null,
            }))
          )
        );
      } else {
        const now = new Date().toISOString();
        saveMySky({
          levels: Object.fromEntries(levels.map((l) => [l.id, l.mastery])),
          mixUps: mixUpsIn(so).map((q) => ({ id: `mix-${q.idea}`, concept_id: q.idea, concept_name: "", statement: q.mixUp!, first_seen: now, resolved: false })),
        });
        forgetDemo();
        switchPack("mine");
        setView("map");
      }
      setFindingSky(null);
    },
    [desktop, begin, switchPack, setView]
  );

  /**
   * Put an instrument into the lesson at the latest tutor turn (or a new block).
   * When the tutor is using it, it comes down to the reply being written; when
   * the learner asks for it, the page goes to wherever it already is.
   */
  const anchorInstrument = useCallback((componentId: string, byTutor = false) => {
    setAnchors((prev) => {
      const latest = [...turnsRef.current].reverse().find((t) => t.role === "assistant");
      if (prev[componentId]) {
        if (byTutor && latest) {
          return prev[componentId] === latest.id ? prev : { ...prev, [componentId]: latest.id };
        }
        requestAnimationFrame(() =>
          document
            .getElementById(`instrument-${componentId}`)
            ?.scrollIntoView({ behavior: "smooth", block: "center" })
        );
        return prev;
      }
      if (latest) return { ...prev, [componentId]: latest.id };
      const id = `bench-${componentId}-${Date.now()}`;
      setTurns((ts) => [
        ...ts,
        { id, role: "assistant", text: "", tools: [], timestamp: new Date().toISOString() },
      ]);
      return { ...prev, [componentId]: id };
    });
  }, []);

  // Live events from the Rust backend.
  useEffect(() => {
    const subs: Promise<() => void>[] = [];
    const patchLast = (fn: (t: TutorTurn) => TutorTurn, role: TutorTurn["role"] | null = "assistant") =>
      setTurns((prev) => {
        const copy = [...prev];
        const last = copy[copy.length - 1];
        if (last && (role === null || last.role === role)) copy[copy.length - 1] = fn(last);
        return copy;
      });

    subs.push(onTauriEvent<{ text: string }>("agent:delta", ({ text }) => patchLast((t) => ({ ...t, text: t.text + text }))));
    subs.push(
      onTauriEvent<{ id: string; name: string; input: Record<string, unknown>; category: "graph" | "component" | "workspace" | "assessor" }>(
        "agent:tool_start",
        (ev) =>
          patchLast((t) => ({
            ...t,
            // What it writes after a step is a new paragraph, not the end of the last sentence.
            text: t.text && !t.text.endsWith("\n\n") ? `${t.text}\n\n` : t.text,
            tools: [...t.tools, { id: ev.id, name: ev.name, category: ev.category, input: ev.input, done: false }],
          }))
      )
    );
    subs.push(
      onTauriEvent<{ id: string; output: unknown; is_error: boolean; queries?: QueryTrace[] }>("agent:tool_result", (ev) =>
        patchLast((t) => ({
          ...t,
          tools: t.tools.map((x) =>
            x.id === ev.id ? { ...x, output: ev.output, queries: ev.queries ?? [], isError: ev.is_error, done: true } : x
          ),
        }))
      )
    );
    subs.push(
      onTauriEvent<{ component_id: string; action: string; args: Record<string, unknown> }>("agent:component_action", (ev) => {
        if (!componentById[ev.component_id]) return;
        anchorInstrument(ev.component_id, true);
        setView("lesson");
        const next = {
          id: `${Date.now()}-${Math.random()}`,
          componentId: ev.component_id,
          action: ev.action,
          args: ev.args,
          timestamp: Date.now(),
        };
        setActions((q) => [...q, next]);
      })
    );
    // A connected AI app showing something: a block of its own after the lesson
    // so far, or the reply being written if there is one.
    subs.push(
      onTauriEvent<{ app: string; component_id: string; action?: string; args?: Record<string, unknown> }>("outside:instrument", (ev) => {
        if (!componentById[ev.component_id]) return;
        const id = `outside-${Date.now()}-${Math.random()}`;
        const last = turnsRef.current[turnsRef.current.length - 1];
        if (streamingRef.current) {
          anchorInstrument(ev.component_id, true);
        } else {
          const turnId = last?.via === ev.app ? last.id : id;
          const chip = {
            id,
            name: ev.action ? `${ev.component_id}__${ev.action}` : "open_component",
            category: "component" as const,
            input: ev.args ?? {},
            done: true,
          };
          const add = (ts: TutorTurn[]): TutorTurn[] =>
            ts.some((t) => t.id === turnId)
              ? ts.map((t) => (t.id === turnId ? { ...t, tools: [...t.tools, chip] } : t))
              : [...ts, { id: turnId, role: "assistant", text: "", tools: [chip], timestamp: new Date().toISOString(), via: ev.app }];
          // Several can arrive before the next render; each must see the last.
          turnsRef.current = add(turnsRef.current);
          setTurns(add);
          setAnchors((prev) => ({ ...prev, [ev.component_id]: turnId }));
        }
        // Not out from under someone writing a note.
        if (!document.querySelector(".vault-editor:focus-within")) setView("lesson");
        if (ev.action) {
          const next = { id, componentId: ev.component_id, action: ev.action, args: ev.args ?? {}, timestamp: Date.now(), via: ev.app };
          setActions((q) => [...q, next]);
        }
      })
    );
    subs.push(
      onTauriEvent<{ action: string; component_id?: string; layout?: string }>("agent:workspace_action", (ev) => {
        if (ev.action === "open" && ev.component_id) {
          anchorInstrument(ev.component_id, true);
          setView("lesson");
        } else if (ev.action === "close" && ev.component_id) {
          setActions((q) => q.filter((a) => a.componentId !== ev.component_id));
          setAnchors((prev) => {
            const { [ev.component_id!]: _, ...rest } = prev;
            return rest;
          });
        } else if (ev.action === "layout") {
          setView(ev.layout === "graph" ? "map" : "lesson");
        }
      })
    );
    subs.push(
      onTauriEvent<CheckCardData>("agent:check_question", (raw) => {
        const card = normalizeCheckCard(raw);
        if (card) patchLast((t) => ({ ...t, checkCard: card }));
        else console.warn("[Lumen] The tutor sent a quiz card with no question; skipped it.", raw);
      })
    );
    subs.push(
      onTauriEvent<LearningPathResponse>("graph:learning_path", (p) => {
        setPath(p);
        setFocusId((f) => f ?? p.target_id);
      })
    );
    subs.push(
      onTauriEvent<{ reason: string; concept_id?: string; misconception_id?: string }>("graph:updated", (ev) => {
        const cleared = ev.reason === "misconception_resolved" ? ev.concept_id : undefined;
        if (cleared && lastShadow(graphRef.current?.misconceptions ?? [], ev.misconception_id ?? "", cleared)) {
          setLifted({ id: cleared, n: Date.now() });
          patchLast((t) => ({ ...t, lifted: cleared }));
        }
        if (ev.concept_id) setFlashId(ev.concept_id);
        refreshGraph();
      })
    );
    subs.push(onTauriEvent<AssessorOutcome>("agent:assessor_event", (o) => patchLast((t) => ({ ...t, assessorNote: o }), null)));
    subs.push(onTauriEvent("notes:updated", () => refreshNotes()));
    subs.push(onTauriEvent("vault:updated", () => refreshVault()));
    subs.push(onTauriEvent("vault:suggestion", () => refreshVault()));
    subs.push(onTauriEvent("agent:done", () => setIsStreaming(false)));
    subs.push(
      onTauriEvent<{ error: string }>("agent:error", ({ error }) => {
        setIsStreaming(false);
        setTurns((prev) => {
          const { say, settings, again, raw } = explainTutorError(error);
          // If it had begun to act on the map, asking again could do it twice.
          const acted = prev.at(-1)?.role === "assistant" && prev.at(-1)!.tools.length > 0;
          return [
            ...prev,
            { id: `err-${Date.now()}`, role: "system", text: say, tools: [], timestamp: new Date().toISOString(), problem: { settings, again: again && !acted, raw } },
          ];
        });
      })
    );
    return () => subs.forEach((p) => p.then((off) => off()));
  }, [anchorInstrument, refreshGraph, refreshNotes, refreshVault]);

  /** Browser preview: stream a demo-tutor reply into a new assistant turn. */
  const playDemo = useCallback((reply: DemoReply) => {
    stopDemo.current?.();
    const id = `demo-a-${Date.now()}`;
    const patch = (fn: (t: TutorTurn) => TutorTurn) => setTurns((prev) => prev.map((t) => (t.id === id ? fn(t) : t)));
    setTurns((prev) => [...prev, { id, role: "assistant", text: "", tools: [], timestamp: new Date().toISOString(), demo: true }]);
    setIsStreaming(true);
    if (reply.focusId && reply.focusId !== focusRef.current) {
      setFocusId(reply.focusId);
      api.getLearningPath(reply.focusId).then(setPath).catch(() => {});
    }
    stopDemo.current = playDemoReply(reply, {
      tool: (chip) => patch((t) => ({ ...t, tools: [...t.tools, chip] })),
      toolDone: (tid) => patch((t) => ({ ...t, tools: t.tools.map((x) => (x.id === tid ? { ...x, output: { demo: true }, done: true } : x)) })),
      delta: (d) => patch((t) => ({ ...t, text: t.text + d })),
      check: (card) => patch((t) => ({ ...t, checkCard: card })),
      done: () => {
        stopDemo.current = null;
        setIsStreaming(false);
      },
    });
  }, []);

  /** A part of a ready-made lesson, streamed in like a reply: what is said and shown, then the question, if this part asks one. */
  const sayWritten = useCallback((l: WrittenLesson, step: number, says: Say[], opts: { answered?: boolean; lifted?: string } = {}) => {
    stopDemo.current?.();
    const idea = ideaOnMap(l, graphRef.current);
    if (!idea) return;
    const id = `written-${Date.now()}`;
    const ask = opts.answered ? undefined : l.steps[step]?.ask;
    const shows = says.flatMap((s) => s.show ?? []);
    const text = says.map((s) => s.text).join("\n\n");
    const tools = shows.map((s, i) => ({ id: `${id}-${i}`, name: `${s.on}__${s.action}`, category: "component" as const, input: s.args ?? {}, done: true }));
    const patch = (fn: (t: TutorTurn) => TutorTurn) => setTurns((prev) => prev.map((t) => (t.id === id ? fn(t) : t)));
    setTurns((prev) => [
      ...prev,
      { id, role: "assistant", text: "", tools, timestamp: new Date().toISOString(), written: { lesson: l.id, step, answered: opts.answered }, lifted: opts.lifted },
    ]);
    if (shows.length > 0) {
      setAnchors((prev) => ({ ...prev, ...Object.fromEntries(shows.map((s) => [s.on, id])) }));
      setActions((q) => [
        ...q,
        ...shows.map((s, i) => ({ id: `${id}-${i}`, componentId: s.on, action: s.action, args: s.args ?? {}, timestamp: Date.now() + i })),
      ]);
    }
    setIsStreaming(true);
    stopDemo.current = playDemoReply(
      {
        text,
        tools: [],
        checkCard: ask && {
          id: `${id}-q`,
          concept_id: idea.id,
          kind: ask.kind,
          prompt: ask.prompt,
          options: ask.options,
          expected_answer: ask.answer,
          misconception_hint: ask.trap && l.mixUp,
          misconception_answer: ask.trap,
        },
      },
      {
        tool: () => {},
        toolDone: () => {},
        delta: (d) => patch((t) => ({ ...t, text: t.text + d })),
        check: (card) => patch((t) => ({ ...t, checkCard: card })),
        done: () => {
          stopDemo.current = null;
          setIsStreaming(false);
        },
      }
    );
  }, []);

  /** Begin a ready-made lesson, or go back to it if it is the one on the page. */
  const startWritten = useCallback(
    async (id: string) => {
      const l = lessonById(id);
      const here = inWritten(turnsRef.current);
      setView("lesson");
      if (!l || streamingRef.current || !graphRef.current || (here?.lesson.id === id && !here.done)) return;
      if (turnsRef.current.length > 0) await newLesson();
      let g = graphRef.current;
      if (!ideaOnMap(l, g)) {
        if (desktop) {
          await api.addProposedIdeas(l.ideas.map((i) => ({ ...i, rests_on: i.rests_on ?? [], on_map: null })));
          g = await api.getFullGraph(null);
        } else {
          g = withIdeas(g, l);
          saveAdded(g);
        }
        graphRef.current = g;
        setGraph(g);
      }
      const idea = ideaOnMap(l, g)!;
      setFocusId(idea.id);
      api.getLearningPath(idea.id).then(setPath).catch(() => {});
      setLessonsBegun((n) => n + 1);
      sayWritten(l, 0, [l.steps[0]]);
    },
    [desktop, newLesson, sayWritten, setView]
  );

  /** The demo's map, with these mix-ups on it. */
  const putMixUps = useCallback((change: (all: MisconceptionNode[]) => MisconceptionNode[]) => {
    const g = graphRef.current;
    if (!g) return;
    const next = withMixUps(g, change(g.misconceptions));
    setLiveMixUps(next.misconceptions);
    setGraph((now) => now && withMixUps(now, next.misconceptions));
    setRecall((r) => r && { ...r, unresolved_misconceptions: blocking(next) });
  }, []);

  /** What a ready-made lesson says to an answer, and the end after the last one. */
  const answerWritten = useCallback(
    async (l: WrittenLesson, step: number, card: CheckCardData, a: CheckAnswer) => {
      // They have gone to another lesson since.
      if (!turnsRef.current.some((t) => t.checkCard?.id === card.id)) return;
      const verdict = verdictOn(l, step, a.answer, a.unsure);
      const said = replyTo(l, step, verdict);
      if (step + 1 < l.steps.length) return sayWritten(l, step, [said], { answered: true });
      const answered = turnsRef.current.map((t) => (t.checkCard?.id === card.id ? { ...t, checkCard: { ...t.checkCard, answered: true, correct: verdict === "right" } } : t));
      const all = graphRef.current?.misconceptions ?? [];
      const theirs = pastIt(l, answered) ? all.filter((m) => !m.resolved && m.concept_id === card.concept_id && m.statement === l.mixUp) : [];
      const ids = new Set(theirs.map((m) => m.id));
      const lifts = theirs.length > 0 && !all.some((m) => !m.resolved && m.concept_id === card.concept_id && !ids.has(m.id));
      sayWritten(l, l.steps.length, [said, { text: l.end }], { lifted: lifts ? card.concept_id : undefined });
      if (desktop) {
        for (const m of theirs) await api.clearMixUp(m.id, `Answered the last two questions of the lesson "${l.title}" right`).catch((e) => console.error("Could not clear the mix-up:", e));
      } else if (ids.size > 0) {
        putMixUps((was) => was.map((m) => (ids.has(m.id) ? { ...m, resolved: true } : m)));
        if (lifts) setLifted({ id: card.concept_id, n: Date.now() });
      }
    },
    [desktop, sayWritten, putMixUps]
  );

  const lastSent = useRef<{ text: string; shown?: string } | null>(null);
  const send = useCallback(
    /** `fresh`: asked from outside the lesson (the map, a review), so it gets a lesson of its own.
     *  `stay`: keep the current room (e.g. asking about a vault note from the vault).
     *  `shown`: what your bubble says, when the tutor needs more than you typed. */
    async (text: string, opts?: { stay?: boolean; shown?: string; fresh?: boolean }) => {
      // With no model to teach it, a lesson written for it will.
      const ready = !(desktop && apiKeyStatus.configured) && !opts?.stay && lessonAskedFor(text);
      if (ready) return startWritten(ready.id);
      // An idea's id goes to the tutor, but is not something the learner said.
      const said = opts?.shown ?? text.replace(/ ?\(`[^`]*`\)/g, "");
      const begins = opts?.fresh || turnsRef.current.length === 0;
      lastSent.current = { text, shown: opts?.shown };
      if (!desktop) {
        if (!demoTutor) return;
        if (!opts?.stay) setView("lesson");
        if (begins) setLessonsBegun((n) => n + 1);
        setTurns((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", text: said, tools: [], timestamp: new Date().toISOString() }]);
        playDemo(demoReply(text, { graph: graphRef.current, focusId: focusRef.current }));
        return;
      }
      if (!apiKeyStatus.configured) {
        setShowSettings(true);
        return;
      }
      if (opts?.fresh && turnsRef.current.length > 0) {
        if (streamingRef.current) return setView("lesson");
        await newLesson();
      }
      const ahead = opts?.fresh ? "" : forTutor(turnsRef.current);
      const now = new Date().toISOString();
      const replyId = `a-${Date.now() + 1}`;
      if (!opts?.stay) setView("lesson");
      if (begins) setLessonsBegun((n) => n + 1);
      setTurns((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: "user", text: said, tools: [], timestamp: now },
        { id: replyId, role: "assistant", text: "", tools: [], timestamp: now },
      ]);
      setIsStreaming(true);
      setUnchecked({ id: replyId, saved: false });
      try {
        await api.sendTutorMessage(ahead ? `${ahead}\n${text}` : text, focusRef.current);
        setUnchecked({ id: replyId, saved: true });
      } catch (err) {
        setIsStreaming(false);
        setUnchecked(null);
        console.error(err);
      }
    },
    [desktop, apiKeyStatus.configured, demoTutor, playDemo, newLesson, startWritten]
  );

  /** Send the last message once more, in the place of the one that failed. */
  const sendAgain = useCallback(() => {
    const last = lastSent.current;
    if (!last || streamingRef.current) return;
    setTurns((prev) => prev.slice(0, prev.map((t) => t.role).lastIndexOf("user")));
    void send(last.text, { shown: last.shown });
  }, [send]);

  // The first lesson waits for a model, then starts by itself.
  useEffect(() => {
    // After a restart, not before the last lesson is back on screen.
    if (!stuckOn || !apiKeyStatus.configured || showSettings || !lessonId || startState !== "blank") return;
    setStuckOn(null);
    void send(`I'm stuck on this: ${stuckOn}`);
  }, [stuckOn, apiKeyStatus.configured, showSettings, lessonId, startState, setStuckOn, send]);

  // A finished reply's broken drawings go back to the model, once each, and the
  // corrected ones take their place. Waits for both the last words on screen
  // and the saved conversation, which arrive separately.
  useEffect(() => {
    const id = lessonIdRef.current;
    if (!unchecked?.saved || isStreaming || !id) return;
    setUnchecked(null);
    const text = turnsRef.current.find((t) => t.id === unchecked.id)?.text ?? "";
    if (!text.includes("```")) return;
    void (async () => {
      // The rules for every drawing are a good part of the code: fetched only now.
      const { failedDrawings, replacementFor, swapDrawing } = await import("./lib/fences");
      const failed = failedDrawings(text).slice(0, MAX_REDRAWS);
      setRedrawing(new Set(failed.map((f) => f.body)));
      for (const f of failed) {
        try {
          const after = replacementFor(f, await api.redrawDrawing(f.body, f.error));
          if (after) {
            setTurns((ts) => ts.map((t) => (t.id === unchecked.id ? { ...t, text: swapDrawing(t.text, f.body, after) } : t)));
            await api.swapDrawing(id, f.body, after);
          }
        } catch (err) {
          console.error("Could not redraw:", err);
        }
        setRedrawing((s) => new Set([...s].filter((b) => b !== f.body)));
      }
    })();
  }, [unchecked, isStreaming]);

  /** Teach an idea picked off the map: back to its lesson if it has one, else a new one. */
  const teach = useCallback(
    async (conceptId: string, name: string) => {
      const asked = `Teach me ${name} (\`${conceptId}\`).`;
      if (!(desktop && apiKeyStatus.configured) && lessonAskedFor(asked)) return send(asked);
      const had = lessons.find((l) => l.title === lessonTitle([{ id: "", role: "user", text: asked, tools: [], timestamp: "" }]));
      if (had) return openLesson(had.session_id);
      if (turnsRef.current.length > 0) {
        if (streamingRef.current) return setView("lesson");
        await newLesson();
      }
      setFocusId(conceptId);
      api.getLearningPath(conceptId).then(setPath).catch(() => {});
      send(asked);
    },
    [send, lessons, openLesson, newLesson, setView, desktop, apiKeyStatus.configured]
  );

  const gradeCheck = useCallback(
    async (card: CheckCardData, a: CheckAnswer): Promise<AssessorOutcome | null> => {
      const part = turnsRef.current.find((t) => t.checkCard?.id === card.id)?.written;
      const written = part && lessonById(part.lesson);
      // Preview: no Assessor, so grade against the answer key here and light the
      // local map, so the reward and the strip can be seen without the desktop app.
      if (!desktop) {
        await new Promise((r) => setTimeout(r, 420));
        const prev = graph?.concepts.find((c) => c.id === card.concept_id)?.mastery ?? 0;
        const graded = Boolean(card.expected_answer) && !a.unsure;
        const correct = graded && norm(a.answer) === norm(card.expected_answer!);
        const delta = !graded ? 0 : correct ? 0.08 + 0.1 * a.confidence : -(0.04 + 0.06 * a.confidence);
        const next = Math.min(1, Math.max(0, prev + delta));
        setGraph((g) =>
          g ? { ...g, concepts: g.concepts.map((c) => (c.id === card.concept_id ? { ...c, mastery: next } : c)) } : g
        );
        if (graded) setFlashId(card.concept_id);
        if (graded) {
          recordPreviewPoint({
            concept_id: card.concept_id,
            mastery: next,
            delta: next - prev,
            source: "check",
            evidence: `${correct ? "Correct" : "Incorrect"} check: ${a.answer}`,
          });
          setHistory((h) => [...h, { concept_id: card.concept_id, mastery: next, delta: next - prev, at: new Date().toISOString(), source: "check", evidence: a.answer }]);
        }
        const mixedUp = graded && !correct && !!card.misconception_answer && norm(a.answer) === norm(card.misconception_answer);
        if (written) {
          // The app's Assessor would put this on the map.
          const open = graph?.misconceptions.some((m) => !m.resolved && m.concept_id === card.concept_id && m.statement === written.mixUp);
          if (mixedUp && !open) {
            putMixUps((was) => [
              ...was,
              { id: `mix-${Date.now()}`, concept_id: card.concept_id, concept_name: written.ideaName, statement: written.mixUp, first_seen: new Date().toISOString(), resolved: false },
            ]);
          }
          window.setTimeout(() => void answerWritten(written, part.step, card, a), 900);
        } else if (demoTutor) {
          // The demo tutor answers the check the way the real one would after the Assessor.
          const after = graph ? { ...graph, concepts: graph.concepts.map((c) => (c.id === card.concept_id ? { ...c, mastery: next } : c)) } : null;
          window.setTimeout(
            () => playDemo(demoCheckFeedback(card, { correct, unsure: a.unsure }, { graph: after, focusId: focusRef.current })),
            900
          );
        }
        return {
          concept_id: card.concept_id,
          graded,
          correct,
          mastery_delta: next - prev,
          new_mastery: next,
          check_id: `preview-${Date.now()}`,
          misconception_recorded: mixedUp ? "preview" : null,
          transaction_mode: "preview",
        };
      }
      // Grading happens in the Rust Assessor; the UI only shows its verdict.
      let outcome: AssessorOutcome | null = null;
      try {
        outcome = await api.submitCheckAnswer({
          concept_id: card.concept_id,
          prompt: card.prompt,
          kind: card.kind,
          options: card.options,
          expected_answer: card.expected_answer,
          answer_given: a.answer,
          misconception_hint: card.misconception_hint,
          misconception_answer: card.misconception_answer,
          confidence: a.unsure ? undefined : a.confidence,
          reasoning: a.reasoning || undefined,
          unsure: a.unsure,
        });
      } catch (err) {
        console.error("Assessor submission failed:", err);
      }
      // The Assessor already wrote the new mastery; show it everywhere now rather
      // than waiting for the tutor's turn to end, then reload to pick up anything
      // it touched downstream.
      if (outcome) {
        const o = outcome;
        setGraph((g) =>
          g ? { ...g, concepts: g.concepts.map((c) => (c.id === o.concept_id ? { ...c, mastery: o.new_mastery } : c)) } : g
        );
        refreshGraph();
      }
      if (written) {
        window.setTimeout(() => void answerWritten(written, part.step, card, a), 900);
        return outcome;
      }
      // Tell the tutor exactly what the Assessor already wrote, so it doesn't record it twice.
      const mastery = outcome ? `${Math.round(outcome.new_mastery * 100)}%` : "";
      const verdict = !outcome
        ? "the Assessor could not record it, so nothing was saved in Relate"
        : a.unsure
          ? `I said I'm not sure yet; the Assessor logged it and mastery is now ${mastery}`
          : !outcome.graded
            ? `not auto-graded: the Check is logged but mastery is unchanged at ${mastery}; please judge it yourself`
            : outcome.correct
              ? `Assessor marked correct and already updated mastery to ${mastery}`
              : `Assessor marked incorrect and already updated mastery to ${mastery}${
                  outcome.misconception_recorded ? ` and recorded misconception \`${outcome.misconception_recorded}\`` : ", with no mix-up recorded"
                }`;
      const sure = a.unsure ? "" : ` I was ${Math.round(a.confidence * 100)}% sure.`;
      const why = a.reasoning.trim() ? ` My reasoning: "${a.reasoning.trim()}"` : "";
      void send(`My answer to the check on \`${card.concept_id}\`: "${a.answer}" (${verdict}).${sure}${why}`, {
        shown: `${a.unsure ? "I'm not sure yet." : `My answer: ${a.answer}.${sure}`}${a.reasoning.trim() ? `\n\n“${a.reasoning.trim()}”` : ""}`,
      });
      return outcome;
    },
    [send, desktop, graph, refreshGraph, demoTutor, playDemo, answerWritten, putMixUps]
  );

  // Record the verdict on the turn itself, so the lesson knows which checks are
  // done (the next one takes the keyboard; a passed one can end the lesson).
  const submitCheck = useCallback(
    async (card: CheckCardData, a: CheckAnswer): Promise<AssessorOutcome | null> => {
      const outcome = await gradeCheck(card, a);
      setTurns((ts) =>
        ts.map((t) =>
          t.checkCard?.id === card.id
            ? {
                ...t,
                checkCard: { ...t.checkCard, answered: true, correct: Boolean(outcome?.graded && outcome.correct), mixedUp: Boolean(outcome?.misconception_recorded), answerGiven: a.answer },
              }
            : t
        )
      );
      return outcome;
    },
    [gradeCheck]
  );

  const openOnMap = useCallback(
    (id: string) => {
      setMapSelect({ id, n: Date.now() });
      setView("map");
    },
    [setView]
  );

  // Open a vault note from elsewhere (the lesson's Keep card). The vault mounts
  // fresh when its view opens and reads the open note from storage.
  // Requests to the vault from elsewhere (the palette, the Keep card, Ctrl+N):
  // stored for a vault that mounts fresh, and passed in for one already open.
  const [vaultRequest, setVaultRequest] = useState<VaultRequest | null>(null);
  const openNote = useCallback(
    (path: string) => {
      localStorage.setItem("lumen.vaultOpen", path);
      setVaultRequest({ kind: "open", path, n: Date.now() });
      setNotesTab("vault");
      setView("notes");
    },
    [setView]
  );

  // Explain it back: graded on the backend against the note's key points. The
  // preview grades with the same rubric (lib/explain.ts) and lights its local map.
  const explainNote = useCallback(
    async (note: VaultNote, text: string): Promise<ExplainOutcome> => {
      if (!desktop) {
        const cid = note.concept;
        if (!cid) throw new Error("Link this note to an idea on your map first, so there is something to light up.");
        const r = scoreExplanation(note.body, text, note.title);
        const delta = explainDelta(r.score);
        const prev = graph?.concepts.find((c) => c.id === cid)?.mastery ?? 0;
        const next = Math.min(1, Math.max(0, prev + delta));
        setGraph((g) => (g ? { ...g, concepts: g.concepts.map((c) => (c.id === cid ? { ...c, mastery: next } : c)) } : g));
        const point = {
          concept_id: cid,
          mastery: next,
          delta: next - prev,
          source: "explain",
          evidence: `Explained ${note.title} from memory: covered ${r.covered.length} of ${r.covered.length + r.missed.length} key points`,
        };
        recordPreviewPoint(point);
        setHistory((h) => [...h, { ...point, at: new Date().toISOString() }]);
        return {
          concept_id: cid,
          score: r.score,
          covered: r.covered,
          missed: r.missed,
          too_short: r.tooShort,
          mastery_delta: next - prev,
          new_mastery: next,
          check_id: `preview-${Date.now()}`,
        };
      }
      const out = await api.explainVaultNote(note.path, text);
      setGraph((g) =>
        g ? { ...g, concepts: g.concepts.map((c) => (c.id === out.concept_id ? { ...c, mastery: out.new_mastery } : c)) } : g
      );
      refreshGraph();
      return out;
    },
    [desktop, graph, refreshGraph]
  );

  // Notes grow the map: add an idea a note links to. Returns the new idea's id.
  const addIdeaFromNote = useCallback(
    async (name: string, subject: string, restsOn: string[]): Promise<string> => {
      const before = new Set((graph?.concepts ?? []).map((c) => c.id));
      let next: FullGraphResponse;
      if (desktop) {
        next = await api.addConceptFromNote(name, subject, restsOn);
      } else {
        if (!graph) throw new Error("The map isn't loaded yet");
        next = addLearnerConcept(graph, name, subject, restsOn);
        saveAdded(next);
      }
      setGraph(next);
      return next.concepts.find((c) => !before.has(c.id))?.id ?? "";
    },
    [desktop, graph]
  );

  // Take an idea you added back off the map (only yours, only if nothing rests on it).
  const removeIdea = useCallback(
    async (id: string): Promise<void> => {
      let next: FullGraphResponse;
      if (desktop) {
        next = await api.removeLearnerConcept(id);
      } else {
        if (!graph) throw new Error("The map isn't loaded yet");
        next = removeLearnerConcept(graph, id);
        saveAdded(next);
      }
      setGraph(next);
    },
    [desktop, graph]
  );

  // Review: self-assessed recall, recorded through the Assessor like any check.
  const reviewGrade = useCallback(
    async (c: { id: string; name: string; mastery: number }, r: ReviewRating): Promise<number | null> => {
      if (!desktop) {
        const delta = r === "Got it" ? 0.08 : r === "Shaky" ? -0.02 : -0.08;
        const next = Math.min(1, Math.max(0, c.mastery + delta));
        setGraph((g) =>
          g
            ? {
                ...g,
                concepts: g.concepts.map((x) =>
                  x.id === c.id ? { ...x, mastery: next, due_for_review: r !== "Got it" } : x
                ),
              }
            : g
        );
        const point = { concept_id: c.id, mastery: next, delta: next - c.mastery, source: "review", evidence: `Self-review: ${r}` };
        recordPreviewPoint(point);
        setHistory((h) => [...h, { ...point, at: new Date().toISOString() }]);
        return next;
      }
      try {
        // "review" is graded gently by the Assessor and never becomes a misconception.
        const out = await api.submitCheckAnswer({
          concept_id: c.id,
          prompt: `Self-review: what is ${c.name}, and why does it matter?`,
          kind: "review",
          options: ["Forgot", "Shaky", "Got it"],
          expected_answer: "Got it",
          answer_given: r,
          confidence: r === "Got it" ? 0.8 : r === "Shaky" ? 0.45 : 0.2,
          unsure: false,
        });
        refreshGraph();
        return out.new_mastery;
      } catch (err) {
        console.error("Review grade failed:", err);
        return null;
      }
    },
    [desktop, refreshGraph]
  );

  const reviewCues = useCallback(
    (id: string) => {
      if (!graph) return [];
      const name = new Map(graph.concepts.map((c) => [c.id, c.name]));
      return graph.edges
        .filter((e) => e.edge_type === "PREREQUISITE_OF" && e.target === id)
        .map((e) => name.get(e.source) ?? e.source);
    },
    [graph]
  );

  const focus = useMemo(
    () => graph?.concepts.find((c) => c.id === (focusId ?? path?.target_id)) ?? null,
    [graph, focusId, path]
  );

  /** Needs a model to read it: without one, that comes first. */
  const mapDocument = useCallback(
    (onto: "add" | "fresh") => (apiKeyStatus.configured ? setMappingDocument(onto) : setShowSettings(true)),
    [apiKeyStatus.configured]
  );

  const hasMap = !!graph?.concepts.length;
  const canGrow = useMemo(() => !!graph && canReplay(growthOf(graph.concepts, history)), [graph, history]);
  const paletteActions: PaletteAction[] = useMemo(
    () => [
      { id: "new-lesson", group: "Do", icon: <Plus {...ICON} />, label: "New lesson", hint: "Ctrl+Shift+L", run: () => void startLesson() },
      {
        id: "new-note",
        group: "Do",
        icon: <FilePlus {...ICON} />,
        label: "New note",
        hint: "Ctrl+N",
        run: () => {
          setVaultRequest({ kind: "new", n: Date.now() });
          setNotesTab("vault");
          setView("notes");
        },
      },
      { id: "drawings", group: "Do", icon: <Shapes {...ICON} />, label: "See what Lumen can draw", run: showDrawings },
      { id: "review", group: "Do", icon: <Flame {...ICON} />, label: "Review what's fading", run: () => setShowReview(true) },
      ...(hasMap
        ? (canGrow ? (["grow", "share"] as const) : (["share"] as const)).map((what) => ({
            id: what,
            group: "Do",
            icon: what === "grow" ? <Play {...ICON} /> : <Share2 {...ICON} />,
            label: what === "grow" ? "Watch your map grow" : "Share a picture of your map",
            run: () => {
              setView("map");
              setMapShow(what);
            },
          }))
        : []),
      ...(desktop
        ? [{ id: "bring-notes", group: "Do", icon: <FolderInput {...ICON} />, label: "Bring your notes from a folder", run: () => setBringingNotes(true) },
            { id: "map-document", group: "Do", icon: <FileText {...ICON} />, label: "Map a syllabus or PDF", run: () => mapDocument("add") },
            { id: "open-pack", group: "Do", icon: <PackageOpen {...ICON} />, label: "Add a map pack", run: () => setOpeningPack("add") },
            ...(hasMap ? [{ id: "make-pack", group: "Do" as const, icon: <Package {...ICON} />, label: "Make a map pack to share", run: () => setMakingPack(true) }] : []),
            { id: "study-together", group: "Do", icon: <Users {...ICON} />, label: "Study together: compare maps with a friend", run: () => setStudying(true) }]
        : []),
      { id: "go-map", group: "Go to", icon: <Orbit {...ICON} />, label: "Your map", hint: "Ctrl+1", run: () => setView("map") },
      { id: "go-lesson", group: "Go to", icon: <BookOpen {...ICON} />, label: "The lesson", hint: "Ctrl+2", run: () => setView("lesson") },
      { id: "go-notes", group: "Go to", icon: <NotebookPen {...ICON} />, label: "Your notes", hint: "Ctrl+3", run: () => setView("notes") },
      {
        id: "themes",
        group: "Go to",
        icon: <Palette {...ICON} />,
        label: "Themes",
        run: () => {
          setSettingsStart("appearance");
          setShowSettings(true);
        },
      },
      {
        id: "settings",
        group: "Go to",
        icon: <Settings {...ICON} />,
        label: desktop ? "Settings: model, API key, data" : "Settings",
        run: () => setShowSettings(true),
      },
      {
        id: "tour",
        group: "Go to",
        icon: <Sparkles {...ICON} />,
        label: "The welcome tour",
        run: () => {
          setView("map");
          window.setTimeout(() => setShowTour(true), 450);
        },
      },
      ...(plugins.supported
        ? [{ id: "add-plugin", group: "Do", icon: <Puzzle {...ICON} />, label: "Add a plugin", quiet: true, run: () => setAddingPlugin(true) }]
        : []),
      ...plugins.running.flatMap((p) => {
        const Icon = PLUGIN_ICONS[p.room?.icon ?? "puzzle"];
        const room = () => p.room && setView(`plugin:${p.id}`);
        return [
          ...(p.room ? [{ id: `plugin-${p.id}`, group: "Go to", icon: <Icon {...ICON} />, label: p.name, run: room }] : []),
          ...p.commands.map((c) => ({
            id: `plugin-${p.id}-${c.id}`,
            group: `From ${p.name}`,
            icon: <Icon {...ICON} />,
            label: c.name,
            run: () => {
              room();
              setPicked({ plugin: p.id, command: c.id, n: Date.now() });
            },
          })),
        ];
      }),
      ...lessons.map((l, i) => ({
        id: `lesson-${l.session_id}`,
        group: "Lessons",
        icon: <BookOpen {...ICON} />,
        label: l.title,
        quiet: i > 2,
        run: () => void openLesson(l.session_id),
      })),
      ...THEMES.map((t) => ({
        id: `theme-${t.id}`,
        group: "Themes",
        icon: <i className="palette-swatch" style={{ background: `linear-gradient(120deg, ${t.base} 50%, ${t.accent} 50%)` }} />,
        label: `Theme: ${t.name}`,
        quiet: true,
        run: () => chooseTheme({ ...choice, id: t.id }),
      })),
    ],
    [choice, chooseTheme, desktop, setView, plugins.supported, plugins.running, lessons, openLesson, startLesson, hasMap, canGrow, mapDocument]
  );

  const windowTitle =
    view === "lesson" && focus
      ? `Lumen  ·  ${focus.name}`
      : view === "notes"
        ? "Lumen  ·  Notes"
        : openRoom
          ? `Lumen  ·  ${openRoom.name}`
          : "Lumen";

  return (
    <div className={`app ${desktop ? "is-desktop" : "is-preview"}`}>
      {desktop && <TitleBar title={windowTitle} />}
      <Rail
        view={view}
        onView={setView}
        onNewLesson={() => void startLesson()}
        busy={isStreaming}
        onOpenThemes={() => {
          setSettingsStart("appearance");
          setShowSettings(true);
        }}
        onOpenPalette={() => setShowPalette(true)}
        preview={!desktop}
        previewMenu={!desktop && (
            <PreviewMenu
              pack={pack}
              onPickPack={switchPack}
              onFindSky={findSky}
              onDrawings={showDrawings}
              onStartBlank={startBlank}
              demoTutor={demoTutor}
              onDemoTutor={(on) => {
                localStorage.setItem(DEMO_TUTOR_KEY, on ? "on" : "off");
                if (!on) {
                  stopDemo.current?.();
                  stopDemo.current = null;
                  setIsStreaming(false);
                }
                setDemoTutor(on);
              }}
            />
          )}
        onOpenSettings={() => setShowSettings(true)}
        keyConfigured={apiKeyStatus.configured || !desktop}
        lessonActive={isStreaming || turns.length > 0}
        plugins={plugins.running}
        waiting={suggestions.length}
      />

      <main className="stage" key={dataGen}>
        <Suspense fallback={<div className="stage-empty" aria-busy="true" />}>
        {view === "map" &&
          (graph ? (
            <MapView
              graph={graph}
              recall={recall}
              path={mapPath ? path : null}
              onShowPath={(id) =>
                api
                  .getLearningPath(id)
                  .then((p) => {
                    setPath(p);
                    setMapPath(true);
                  })
                  .catch(() => {})
              }
              onClearPath={() => setMapPath(false)}
              onTeach={teach}
              onSend={(text: string) => send(text, { fresh: true })}
              busy={isStreaming}
              flashId={lifted ? null : flashId}
              lifted={lifted}
              onLiftSeen={() => setLifted(null)}
              theme={theme}
              canTeach={canTeach}
              selectRequest={mapSelect}
              history={history}
              showRequest={mapShow}
              onStudy={desktop ? () => setStudying(true) : undefined}
              onShown={() => setMapShow(null)}
              onReview={() => setShowReview(true)}
              resume={resume ? { ...resume, onOpen: () => setView("lesson") } : undefined}
              onRemoveIdea={removeIdea}
              demo={
                demoNote && pack === "seeded"
                  ? {
                      onFirst: firstStar,
                      onDrawings: showDrawings,
                      onClose: () => {
                        localStorage.setItem(DEMO_NOTE_KEY, "off");
                        setDemoNote(false);
                      },
                    }
                  : undefined
              }
              maya={
                // Their own map may be back since she was chosen.
                maya && startState === "sample"
                  ? {
                      onMine: () => setStartingOver(true),
                      onTour: () => setShowTour(true),
                      onClose: () => showMaya(false),
                    }
                  : undefined
              }
            />
          ) : (
            <div className="stage-empty">
              <p>{loadError ? `Couldn't read your map: ${loadError}` : "Reading your map…"}</p>
            </div>
          ))}
        {view === "map" && desktop && startState === "blank" && graph?.concepts.length === 0 && (
          <p className="preview-blank-note">
            {stuckOn
              ? `Your map is empty. Choose a model in Settings, and Lumen will start on “${stuckOn}”.`
              : "Your map is empty. Ask the tutor about anything you want to learn, and the ideas will appear here."}
          </p>
        )}
        {view === "map" && !desktop && graph?.concepts.length === 0 && (
          <p className="preview-blank-note">
            A blank map: nothing here yet. Choose Demo to load a learner, or to find your own starting sky.
          </p>
        )}

        {view === "lesson" && (
          <RedrawingContext.Provider value={redrawing}>
            <LessonView
              turns={turns}
              isStreaming={isStreaming}
              uncheckedId={unchecked?.id ?? null}
              canTeach={canTeach}
              demoTutor={!desktop && demoTutor}
              hasModel={desktop && apiKeyStatus.configured}
              onReadyMade={(id) => void startWritten(id)}
              onDrawings={showDrawings}
              onShow={(shows) =>
                setActions((q) => [
                  ...q,
                  ...shows.map((s) => ({ id: `${Date.now()}-${Math.random()}`, componentId: s.on, action: s.action, args: s.args ?? {}, timestamp: Date.now(), quiet: true })),
                ])
              }
              onNextStep={() => {
                const at = inWritten(turnsRef.current);
                if (at?.next != null) sayWritten(at.lesson, at.next, [at.lesson.steps[at.next]]);
              }}
              focus={focus}
              path={path}
              concepts={graph?.concepts ?? []}
              graph={graph}
              onOpenConcept={openOnMap}
              onWatchLift={(id) => {
                setLifted({ id, n: Date.now() });
                setView("map");
              }}
              instrumentAnchors={anchors}
              pendingAction={actions[0] ?? null}
              onActionHandled={actionHandled}
              onStateChange={(id, s) => desktop && api.reportComponentState(id, s).catch(() => {})}
              onEmitEvent={(id, ev, payload) => desktop && api.reportInteractionEvent(id, ev, payload).catch(() => {})}
              onOpenInstrument={(id) => anchorInstrument(id)}
              onSend={send}
              onSendAgain={lastSent.current ? sendAgain : undefined}
              onOpenSettings={() => setShowSettings(true)}
              onSubmitCheck={submitCheck}
              vault={vault}
              canKeep={desktop && canTeach}
              onOpenNote={openNote}
              onTeachIdea={teach}
              lessons={desktop ? lessons : undefined}
              lessonId={lessonId}
              onOpenLesson={openLesson}
              onDeleteLesson={deleteLesson}
            />
          </RedrawingContext.Provider>
        )}

        {view === "notes" && notesTab === "vault" && (
          <VaultView
            notes={vault}
            suggestions={suggestions}
            concepts={graph?.concepts ?? []}
            onSave={async (path, content) => {
              const n = await api.saveVaultNote(path, content);
              setVault((v) => v.map((x) => (x.path === n.path ? n : x)));
              return n;
            }}
            onDelete={async (path) => {
              const trashed = await api.deleteVaultNote(path);
              setVault((v) => v.filter((x) => x.path !== path));
              setSuggestions((s) => s.filter((x) => x.path !== path));
              return trashed;
            }}
            onRestore={async (trashed) => {
              const n = await api.restoreVaultNote(trashed);
              await refreshVault();
              return n;
            }}
            onRename={async (path, title) => {
              const r = await api.renameVaultNote(path, title);
              await refreshVault();
              return r;
            }}
            onCreate={async (title, concept, body) => {
              const n = await api.createVaultNote(title, concept, body);
              setVault((v) => [...v, n].sort((a, b) => a.title.localeCompare(b.title)));
              return n;
            }}
            onResolve={async (id, accept) => {
              const n = await api.resolveVaultSuggestion(id, accept);
              setSuggestions((sg) => sg.filter((x) => x.id !== id));
              if (n) setVault((v) => v.map((x) => (x.path === n.path ? n : x)));
            }}
            onOpenConcept={openOnMap}
            onAsk={(text, shown) => send(text, { stay: true, shown })}
            onExplain={explainNote}
            request={vaultRequest}
            onRequestHandled={() => setVaultRequest(null)}
            onAddIdea={addIdeaFromNote}
            onRemoveIdea={removeIdea}
            canAsk={desktop}
            busy={isStreaming}
            tabs={<NotesTabs tab={notesTab} onTab={setNotesTab} pending={suggestions.length} onBring={desktop ? () => setBringingNotes(true) : undefined} />}
          />
        )}

        {view === "notes" && notesTab === "sessions" && (
          <NotesView
            tabs={<NotesTabs tab={notesTab} onTab={setNotesTab} pending={suggestions.length} onBring={desktop ? () => setBringingNotes(true) : undefined} />}
            notes={notes}
            onRefresh={refreshNotes}
            desktop={desktop}
            concepts={graph?.concepts ?? []}
            history={history}
            onOpenConcept={openOnMap}
          />
        )}
        </Suspense>
      </main>

      {/* Beside the stage, not in it, so a plugin keeps running while you are in another room. */}
      <PluginRooms running={plugins.running} open={openRoom?.id ?? null} graph={graph} picked={picked} swapping={swapping} lessons={lessonsBegun} onTrouble={plugins.setTrouble} />

      {showTour && view === "map" && graph && startState && startState !== "pending" && !startingOver && !showReview && !showSettings && (
        <WelcomeTour onDone={() => setShowTour(false)} />
      )}

      {(startState === "pending" || startingOver) && !showSettings && !mappingDocument && !openingPack && !findingSky && (
        <StartChooser
          again={startingOver}
          theirs={theirs}
          onLook={lookAround}
          onLearn={async (text) => {
            await begin("blank");
            if (!text) return;
            setStuckOn(text);
            if (!apiKeyStatus.configured) setShowSettings(true);
          }}
          onClose={() => setStartingOver(false)}
          // Their notes come first: an empty map, then the folder.
          onBringNotes={() => begin("blank").then(() => setBringingNotes(true))}
          onMapDocument={() => mapDocument("fresh")}
          hasModel={apiKeyStatus.configured}
          onOpenPack={() => setOpeningPack("fresh")}
          onFindSky={findSky}
          onFirstStar={firstStar}
          onReadyMade={async () => {
            await begin("blank");
            setView("lesson");
          }}
        />
      )}

      {drawings && <Gallery link={drawings} demo={!desktop} onClose={closeDrawings} />}

      {findingSky && (
        <Suspense fallback={null}>
          <FindSky graph={findingSky.graph} quick={findingSky.quick} replaces={!desktop && !!loadMySky()} onDone={beginFrom} onClose={() => setFindingSky(null)} />
        </Suspense>
      )}

      {openingPack && (
        <Suspense fallback={null}>
          <OpenPack
            fresh={openingPack === "fresh"}
            onFresh={() => begin("blank")}
            onClose={() => setOpeningPack(null)}
            onAdded={refreshGraph}
            onShowMap={() => {
              setOpeningPack(null);
              setView("map");
            }}
          />
        </Suspense>
      )}

      {studying && graph && (
        <Suspense fallback={null}>
          <StudyTogether
            graph={graph}
            onClose={() => setStudying(false)}
            onShowIdea={(id) => {
              setStudying(false);
              setView("map");
              setMapSelect({ id, n: Date.now() });
            }}
          />
        </Suspense>
      )}

      {addingPlugin && (
        <Suspense fallback={null}>
          <AddPlugin
            plugins={plugins}
            onClose={() => setAddingPlugin(false)}
            onOpen={(id) => {
              setAddingPlugin(false);
              setView(`plugin:${id}`);
            }}
          />
        </Suspense>
      )}

      {makingPack && graph && (
        <Suspense fallback={null}>
          <MakePack graph={graph} onClose={() => setMakingPack(false)} />
        </Suspense>
      )}

      {showReview && graph && (
        <Suspense fallback={null}>
        <ReviewMode
          concepts={graph.concepts.filter((c) => c.due_for_review)}
          onGrade={reviewGrade}
          onClose={() => setShowReview(false)}
          onQuiz={(names) => {
            setShowReview(false);
            setView("lesson");
            send(`Quiz me on what felt shaky in my review: ${names.join(", ")}.`, { fresh: true });
          }}
          canAsk={canTeach}
          cues={reviewCues}
          noteOf={(id) => {
            const c = graph.concepts.find((x) => x.id === id);
            const n = c ? noteFor(c, vault) : undefined;
            return n ? { path: n.path, title: n.title, excerpt: noteExcerpt(n.body) } : null;
          }}
          onOpenNote={(path) => {
            setShowReview(false);
            openNote(path);
          }}
        />
        </Suspense>
      )}

      {mappingDocument && (
        <MapDocument
          fresh={mappingDocument === "fresh"}
          onFresh={() => begin("blank")}
          onClose={() => setMappingDocument(null)}
          onAdded={refreshGraph}
          onShowMap={() => {
            setMappingDocument(null);
            setView("map");
          }}
        />
      )}

      {bringingNotes && (
        <BringNotes
          onClose={() => setBringingNotes(false)}
          onImported={() => {
            refreshGraph();
            refreshVault();
          }}
          onProve={async (conceptId) => {
            const note = (await api.listVaultNotes()).find((n) => n.concept === conceptId);
            setBringingNotes(false);
            if (note) openNote(note.path);
          }}
        />
      )}

      {showPalette && (
        <CommandPalette
          concepts={graph?.concepts ?? []}
          notes={vault}
          actions={paletteActions}
          onClose={() => setShowPalette(false)}
          onPickNote={openNote}
          onPickConcept={(id) => {
            setMapSelect({ id, n: Date.now() });
            setView("map");
          }}
        />
      )}

      {showSettings && (
        <SettingsModal
          desktop={desktop}
          start={settingsStart}
          choice={choice}
          onTheme={chooseTheme}
          onMapDocument={() => {
            setShowSettings(false);
            mapDocument("add");
          }}
          onOpenPack={() => {
            setShowSettings(false);
            setOpeningPack("add");
          }}
          onMakePack={
            hasMap
              ? () => {
                  setShowSettings(false);
                  setMakingPack(true);
                }
              : undefined
          }
          plugins={plugins}
          onAddPlugin={() => {
            setShowSettings(false);
            setAddingPlugin(true);
          }}
          waiting={stuckOn}
          onStudy={() => {
            setShowSettings(false);
            setStudying(true);
          }}
          onBringNotes={() => {
            setShowSettings(false);
            setBringingNotes(true);
          }}
          onStartOver={() => {
            setShowSettings(false);
            setStartingOver(true);
          }}
          onReplayTour={() => {
            setShowSettings(false);
            setView("map");
            window.setTimeout(() => setShowTour(true), 450);
          }}
          status={apiKeyStatus}
          storePath={graph?.store_path ?? "data/learner.rl"}
          onSave={async (provider, settings) => {
            await api.saveProviderSettings(provider, settings);
            setApiKeyStatus(await api.getApiKeyStatus());
          }}
          onDelete={async (provider) => {
            await api.deleteApiKey(provider);
            setApiKeyStatus(await api.getApiKeyStatus());
          }}
          onSelectProvider={async (provider) => {
            await api.setActiveProvider(provider);
            setApiKeyStatus(await api.getApiKeyStatus());
          }}
          onClose={() => {
            setShowSettings(false);
            setSettingsStart(undefined);
          }}
        />
      )}
    </div>
  );
};

export default App;

function norm(s: string) {
  return s.replace(/\s+/g, " ").trim().toLowerCase();
}

/** Ideas (the vault) or Sessions (lesson write-ups), at the top of the Notes shelf. */
const NotesTabs: React.FC<{
  tab: "vault" | "sessions";
  onTab: (t: "vault" | "sessions") => void;
  pending: number;
  /** Desktop: bring in a folder of notes. */
  onBring?: () => void;
}> = ({
  tab,
  onTab,
  pending,
  onBring,
}) => (
  <div className="notes-tabs" role="tablist" aria-label="Notes">
    <button type="button" role="tab" aria-selected={tab === "vault"} className={tab === "vault" ? "is-on" : ""} onClick={() => onTab("vault")}>
      Ideas{pending > 0 && <span className="notes-tabs-dot" title={`${pending} suggestion${pending > 1 ? "s" : ""} waiting`} />}
    </button>
    <button type="button" role="tab" aria-selected={tab === "sessions"} className={tab === "sessions" ? "is-on" : ""} onClick={() => onTab("sessions")}>
      Sessions
    </button>
    {onBring && (
      <button type="button" className="notes-bring" onClick={onBring} aria-label="Bring your notes" title="Bring your notes from a folder or Obsidian vault">
        <FolderInput size={16} strokeWidth={1.7} aria-hidden="true" />
      </button>
    )}
  </div>
);
