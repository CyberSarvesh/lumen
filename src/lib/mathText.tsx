import React from "react";
import { mathParts } from "./light";

/** Plain text with x0-style variables drawn as x with a real subscript 0. */
export const MathText: React.FC<{ text: string }> = ({ text }) => (
  <>
    {mathParts(text).map((p, i) =>
      p.sub ? (
        <React.Fragment key={i}>
          {p.text}
          <sub className="math-sub">{p.sub}</sub>
        </React.Fragment>
      ) : (
        <React.Fragment key={i}>{p.text}</React.Fragment>
      )
    )}
  </>
);
