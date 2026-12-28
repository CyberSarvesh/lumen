export interface ConceptNode {
  id: string;
  name: string;
  subject: "maths" | "physics" | "chemistry" | "biology" | "ai" | string;
  description: string;
  mastery: number;
  confidence: number;
  importance: number;
  last_reviewed: string;
  next_review: string;
  due_for_review: boolean;
  unresolved_misconception_count: number;
  /** Added by the learner from their notes, so theirs to remove. */
  learner_added?: boolean;
  /** Mastery right after the last answer; `mastery` is what is left of it. */
  learned?: number;
  /** Days until recall falls to 90%. */
  stability?: number;
}

export interface MisconceptionNode {
  id: string;
  concept_id: string;
  concept_name: string;
  statement: string;
  first_seen: string;
  resolved: boolean;
}

export interface SessionNode {
  id: string;
  started_at: string;
  ended_at: string;
  summary: string;
  concepts: string[];
}

export interface CheckNode {
  id: string;
  concept_id: string;
  prompt: string;
  kind: "mcq" | "numeric" | "predict" | string;
  answer_given: string;
  correct: boolean;
  at: string;
  /** false when the answer could not be graded automatically */
  graded: boolean;
  /** The AI app the answer was given in, when it wasn't Lumen. */
  via?: string | null;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  edge_type: string;
}

export interface FullGraphResponse {
  concepts: ConceptNode[];
  misconceptions: MisconceptionNode[];
  edges: GraphEdge[];
  sessions: SessionNode[];
  store_path: string;
}

export interface LearningPathStep {
  id: string;
  name: string;
  subject: string;
  mastery: number;
  distance: number;
  unresolved_misconceptions: string[];
}

export interface LearningPathResponse {
  target_id: string;
  target_name: string;
  target_mastery: number;
  steps: LearningPathStep[];
  highlighted_node_ids: string[];
  highlighted_edges: [string, string][];
}

export interface BridgeConcept {
  id: string;
  name: string;
  subject: string;
  mastery: number;
  relation: string;
}

export interface BlockingMisconception {
  id: string;
  statement: string;
  root_concept_id: string;
  root_concept_name: string;
  blocked_concepts: string[];
}

export interface ConceptDetail {
  concept: ConceptNode;
  misconceptions: MisconceptionNode[];
  checks: CheckNode[];
  sessions: SessionNode[];
  prerequisites: string[];
  unlocks: string[];
  bridges: BridgeConcept[];
  components: string[];
  /** Recorded mastery changes, oldest first (desktop; preview fills it locally). */
  history?: MasteryPoint[];
}

/** One note in the vault (Obsidian-style Markdown with front matter). */
export interface VaultNote {
  path: string;
  title: string;
  concept: string | null;
  tags: string[];
  links: string[];
  content: string;
  body: string;
  updated_at: string;
}

/** A renamed note (at its new path) and the notes whose [[links]] followed it. */
export interface VaultRenamed {
  note: VaultNote;
  old_path: string;
  relinked: string[];
}

/** How a note ties to the rest of the vault, from Relate (graph/notes.rs). */
export interface NoteTies {
  /** Notes it links to (and the notes about ideas it mentions); path null = no note yet. */
  out: { title: string; path: string | null }[];
  /** Notes that link to it, or mention the idea it is about. */
  back: { title: string; path: string | null }[];
}

/** A rewrite the tutor proposed; nothing changes until the learner accepts. */
export interface VaultSuggestion {
  id: string;
  path: string;
  title: string;
  before: string;
  after: string;
  reason: string;
  created_at: string;
  /** The AI app that suggested it, when it wasn't Lumen's tutor. */
  via?: string;
}

/** The model that would read a document. */
export interface DocumentReader {
  provider: string;
  model: string;
  /** It runs on this computer. */
  local: boolean;
  /** How many characters it can take at once. */
  room: number;
}

/** An idea the model found in a document, before the learner has agreed to it. */
export interface ProposedIdea {
  name: string;
  /** Empty when none of the subjects fits. */
  subject: string;
  about: string;
  rests_on: string[];
  /** Its id, when it is on the map already. */
  on_map: string | null;
}

export interface MapProposal {
  ideas: ProposedIdea[];
  /** The model stopped partway. */
  cut: boolean;
}

/** An idea in a map pack. Links name other ideas, in the pack or on the map. */
export interface PackIdea {
  name: string;
  /** Empty when it isn't one of Lumen's subjects. */
  subject: string;
  about: string;
  rests_on?: string[];
  part_of?: string[];
  applies_to?: string[];
  related_to?: string[];
  contrasts_with?: string[];
  /** Its id, when it is on the map already. */
  on_map?: string;
}

/** A map pack, checked against the map. */
export interface MapPack {
  title: string;
  by: string;
  about: string;
  ideas: PackIdea[];
  /** What was wrong in the file and left out, in plain words. */
  problems: string[];
}

/** How well someone knows an idea they chose to share. */
export interface StudyIdea {
  name: string;
  subject: string;
  /** How brightly it is lit on their map, 0 to 1. */
  lit: number;
  rests_on?: string[];
  /** Its id, when it is on your map too. */
  on_map?: string;
}

/** A friend's study file, matched to your map. */
export interface StudyFile {
  name: string;
  /** YYYY-MM-DD, or empty. */
  made: string;
  ideas: StudyIdea[];
  problems: string[];
}

/** Other AI apps using this map, over MCP. */
export interface AiAppsStatus {
  on: boolean;
  /** They may read notes and suggest edits too. */
  notes: boolean;
  /** What to paste into the app's settings; null when the helper isn't installed. */
  setup: string | null;
  /** The last app to ask for something since Lumen opened. */
  last: { app: string; at: string } | null;
}

export interface MasteryPoint {
  concept_id: string;
  mastery: number;
  delta: number;
  at: string;
  source: "check" | "review" | "tutor" | "outside" | string;
  evidence: string;
}

export interface StartupRecall {
  last_session: SessionNode | null;
  unresolved_misconceptions: BlockingMisconception[];
  due_concepts: ConceptNode[];
}

export interface NotebookPage {
  filename: string;
  title: string;
  content: string;
  updated_at: string;
}

/** One openCypher statement Relate ran for a tool call, as the backend noted it. */
export interface QueryTrace {
  cypher: string;
  params: Record<string, string>;
  rows: number;
  write: boolean;
  micros: number;
  error?: string | null;
}

export interface ToolChip {
  id: string;
  name: string;
  category: "graph" | "component" | "workspace" | "assessor";
  input: Record<string, unknown>;
  output?: unknown;
  /** What this call asked of the graph. Empty for the browser preview's scripted tutor. */
  queries?: QueryTrace[];
  isError?: boolean;
  done: boolean;
}

export interface CheckCardData {
  id: string;
  concept_id: string;
  kind: "mcq" | "numeric" | "predict";
  prompt: string;
  options?: string[];
  expected_answer?: string;
  misconception_hint?: string;
  /** The wrong answer that mix-up leads to. */
  misconception_answer?: string;
  answered?: boolean;
  correct?: boolean;
  /** The answer showed the mix-up above, and it is on the map. */
  mixedUp?: boolean;
  answerGiven?: string;
}

export interface AssessorOutcome {
  concept_id: string;
  /** false when there was no expected answer to grade against */
  graded: boolean;
  correct: boolean;
  mastery_delta: number;
  new_mastery: number;
  check_id: string;
  misconception_recorded: string | null;
  transaction_mode: string;
}

export interface TutorTurn {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  tools: ToolChip[];
  checkCard?: CheckCardData;
  assessorNote?: AssessorOutcome;
  timestamp: string;
  /** Written by the browser preview's scripted demo tutor, not a model. */
  demo?: boolean;
  /** The connected AI app that put this here, when it wasn't the tutor. */
  via?: string;
  /** Part of a ready-made lesson: which, and its step (past the last one at the end). `answered`: what is said to an answer. */
  written?: { lesson: string; step: number; answered?: boolean };
  /** The idea whose last mix-up was cleared here. */
  lifted?: string;
  /** On a system turn: why the tutor couldn't answer. */
  problem?: { settings: boolean; again: boolean; raw: string };
}

/** A provider id from the table in src-tauri/src/agent/keychain.rs. */
export type LlmProvider = string;

export interface ProviderInfo {
  id: LlmProvider;
  label: string;
  note: string;
  /** Ready to be the tutor: it has a model, and a key if it needs one. */
  configured: boolean;
  source: "env" | "keychain" | "none" | string;
  /** Empty until one is chosen, for providers without a default. */
  model: string;
  base_url: string;
  env: string | null;
  takes_key: boolean;
  needs_key: boolean;
  custom_url: boolean;
  key_hint: string;
}

export interface ApiKeyStatus {
  configured: boolean;
  provider: LlmProvider;
  model: string;
  providers: ProviderInfo[];
}

/** What to change for a provider; anything left out stays as it is. */
export interface ProviderSettings {
  key?: string;
  model?: string;
  baseUrl?: string;
}

/** Explain it back: an explanation from memory, graded against the note's key points. */
export interface ExplainOutcome {
  concept_id: string;
  score: number;
  covered: string[];
  missed: string[];
  too_short: boolean;
  mastery_delta: number;
  new_mastery: number;
  check_id: string;
}

/** Asked of the vault from elsewhere: open a note, or start a new one. */
export type VaultRequest = { kind: "open"; path: string; n: number } | { kind: "new"; n: number };

/** How the learner began; "pending" means a new copy that hasn't been asked. */
export type StartState = "pending" | "blank" | "sample";

/// An idea close in meaning to another, from Relate's vector search.
export interface SimilarIdea {
  id: string;
  name: string;
  subject: string;
  score: number;
  /** Already joined by a direct link on the map. */
  linked: boolean;
  /** Links between the two ideas on the map; null when not joined within four. */
  hops: number | null;
}

/** Bringing in a folder of the learner's own notes (graph/import.rs). */
export type NoteStatus = "new" | "on_map" | "imported" | "title_taken";

export interface PlanNote {
  rel: string;
  title: string;
  words: number;
  status: NoteStatus;
  concept_id: string | null;
  /** A guess from its tags and folders. */
  subject: string | null;
  links: number;
}

export interface ImportPlan {
  folder: string;
  notes: PlanNote[];
  too_large: number;
  truncated: boolean;
}

export interface ImportPick {
  rel: string;
  /** The subject of its idea; null brings the note in without one. */
  subject: string | null;
}

export interface ImportResult {
  notes: number;
  ideas: string[];
  ties: number;
  skipped: string[];
}
