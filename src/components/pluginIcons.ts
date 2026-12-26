import { BookOpen, Brush, Calculator, FlaskConical, Gamepad2, Globe, Leaf, Music, Puzzle, Star, Timer, Trophy, type LucideIcon } from "lucide-react";
import type { PluginIcon } from "../lib/plugins/file";

export const PLUGIN_ICONS: Record<PluginIcon, LucideIcon> = {
  star: Star,
  game: Gamepad2,
  timer: Timer,
  music: Music,
  brush: Brush,
  flask: FlaskConical,
  book: BookOpen,
  globe: Globe,
  puzzle: Puzzle,
  leaf: Leaf,
  trophy: Trophy,
  calculator: Calculator,
};
