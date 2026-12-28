// A ready-made lesson: written ahead of time, so it needs no AI model. It asks,
// and says something different to each answer. See docs/ready-made-lessons.md.


/** Something shown on an instrument, by the actions in its manifest. */
export interface Show {
  on: string;
  action: string;
  args?: Record<string, unknown>;
}

export interface Say {
  text: string;
  show?: Show[];
}

export interface Step extends Say {
  ask: {
    kind: "mcq" | "predict";
    prompt: string;
    options: string[];
    answer: string;
    /** The option the lesson's mix-up leads to, if this question has one. */
    trap?: string;
  };
  right: Say;
  /** Said to the trap. */
  mixedUp?: Say;
  /** Said to any other wrong answer, and after "not sure yet". */
  wrong: Say;
}

export interface LessonIdea {
  name: string;
  subject: string;
  about: string;
  rests_on?: string[];
}

export interface WrittenLesson {
  id: string;
  /** The idea it teaches, by id and name. */
  idea: string;
  ideaName: string;
  subject: string;
  title: string;
  minutes: number;
  /** The wrong belief it is about, as the learner might hold it. */
  mixUp: string;
  /** Put on the map if the idea isn't there: it, what it rests on and what rests on it. */
  ideas: LessonIdea[];
  steps: Step[];
  end: string;
}
