// A live instrument inside a note or a reply, from a ```instrument block whose
// body is the instrument's id (e.g. reaction_kinetics). Outside a lesson
// nobody drives it, so it runs on its own: the learner plays with it directly.

import React, { Suspense } from "react";
import { componentById, registeredComponents } from "@components/index";

const noop = () => {};

export const EmbeddedInstrument: React.FC<{ id: string }> = ({ id }) => {
  const key = id.trim().split(/\s+/)[0] ?? "";
  const entry = componentById[key];
  if (!entry) {
    return (
      <figure className="lumen-visual is-error" role="note">
        <figcaption>
          No simulation called “{key}”. There are: {registeredComponents.map((c) => c.manifest.id).join(", ")}.
        </figcaption>
      </figure>
    );
  }
  const Comp = entry.Component;
  return (
    <figure className="instrument instrument-embed">
      <Suspense fallback={<div className="instrument-loading">Opening the {entry.manifest.title}…</div>}>
        <Comp manifest={entry.manifest} pendingAction={null} onActionHandled={noop} onStateChange={noop} onEmitEvent={noop} />
      </Suspense>
    </figure>
  );
};

export default EmbeddedInstrument;
