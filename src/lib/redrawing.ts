import { createContext } from "react";

/**
 * Sources of the broken drawings a model is correcting right now. On its own, so the
 * app can provide it without loading everything that draws (components/Visual.tsx).
 */
export const RedrawingContext = createContext<ReadonlySet<string>>(new Set());
