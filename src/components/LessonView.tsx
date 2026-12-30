import React, { Suspense, useEffect, useMemo, useRef, useState, useCallback } from "react";
import type { LessonSummary } from "../lib/tauri";
import { createPortal } from "react-dom";
import { describeAction } from "../lib/shown";
import { askingToLookUp } from "../lib/lookup";
import { LookUpAsk, LookUpSources } from "./LookUp";
import { lessonName } from "../lib/lessonTitle";
import { componentById, titlesOf } from "@components/index";
import type { PendingComponentAction } from "@components/types";
import type {
  AssessorOutcome,
  CheckCardData,
  ConceptNode,
  FullGraphResponse,
  LearningPathResponse,
  QueryTrace,
  ToolChip,
  TutorTurn,
  VaultNote,
} from "../types/lumen";
import { formatMicros, summariseQueries, tokenizeCypher } from "../lib/cypherView";
import { reportUrl } from "../lib/report";
import { api } from "../lib/tauri";
import { keepOffer, keepRequest } from "../lib/keep";
import { suggestStarts, type Start } from "../lib/starts";
import { ideaOnMap, inWritten, LESSONS, pastIt, spread, type WrittenLesson } from "../lib/written";
import { REPO } from "./DemoNote";
import { groupByDay } from "../lib/lessonDays";
import { ArrowRight, BookmarkPlus, BookOpen, Check as CheckIcon, FileText, Sunrise } from "lucide-react";
import { RichMarkdown } from "../lib/markdown";
import { MathText } from "../lib/mathText";
import { LessonInstrumentsContext } from "./EmbeddedInstrument";
import { masteryColor, masteryWord } from "../lib/light";
import { CheckCard, type CheckAnswer } from "./CheckCard";
import { Composer } from "./Composer";
import { PredictFirst } from "./PredictFirst";
import type { Show } from "../lib/written/types";
import { PathRail } from "./PathRail";
import { EgoMap, LessonStrip } from "./LessonStrip";
import { SubjectIcon } from "./SubjectIcon";
import { LIT, analyse, readyAfter, walk, type Analysis } from "../lib/graphMath";
import { CalibrationBadge } from "./CalibrationBadge";
import { ConceptLinkLayer, LiveProse, useConceptMatcher } from "./LiveProse";

interface Driven {
  id: string;
  n: number;
}

/** What the tutor last showed on each instrument, and in which reply. */
type Shown = Record<string, { turn: string; by: string; steps: string[] }>;

const CHIPS = [
  { label: "Explain it differently", text: "Explain that another way, from a different angle." },
  { label: "Give me an example", text: "Give me a concrete example of that." },
  { label: "Simpler, please", text: "That's a lot. Can you say it more simply?" },
  { label: "Quiz me", text: "Quiz me on this with a check." },
];

/** Saves the lesson as a session page (Notes, Sessions), which otherwise only happens if the tutor decides to. */
const WRAP_UP = {
  label: "Wrap up and save",
  text: "Let's wrap up here. Save a session summary of what we covered and what I still need to clear up.",
};

interface LessonViewProps {
  /** Ask the last thing again. Not there after a restart. */
  onSendAgain?: () => void;
  onOpenSettings: () => void;
  turns: TutorTurn[];
  isStreaming: boolean;
  /** The reply whose drawings may still be sent back, so none is called broken yet. */
  uncheckedId: string | null;
  canTeach: boolean;
  /** Browser preview: the scripted demo tutor is answering, not a model. */
  demoTutor?: boolean;
  /** There is an AI model to answer what the learner types. */
  hasModel: boolean;
  /** Begin a ready-made lesson. */
  onReadyMade: (id: string) => void;
  onDrawings: () => void;
  /** Do something on an instrument for the learner, without a word about it. */
  onShow: (shows: Show[]) => void;
  /** Go on to its next question. */
  onNextStep: () => void;
  focus: ConceptNode | null;
  path: LearningPathResponse | null;
  concepts: ConceptNode[];
  graph: FullGraphResponse | null;
  onOpenConcept: (id: string) => void;
  /** Go to the map and see the shadow on this idea go. */
  onWatchLift: (id: string) => void;
  instrumentAnchors: Record<string, string>;
  pendingAction: PendingComponentAction | null;
  onActionHandled: (id: string) => void;
  onStateChange: (componentId: string, state: Record<string, unknown>) => void;
  onEmitEvent: (componentId: string, event: string, payload: Record<string, unknown>) => void;
  onOpenInstrument: (componentId: string) => void;
  onSend: (text: string) => void;
  onSubmitCheck: (card: CheckCardData, answer: CheckAnswer) => Promise<AssessorOutcome | null>;
  /** The vault, so a finished lesson can offer to keep what was learned. */
  vault: VaultNote[];
  /** The tutor can write vault notes (the desktop app, with a model). */
  canKeep: boolean;
  onOpenNote: (path: string) => void;
  /** Teach an idea suggested on an empty page: its old lesson if it has one. */
  onTeachIdea: (conceptId: string, name: string) => void;
  lessons?: LessonSummary[];
  lessonId?: string | null;
  onOpenLesson?: (id: string) => void;
  onDeleteLesson?: (id: string) => void;
}

export const LessonView: React.FC<LessonViewProps> = (props) => {
  const { turns, isStreaming, canTeach, focus, path, onSend } = props;
  const endRef = useRef<HTMLDivElement>(null);
  // Starts at the current length so opening the lesson doesn't jump to the end;
  // only content that arrives while you're here scrolls into view.
  const lastLen = useRef(turns.length + (turns[turns.length - 1]?.text.length ?? 0));

  // Follow the lesson as it's written, but only when something new arrives.
  useEffect(() => {
    const last = turns[turns.length - 1];
    const len = turns.length + (last?.text.length ?? 0);
    if (len !== lastLen.current) {
      // A ready-made lesson comes a part at a time, to be read from its top, above any instrument in it.
      const part = last?.written && document.getElementById(`turn-${last.id}`);
      if (part) part.scrollIntoView({ block: "start", behavior: "smooth" });
      else endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
    }
    lastLen.current = len;
  }, [turns]);

  const title = turns.length > 0 || focus || path ? lessonName(turns, focus?.name ?? path?.target_name, props.concepts, titlesOf(props.instrumentAnchors)) : "What next?";
  const analysis = useMemo(
    () => analyse(props.graph?.concepts ?? props.concepts, props.graph?.edges ?? []),
    [props.graph, props.concepts]
  );

  /** For the instruments menu. An idea the learner added has no instrument of its own, but it has a subject. */
  const topic = useMemo(() => {
    const id = focus?.id ?? path?.target_id;
    const idea = id ? (analysis.byId.get(id) ?? focus) : null;
    return id && idea ? { id, subject: idea.subject, under: path?.target_id === id ? path.steps.map((s) => s.id) : (analysis.prereqs.get(id) ?? []) } : null;
  }, [focus, path, analysis]);

  const conceptList = useMemo(() => [...analysis.byId.values()], [analysis]);
  const matcher = useConceptMatcher(conceptList);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Point at an idea in the lesson text and the strip shows where it sits on
  // your map: the lesson and the map are one picture.
  const [pointed, setPointed] = useState<string | null>(null);
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    let t = 0;
    const at = (e: Event) => (e.target as HTMLElement | null)?.closest?.<HTMLElement>(".clink")?.dataset.id ?? null;
    const on = (e: Event) => {
      const id = at(e);
      if (!id) return;
      window.clearTimeout(t);
      setPointed(id);
    };
    const off = (e: Event) => {
      if (!at(e)) return;
      window.clearTimeout(t);
      t = window.setTimeout(() => setPointed(null), 260);
    };
    root.addEventListener("mouseover", on);
    root.addEventListener("mouseout", off);
    root.addEventListener("focusin", on);
    root.addEventListener("focusout", off);
    return () => {
      window.clearTimeout(t);
      root.removeEventListener("mouseover", on);
      root.removeEventListener("mouseout", off);
      root.removeEventListener("focusin", on);
      root.removeEventListener("focusout", off);
    };
  }, []);

  // When the tutor drives an instrument, light it up for a moment, bring it into
  // view and keep a line saying what was shown.
  const [driven, setDriven] = useState<Driven | null>(null);
  const [shown, setShown] = useState<Shown>({});
  useEffect(() => setShown({}), [props.lessonId]);
  useEffect(() => {
    const a = props.pendingAction;
    if (!a || a.replay || a.quiet) return;
    setDriven({ id: a.componentId, n: a.timestamp });
    const turn = props.instrumentAnchors[a.componentId];
    const step = describeAction(a.action, a.args);
    setShown((all) => {
      const was = all[a.componentId];
      const steps = was?.turn === turn ? was.steps : [];
      return { ...all, [a.componentId]: { turn, by: a.via ?? "Lumen", steps: steps.includes(step) ? steps : [...steps, step] } };
    });
    const frame = requestAnimationFrame(() => {
      const el = document.getElementById(`instrument-${a.componentId}`);
      // A ready-made lesson keeps the words above the instrument in view instead.
      if (!el || turns.some((t) => t.id === turn && t.written)) return;
      const r = el.getBoundingClientRect();
      if (r.top < 110 || r.top > window.innerHeight - 160) el.scrollIntoView({ block: "center", behavior: "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [props.pendingAction]);
  useEffect(() => {
    if (!driven) return;
    const t = window.setTimeout(() => setDriven(null), 2600);
    return () => window.clearTimeout(t);
  }, [driven]);

  // Each instrument is drawn once into a box of its own, and the box moves from
  // reply to reply, so what is plotted in it survives the move.
  const boxes = useRef(new Map<string, HTMLDivElement>());
  const boxFor = (id: string) => {
    let box = boxes.current.get(id);
    if (!box) {
      box = document.createElement("div");
      boxes.current.set(id, box);
    }
    return box;
  };

  const written = useMemo(() => inWritten(turns), [turns]);
  const lastPart = turns.filter((t) => t.written).at(-1)?.id;
  /** The app, with nothing to answer what they type while a ready-made lesson is on. */
  const cannotAsk = !!written && !props.hasModel && !props.demoTutor;

  // Only the newest check listens to the keyboard.
  const activeCheckTurn = useMemo(() => {
    for (let i = turns.length - 1; i >= 0; i--) if (turns[i].checkCard && !turns[i].checkCard!.answered) return turns[i].id;
    return null;
  }, [turns]);

  return (
    <div className="lesson">
      <div className="lesson-scroll" ref={scrollRef}>
        <LessonStrip
          focus={focus}
          path={path}
          analysis={analysis}
          onOpenConcept={props.onOpenConcept}
          onTeach={(name) => onSend(`Teach me ${name}.`)}
          canTeach={canTeach}
          pointed={pointed}
        >
          <CalibrationBadge />
        </LessonStrip>
        <article className="lesson-doc" aria-label="Lesson">
          <header className="lesson-head">
            <h1
              className="lesson-title"
              style={focus ? { ["--glow" as string]: masteryColor(focus.mastery) } : undefined}
            >
              {title}
            </h1>
            {focus && (
              <p className="lesson-meta">
                {Math.round(focus.mastery * 100)}% understood, {masteryWord(focus.mastery)}.
                {path && path.steps.length > 0 && (
                  <> {stepsSentence(path.steps.filter((s) => s.mastery < LIT).length)}</>
                )}
              </p>
            )}
          </header>

          {turns.length === 0 && (
            <EmptyLesson
              onSend={onSend}
              canTeach={canTeach}
              focus={focus}
              graph={props.graph}
              onTeachIdea={props.onTeachIdea}
              analysis={analysis}
              onOpenConcept={props.onOpenConcept}
              last={props.lessons?.find((l) => l.session_id !== props.lessonId)}
              onOpenLesson={props.onOpenLesson}
              onReadyMade={props.onReadyMade}
              onDrawings={props.onDrawings}
              hasModel={props.hasModel}
            />
          )}

          {turns.map((turn, i) => (
            <TurnBlock
              key={turn.id}
              turn={turn}
              live={isStreaming && i === turns.length - 1}
              newest={i === turns.length - 1}
              lastPart={turn.id === lastPart}
              activeCheck={turn.id === activeCheckTurn}
              analysis={analysis}
              matcher={matcher}
              boxFor={boxFor}
              {...props}
            />
          ))}
          {written?.done && !isStreaming && (
            <WrittenEnd lesson={written.lesson} turns={turns} graph={props.graph} hasModel={props.hasModel} demo={!!props.demoTutor} onReadyMade={props.onReadyMade} onOpenSettings={props.onOpenSettings} />
          )}
          {!isStreaming && !written && (
            <KeepCard turns={turns} focus={focus} vault={props.vault} canKeep={props.canKeep} onSend={onSend} onOpenNote={props.onOpenNote} />
          )}
          <div ref={endRef} />
        </article>
      </div>

      <div className="lesson-composer">
        <Composer
          placeholder={turns.length === 0 ? "What do you want to understand?" : "Reply, ask, or think out loud…"}
          onSend={onSend}
          busy={isStreaming}
          chips={
            written
              ? undefined
              : turns.filter((t) => t.role === "assistant" && t.text.trim()).length >= 2
              ? [...CHIPS, WRAP_UP]
              : turns.some((t) => t.role === "assistant" && t.text.trim())
                ? CHIPS
                : undefined
          }
          disabled={!canTeach || cannotAsk}
          disabledHint={cannotAsk ? "This lesson is ready-made. To ask your own questions, choose an AI model in Settings." : "The demo tutor is off. Choose Demo to turn it back on."}
          hint={
            props.demoTutor
              ? "This is a demo, so replies are scripted. In the app, a real AI tutor answers."
              : undefined
          }
        />
      </div>

      <ConceptLinkLayer
        rootRef={scrollRef}
        matcher={matcher}
        onOpen={props.onOpenConcept}
        onAsk={onSend}
        canAsk={canTeach}
      />

      {Object.keys(props.instrumentAnchors).map((id) => {
        const entry = componentById[id];
        if (!entry) return null;
        const Comp = entry.Component;
        const said = shown[id]?.turn === props.instrumentAnchors[id] ? shown[id] : null;
        return createPortal(
          <figure className={`instrument ${driven?.id === id ? "is-driven" : ""}`} id={`instrument-${id}`}>
            {said && (
              <figcaption className="instrument-shown" aria-live="polite">
                <span className="trace-dot" aria-hidden="true" />
                <span>
                  <strong>{said.by} is showing you:</strong> {said.steps.join(" · ")}
                </span>
              </figcaption>
            )}
            <Suspense fallback={<div className="instrument-loading">Opening the {entry.manifest.title}…</div>}>
              <Comp
                manifest={entry.manifest}
                pendingAction={props.pendingAction}
                onActionHandled={props.onActionHandled}
                onStateChange={props.onStateChange}
                onEmitEvent={props.onEmitEvent}
              />
            </Suspense>
            {/* Not while a ready-made lesson is asking its own question on it. */}
            {(!written || written.done) && !isStreaming && (
              <PredictFirst instrument={id} onShow={props.onShow} onAsk={props.hasModel ? onSend : undefined} />
            )}
          </figure>,
          boxFor(id),
          `${props.lessonId}-${id}`
        );
      })}

      <PathRail
        path={path}
        focusId={focus?.id ?? null}
        topic={topic}
        instrumentAnchors={props.instrumentAnchors}
        onOpenInstrument={props.onOpenInstrument}
        onTeach={(name) => onSend(`Teach me ${name}.`)}
        canTeach={canTeach}
        liveMastery={(id) => analysis.byId.get(id)?.mastery}
        lessons={props.lessons}
        lessonId={props.lessonId}
        busy={isStreaming}
        onOpenLesson={props.onOpenLesson}
        onDeleteLesson={props.onDeleteLesson}
      />
    </div>
  );
};

/** Ready for Enter, without the page jumping to it. */
const focusInPlace = (el: HTMLButtonElement | null) => el?.focus({ preventScroll: true });

/** Where a turn holds an instrument's box. */
const InstrumentSlot: React.FC<{ box: HTMLDivElement }> = ({ box }) => {
  const hold = useCallback(
    (slot: HTMLDivElement | null) => {
      slot?.appendChild(box);
    },
    [box]
  );
  return <div ref={hold} />;
};

const TurnBlock: React.FC<LessonViewProps & { turn: TutorTurn; live: boolean; newest: boolean; /** The latest part of a ready-made lesson, even after a question asked in between. */ lastPart: boolean; activeCheck: boolean; analysis: Analysis; matcher: ReturnType<typeof useConceptMatcher>; boxFor: (id: string) => HTMLDivElement }> = ({
  turn,
  live,
  newest,
  lastPart,
  activeCheck,
  analysis,
  matcher,
  canTeach,
  concepts,
  ...p
}) => {
  if (turn.role === "user") {
    return (
      <section className="aside-you">
        <p className="aside-you-head">
          You {turn.timestamp && <time dateTime={turn.timestamp}>{clock(turn.timestamp)}</time>}
        </p>
        <div className="aside-you-text">{turn.text}</div>
      </section>
    );
  }
  if (turn.role === "system") {
    return (
      <div className="lesson-error" role="alert">
        <RichMarkdown content={turn.text} />
        {turn.problem && newest && (
          <div className="lesson-error-do">
            {turn.problem.again && p.onSendAgain && (
              <button type="button" className="btn btn-sm" onClick={p.onSendAgain}>
                Try again
              </button>
            )}
            {turn.problem.settings && (
              <button type="button" className="btn btn-sm" onClick={p.onOpenSettings}>
                Open Settings
              </button>
            )}
            <details>
              <summary>Details</summary>
              <code>{turn.problem.raw.slice(0, 600)}</code>
            </details>
          </div>
        )}
      </div>
    );
  }

  const instruments = Object.entries(p.instrumentAnchors)
    .filter(([, turnId]) => turnId === turn.id)
    .map(([id]) => id);
  const inLesson = new Set(Object.keys(p.instrumentAnchors));
  // Only while it is being asked: a reopened lesson has nothing left to allow.
  const asking = live ? askingToLookUp(turn.tools) : undefined;

  return (
    <LessonInstrumentsContext.Provider value={inLesson}>
    <section className="teach" id={`turn-${turn.id}`}>
      {turn.demo && (
        <p className="demo-tag" title="A scripted reply, for the demo. In the app, a real AI tutor answers.">
          Demo tutor <span>· scripted, not a model</span>
        </p>
      )}
      {turn.via && <p className="demo-tag">From {turn.via}</p>}
      {turn.written?.step === 0 && !turn.written.answered && (
        <p className="demo-tag" title="Written in advance, and the same for everyone. Your answers still change your map.">
          Ready-made lesson <span>· no AI model</span>
        </p>
      )}
      {turn.tools.length > 0 && !turn.written && <ToolTrace tools={turn.tools} />}
      {turn.text ? (
        <LiveProse content={turn.text} matcher={matcher} writing={live || turn.id === p.uncheckedId} />
      ) : (
        live && !asking && (
          <p className="thinking">
            <span className="thinking-text">Lumen is reading your map</span>
          </p>
        )
      )}

      {asking && <LookUpAsk key={asking.id} tool={asking} />}
      {!live && <LookUpSources tools={turn.tools} />}

      {instruments.map((id) => (
        <InstrumentSlot key={id} box={p.boxFor(id)} />
      ))}

      {turn.checkCard && (
        <CheckCard
          card={turn.checkCard}
          onSubmit={p.onSubmitCheck}
          active={activeCheck}
          conceptName={nameOf(concepts, turn.checkCard.concept_id)}
          nowReady={(id, from, to) =>
            readyAfter(analysis, id, from, to).map((x) => analysis.byId.get(x)?.name ?? x)
          }
          onAsk={turn.written ? undefined : p.onSend}
          canAsk={canTeach}
        />
      )}

      {turn.assessorNote && (
        <LightChange note={turn.assessorNote} name={nameOf(concepts, turn.assessorNote.concept_id)} />
      )}

      {turn.written?.answered && lastPart && !live && (
        <button type="button" className="btn btn-primary next-step" ref={focusInPlace} onClick={p.onNextStep}>
          Next <ArrowRight size={15} aria-hidden="true" />
        </button>
      )}

      {turn.lifted && !live && analysis.byId.has(turn.lifted) && (
        <div className="keep-card is-lifted" role="status">
          <Sunrise size={16} />
          <div className="keep-text">
            <p className="keep-title">The shadow on {nameOf(concepts, turn.lifted)} has lifted</p>
            <p className="keep-sub">{shadeSentence(walk(analysis, turn.lifted, "down").size)}</p>
          </div>
          <div className="keep-actions">
            <button type="button" className="btn btn-sm btn-primary" onClick={() => p.onWatchLift(turn.lifted!)}>
              Watch it go
            </button>
          </div>
        </div>
      )}

      {!live && !turn.demo && !turn.written && (turn.text || turn.checkCard) && (
        <ReportReply text={[turn.text, turn.checkCard?.prompt, ...(turn.checkCard?.options ?? [])].filter(Boolean).join("\n\n")} />
      )}
    </section>
    </LessonInstrumentsContext.Provider>
  );
};

/** A way to tell the developer about an inappropriate or wrong AI reply. */
const ReportReply: React.FC<{ text: string }> = ({ text }) => {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <button type="button" className="report-link" onClick={() => setAsking(true)}>
        Report this reply
      </button>
    );
  return (
    <div className="report-ask" role="group" aria-label="Report this reply">
      <p>This opens a new issue on GitHub with the reply filled in. Issues are public, and nothing is posted until you do it there.</p>
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => {
          void api.openExternal(reportUrl(text));
          setAsking(false);
        }}
      >
        Open GitHub
      </button>
      <button type="button" className="btn-quiet btn-sm btn" onClick={() => setAsking(false)}>
        Cancel
      </button>
    </div>
  );
};

/** One openCypher statement Relate ran, with what it was given and what came back. */
const QueryBlock: React.FC<{ q: QueryTrace }> = ({ q }) => {
  const params = Object.entries(q.params);
  return (
    <figure className={`cypher ${q.write ? "is-write" : ""} ${q.error ? "is-error" : ""}`}>
      <pre className="cypher-code">
        <code>
          {tokenizeCypher(q.cypher).map((t, i) => (
            <span key={i} className={t.kind === "text" ? undefined : `cy-${t.kind}`}>
              {t.text}
            </span>
          ))}
        </code>
      </pre>
      <figcaption>
        {params.length > 0 && (
          <span className="cypher-params">
            {params.map(([k, v]) => (
              <span key={k}>
                <b>${k}</b> = {v}
              </span>
            ))}
          </span>
        )}
        <span className="cypher-meta">
          {q.error
            ? `failed: ${q.error}`
            : `${q.write ? "changed the graph · " : ""}${q.rows} ${q.rows === 1 ? "row" : "rows"} · ${formatMicros(q.micros)}`}
        </span>
      </figcaption>
    </figure>
  );
};

/** What the tutor did behind the prose, in a single quiet line. */
const ToolTrace: React.FC<{ tools: ToolChip[] }> = ({ tools }) => {
  const running = tools.some((t) => !t.done);
  const failed = tools.filter((t) => t.isError).length;
  // Only what really happened: a change that was refused is not "updated your map".
  const phrases = [...new Set(tools.filter((t) => !t.isError).map((t) => toolPhrase(t.name)))];
  const current = tools.find((t) => !t.done);
  const asked = summariseQueries(tools);
  return (
    <details className={`trace ${running ? "is-running" : ""}`}>
      <summary aria-live="polite">
        <span className="trace-dot" aria-hidden="true" />
        {current ? (
          <span key={current.id} className="trace-now">
            {nowPhrase(current.name)}…
          </span>
        ) : (
          sentence(phrases) || "Nothing changed"
        )}
        {running && (
          <span className="trace-steps" aria-hidden="true">
            {tools.map((t) => (
              <i key={t.id} className={t.done ? (t.isError ? "is-error" : "is-done") : "is-live"} />
            ))}
          </span>
        )}
        {failed > 0 && <span className="trace-failed"> ({failed} {failed === 1 ? "step" : "steps"} didn't work)</span>}
        {asked.total > 0 && (
          <span
            className="trace-cypher"
            title="Open to see the openCypher statements Relate ran for this reply"
          >
            {asked.total} Cypher {asked.total === 1 ? "query" : "queries"}
          </span>
        )}
      </summary>
      <ol className="trace-list">
        {tools.map((t) => (
          <li key={t.id} className={t.isError ? "is-error" : ""}>
            <code>{t.name}</code>
            {(t.queries ?? []).map((q, i) => (
              <QueryBlock key={i} q={q} />
            ))}
            <details className="trace-raw">
              <summary>{t.queries?.length ? "What the tool was given, and what it returned" : "Input and output"}</summary>
              <pre>{JSON.stringify({ input: t.input, output: t.output }, null, 2)}</pre>
            </details>
          </li>
        ))}
      </ol>
    </details>
  );
};

const LightChange: React.FC<{ note: AssessorOutcome; name: string }> = ({ note, name }) => {
  const before = Math.max(0, Math.min(1, note.new_mastery - note.mastery_delta));
  const up = note.mastery_delta > 0;
  // The signature moment: a filament heats (or cools) from the old colour to the new one.
  return (
    <p
      className={`light-change ${up ? "is-up" : note.mastery_delta < 0 ? "is-down" : ""}`}
      style={{
        ["--from" as string]: masteryColor(before),
        ["--to" as string]: masteryColor(note.new_mastery),
        ["--w0" as string]: `${Math.max(4, before * 100)}%`,
        ["--w1" as string]: `${Math.max(4, note.new_mastery * 100)}%`,
      }}
    >
      <span className="lc-filament" aria-hidden="true">
        <i />
      </span>
      {note.mastery_delta === 0
        ? `${name} stays at ${pct(note.new_mastery)}.`
        : `${name} ${up ? "brightened" : "dimmed"} from ${pct(before)} to ${pct(note.new_mastery)}.`}
    </p>
  );
};

const LEAD_ACTION: Record<Start["kind"], string> = { mixup: "Clear it up", fading: "Quiz me on it", ready: "Teach me this" };

/** An empty page offers what the map says is worth doing, and the last lesson left open. */
const EmptyLesson: React.FC<{
  onSend: (t: string) => void;
  canTeach: boolean;
  focus: ConceptNode | null;
  graph: FullGraphResponse | null;
  onTeachIdea: (conceptId: string, name: string) => void;
  analysis: Analysis;
  onOpenConcept: (id: string) => void;
  /** The newest saved lesson other than this one. */
  last?: LessonSummary;
  onOpenLesson?: (id: string) => void;
  onReadyMade: (id: string) => void;
  onDrawings: () => void;
  hasModel: boolean;
}> = ({ onSend, canTeach, focus, graph, onTeachIdea, analysis, onOpenConcept, last, onOpenLesson, onReadyMade, onDrawings, hasModel }) => {
  const isNew = (l: WrittenLesson) => (ideaOnMap(l, graph)?.mastery ?? 0) < LIT;
  const readyMade = [...LESSONS.filter(isNew), ...LESSONS.filter((l) => !isNew(l))];
  const starts = useMemo(() => (graph && !focus ? suggestStarts(graph) : []), [graph, focus]);
  const [lead, ...others] = starts;
  const leadIdea = lead && analysis.byId.get(lead.conceptId);
  const begin = (s: Start) => (s.kind === "ready" ? onTeachIdea(s.conceptId, s.name) : onSend(s.ask));
  const asks = focus
    ? [`Teach me ${focus.name}`, `What do I need before ${focus.name}?`, "Quiz me on what's fading"]
    : starts.length === 0
      ? ["Teach me how chatbots write", "Teach me how vaccines work", "Teach me why the sky is blue"]
      : [];
  return (
    <div className="lesson-empty">
      <p className="prose">
        {starts.length > 0
          ? "Your map suggests this. Or ask about anything below."
          : "Ask about anything below. Lumen starts from what you already understand."}
      </p>
      {last && (
        <button type="button" className="start-last" onClick={() => onOpenLesson?.(last.session_id)}>
          <BookOpen size={18} strokeWidth={1.6} aria-hidden="true" />
          <span>
            Carry on with <strong>{last.title}</strong>
          </span>
          <time dateTime={last.started_at}>{groupByDay([last])[0].label}</time>
        </button>
      )}
      {lead && leadIdea && (
        <section className={`start-lead is-${lead.kind}`} style={{ ["--c" as string]: masteryColor(lead.mastery) }}>
          <div className="start-lead-text">
            <p className="start-why">{lead.why}</p>
            <h2>{lead.name}</h2>
            {lead.detail && (
              <p className="start-detail">
                {lead.kind === "mixup" && "You may be thinking: "}
                <MathText text={lead.detail} />
              </p>
            )}
            <button type="button" className="btn btn-primary" disabled={!canTeach} onClick={() => begin(lead)}>
              {LEAD_ACTION[lead.kind]}
            </button>
          </div>
          <EgoMap focus={leadIdea} analysis={analysis} onOpen={onOpenConcept} />
        </section>
      )}
      {others.length > 0 && (
        <ul className="start-list">
          {others.map((s) => (
            <li key={s.conceptId}>
              <button
                type="button"
                className="start-row"
                style={{ ["--c" as string]: masteryColor(s.mastery) }}
                disabled={!canTeach}
                onClick={() => begin(s)}
              >
                <SubjectIcon subject={analysis.byId.get(s.conceptId)?.subject} size={18} />
                <span className="start-name">{s.name}</span>
                <span className="start-why">{s.why}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {asks.length > 0 && (
        <div className="starters">
          {asks.map((a) => (
            <button key={a} type="button" className="btn starter" disabled={!canTeach} onClick={() => onSend(a)}>
              {a}
            </button>
          ))}
        </div>
      )}
      {!focus && (
        <section className="ready-made">
          <h2>Ready-made lessons</h2>
          <p>{hasModel ? "Five minutes each, the same for everyone." : "Five minutes each. They need no AI model, so you can start now."}</p>
          <ReadyMade lessons={readyMade} lit={readyMade.filter((l) => !isNew(l))} onPick={onReadyMade} />
          <p className="ready-draw">
            <button type="button" className="link-btn" onClick={onDrawings}>
              See what Lumen can draw
            </button>{" "}
            Molecules, 3D graphs, circuits and more, to turn and play with.
          </p>
        </section>
      )}
    </div>
  );
};

/** Ready-made lessons to pick from: a handful first, from different subjects, and the rest when asked. */
const ReadyMade: React.FC<{ lessons: readonly WrittenLesson[]; lit?: readonly WrittenLesson[]; onPick: (id: string) => void }> = ({ lessons, lit = [], onPick }) => {
  const [all, setAll] = useState(false);
  const fresh = lessons.filter((l) => !lit.includes(l));
  const shown = all ? lessons : spread(fresh.length > 0 ? fresh : lessons, HANDFUL);
  return (
  <>
  <ul className="ready-list">
    {shown.map((l) => (
      <li key={l.id}>
        <button type="button" onClick={() => onPick(l.id)}>
          <SubjectIcon subject={l.subject} size={18} />
          <span>
            <strong>{l.title}</strong>
            <small>{lit.includes(l) ? `${l.ideaName}, already lit` : l.ideaName}</small>
          </span>
          <em>{l.minutes} min</em>
        </button>
      </li>
    ))}
  </ul>
  {shown.length < lessons.length && (
    <button type="button" className="link-btn ready-more" onClick={() => setAll(true)}>
      Show all {lessons.length}
    </button>
  )}
  </>
  );
};
const HANDFUL = 5;

/** After the last question of a ready-made lesson: again, if it needs it, and where to go now. */
const WrittenEnd: React.FC<{
  lesson: WrittenLesson;
  turns: TutorTurn[];
  graph: FullGraphResponse | null;
  hasModel: boolean;
  demo: boolean;
  onReadyMade: (id: string) => void;
  onOpenSettings: () => void;
}> = ({ lesson, turns, graph, hasModel, demo, onReadyMade, onOpenSettings }) => {
  const others = LESSONS.filter((l) => l.id !== lesson.id && (ideaOnMap(l, graph)?.mastery ?? 0) < LIT);
  return (
    <section className="written-end" aria-label="What next">
      {!pastIt(lesson, turns) && (
        <p>
          Not settled yet, and that's normal.{" "}
          <button type="button" className="link-btn" onClick={() => onReadyMade(lesson.id)}>
            Take it again
          </button>
        </p>
      )}
      {others.length > 0 && (
        <>
          <h2>Another one?</h2>
          <ReadyMade lessons={spread(others, 3)} onPick={onReadyMade} />
        </>
      )}
      {!hasModel && (
        <p>
          {demo
            ? "These lessons are written in advance. In the app, an AI tutor teaches whatever you ask about. "
            : "These lessons are written in advance. With an AI model, Lumen teaches whatever you ask about. "}
          <button type="button" className="link-btn" onClick={demo ? () => void api.openExternal(`${REPO}/releases/latest`) : onOpenSettings}>
            {demo ? "Get the app" : "Choose a model"}
          </button>
        </p>
      )}
    </section>
  );
};

const TOOL_PHRASES: Record<string, string> = {
  get_subgraph: "read the ideas around this one",
  learning_path: "traced your path",
  find_bridges: "looked for bridges from what you know",
  find_similar_ideas: "searched by meaning",
  blocking_misconceptions: "checked for shadows",
  update_mastery: "updated your map",
  record_misconception: "marked a misconception",
  resolve_misconception: "cleared a misconception",
  add_concept: "added an idea to your map",
  add_edge: "connected two ideas",
  log_check: "logged a check",
  suggest_next: "chose what comes next",
  save_session_summary: "saved notes",
  ask_check_question: "set a check",
  how_to_draw: "worked out how to draw it",
  look_up: "asked to look something up",
  vault_list: "looked through your notes",
  vault_read: "read a note",
  vault_create_note: "wrote a note",
  vault_suggest_edit: "suggested a change to a note",
  open_component: "opened an instrument",
  close_component: "closed an instrument",
  arrange_layout: "arranged the lesson",
};

const TOOL_NOW: Record<string, string> = {
  get_subgraph: "Reading the ideas around this one",
  learning_path: "Tracing your path",
  find_bridges: "Looking for bridges from what you know",
  find_similar_ideas: "Searching by meaning",
  blocking_misconceptions: "Checking for shadows",
  update_mastery: "Updating your map",
  record_misconception: "Marking a misconception",
  resolve_misconception: "Clearing a misconception",
  add_concept: "Adding an idea to your map",
  add_edge: "Connecting two ideas",
  log_check: "Logging a check",
  suggest_next: "Choosing what comes next",
  save_session_summary: "Saving notes",
  ask_check_question: "Writing a check",
  how_to_draw: "Working out how to draw it",
  look_up: "Waiting to look something up",
  vault_list: "Looking through your notes",
  vault_read: "Reading a note",
  vault_create_note: "Writing a note",
  vault_suggest_edit: "Suggesting a change to a note",
  open_component: "Opening an instrument",
  close_component: "Closing an instrument",
  arrange_layout: "Arranging the lesson",
};

/** What the tutor is doing right now, in the present tense. */
function nowPhrase(name: string): string {
  if (name.includes("__")) {
    const [component, action] = name.split("__");
    return `Working the ${componentById[component]?.manifest.title ?? component}: ${action.replace(/_/g, " ")}`;
  }
  return TOOL_NOW[name] ?? sentence([name.replace(/_/g, " ")]);
}

function toolPhrase(name: string): string {
  if (name.includes("__")) {
    const [component] = name.split("__");
    return `used the ${componentById[component]?.manifest.title ?? component}`;
  }
  return TOOL_PHRASES[name] ?? name.replace(/_/g, " ");
}

function sentence(parts: string[]): string {
  if (parts.length === 0) return "";
  const s = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function stepsSentence(n: number): string {
  if (n === 0) return "Everything it rests on is already lit.";
  if (n === 1) return "One idea underneath it still needs light.";
  return `${n} ideas underneath it still need light.`;
}

const shadeSentence = (n: number) =>
  n === 0 ? "You cleared up the mix-up." : `You cleared up the mix-up, and ${n === 1 ? "the idea that rests" : `the ${n} ideas that rest`} on it ${n === 1 ? "is" : "are"} out of its shade.`;

const pct = (m: number) => `${Math.round(m * 100)}%`;
const nameOf = (concepts: ConceptNode[], id: string) => concepts.find((c) => c.id === id)?.name ?? id;
const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/**
 * Keep what you learned. Once a lesson reaches an end (a session summary, or a
 * check on its idea answered right), offer to save it to the vault: a new note,
 * or a suggested update to the idea's note. Lumen writes it through the vault
 * tools, so a change to an existing note waits for the learner's review.
 */
const KeepCard: React.FC<{
  turns: TutorTurn[];
  focus: ConceptNode | null;
  vault: VaultNote[];
  canKeep: boolean;
  onSend: (t: string) => void;
  onOpenNote: (path: string) => void;
}> = ({ turns, focus, vault, canKeep, onSend, onOpenNote }) => {
  const offer = useMemo(() => keepOffer(turns, focus, vault), [turns, focus, vault]);
  // "Not now" holds until the lesson moves on (more turns) or changes idea.
  const [dismissed, setDismissed] = useState<string | null>(null);
  const key = `${focus?.id}:${turns.length}`;
  if (!offer || dismissed === key) return null;

  if (offer.kind === "saved") {
    return (
      <div className="keep-card is-saved" role="status">
        <CheckIcon size={15} />
        <p>
          {offer.pending ? (
            <>An update to <b>{offer.title}</b> is waiting for your review in the vault.</>
          ) : (
            <>What you learned about {offer.concept.name} is in your vault as <b>{offer.title}</b>.</>
          )}
        </p>
        <button type="button" className="btn btn-sm" onClick={() => onOpenNote(offer.path)}>
          <FileText size={14} /> {offer.pending ? "Review it" : "Open it"}
        </button>
      </div>
    );
  }

  return (
    <div className="keep-card" role="region" aria-label="Keep what you learned">
      <BookmarkPlus size={16} />
      <div className="keep-text">
        <p className="keep-title">Keep what you learned about {offer.concept.name}</p>
        <p className="keep-sub">
          {offer.kind === "create"
            ? "Lumen writes it up as a note in your vault, in plain words, with a worked example from this lesson."
            : `Lumen suggests an update to your note ${offer.note.title}; you review the change first.`}
          {!canKeep && " Lumen writes notes in the desktop app."}
        </p>
      </div>
      <div className="keep-actions">
        <button type="button" className="btn btn-sm btn-primary" disabled={!canKeep} onClick={() => onSend(keepRequest(offer))}>
          {offer.kind === "create" ? "Write a note" : "Suggest an update"}
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setDismissed(key)}>
          Not now
        </button>
      </div>
    </div>
  );
};
