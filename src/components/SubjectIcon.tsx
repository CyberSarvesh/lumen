import React from "react";
import { Atom, BrainCircuit, Dna, FlaskConical, Layers, Sigma, type LucideIcon } from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  maths: Sigma,
  physics: Atom,
  chemistry: FlaskConical,
  biology: Dna,
  ai: BrainCircuit,
};

/** A subject's sign. Colour is left alone: on this app's map it means mastery. */
export const SubjectIcon: React.FC<{ subject: string | null | undefined; size?: number }> = ({ subject, size = 16 }) => {
  const Icon = (subject && ICONS[subject]) || Layers;
  return <Icon size={size} strokeWidth={1.6} aria-hidden="true" />;
};
