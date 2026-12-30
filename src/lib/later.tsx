import React, { lazy, Suspense } from "react";

/** A dialog whose code is fetched the first time it opens. It shows nothing until then, and hides nothing else. */
export function later<P extends object>(load: () => Promise<React.ComponentType<P>>): React.FC<P> {
  const Loaded = lazy(() => load().then((component) => ({ default: component }))) as unknown as React.ComponentType<P>;
  return (props) => (
    <Suspense fallback={null}>
      <Loaded {...props} />
    </Suspense>
  );
}
