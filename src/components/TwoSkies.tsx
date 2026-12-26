// Your map and a friend's as one sky, with who could teach whom beside it.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ImageDown, X } from "lucide-react";
import type { FullGraphResponse, StudyFile } from "../types/lumen";
import { api, isTauriRuntime } from "../lib/tauri";
import { masteryWord } from "../lib/light";
import { compare, type Group, type TwoIdea } from "../lib/study";
import { PICTURE, drawTwoPicture, drawTwoSkies, twoScene, type Spot } from "../lib/twoSkies";
import { STUDY_NAME } from "./StudyTogether";

interface TwoSkiesProps {
  graph: FullGraphResponse;
  friend: StudyFile;
  onBack: () => void;
  onClose: () => void;
  onShowIdea: (id: string) => void;
}

const SUGGESTED = 3;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export const TwoSkies: React.FC<TwoSkiesProps> = ({ graph, friend, onBack, onClose, onShowIdea }) => {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const spots = useRef<Spot[]>([]);
  const [group, setGroup] = useState<Group | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; saved?: boolean; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  // One moment's comparison: your map doesn't move while you look at it.
  const [c] = useState(() => compare(graph, friend));
  const scene = useMemo(() => twoScene(c), [c]);
  const who = friend.name;

  const names = useMemo(() => {
    const first = [...c.youTeach.slice(0, SUGGESTED), ...c.theyTeach.slice(0, SUGGESTED), ...c.together.slice(0, SUGGESTED)];
    const rest = [...c.ideas].filter((i) => i.group !== "unshared").sort((a, b) => b.importance - a.importance).slice(0, 12);
    return [...new Set([...first, ...rest].map((i) => i.id))];
  }, [c]);
  const keep = useMemo(() => (group ? new Set(c.groups[group].map((i) => i.id)) : null), [group, c]);

  useEffect(() => box.current?.focus(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  useEffect(() => {
    const el = canvas.current!;
    let live = true;
    const paint = () => {
      const { clientWidth: w, clientHeight: h } = el;
      if (!live || !w || !h) return;
      const dpr = window.devicePixelRatio || 1;
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      const ctx = el.getContext("2d")!;
      ctx.scale(dpr, dpr);
      const listed = keep ? c.groups[group!].map((i) => i.id) : names;
      spots.current = drawTwoSkies(ctx, scene, { box: { x: 0, y: 0, w, h }, size: 1, keep, chosen: over ?? chosen, names: listed });
    };
    paint();
    // The first paint can come before the fonts do.
    void document.fonts?.ready.then(paint);
    const sized = new ResizeObserver(paint);
    sized.observe(el);
    return () => {
      live = false;
      sized.disconnect();
    };
  }, [scene, c, keep, group, names, chosen, over]);

  const under = (e: React.PointerEvent | React.MouseEvent): string | null => {
    const r = canvas.current!.getBoundingClientRect();
    const [x, y] = [e.clientX - r.left, e.clientY - r.top];
    let best: string | null = null;
    let near = 14;
    for (const s of spots.current) {
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < near) [near, best] = [d, s.id];
    }
    return best;
  };

  const level = (i: TwoIdea) =>
    `You: ${i.mine === null ? "not on your map" : masteryWord(i.mine)}. ${who}: ${i.theirs === null ? "not in the file" : masteryWord(i.theirs)}.`;
  const row = (i: TwoIdea) => (
    <li key={i.id}>
      <button
        type="button"
        className={chosen === i.id ? "is-on" : ""}
        aria-pressed={chosen === i.id}
        onClick={() => setChosen(chosen === i.id ? null : i.id)}
        onMouseEnter={() => setOver(i.id)}
        onMouseLeave={() => setOver(null)}
      >
        <strong>{i.name}</strong>
        <small>{level(i)}</small>
      </button>
    </li>
  );
  const part = (title: string, list: TwoIdea[], empty: string) => (
    <section>
      <h4>{title}</h4>
      {list.length ? <ul>{list.slice(0, SUGGESTED).map(row)}</ul> : <p>{empty}</p>}
    </section>
  );

  const groups: [Group, string][] = [
    ["both", "You both know"],
    ["you", "Only you"],
    ["them", `Only ${who}`],
    ["neither", "Neither yet"],
    ["unshared", `Not in ${who}'s file`],
  ];
  const [give, get] = [c.youTeach[0], c.theyTeach[0]];
  const headline =
    give && get
      ? `You can teach ${who} ${give.name}, and ${who} can teach you ${get.name}.`
      : give
        ? `You can teach ${who} ${give.name}.`
        : get
          ? `${who} can teach you ${get.name}.`
          : c.together.length
            ? `You could start ${c.together[0].name} together.`
            : `You and ${who} both know ${plural(c.groups.both.length, "idea")}.`;
  const picked = chosen ? c.ideas.find((i) => i.id === chosen) : null;
  const asOf = friend.made && new Date(`${friend.made}T12:00`).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

  const picture = async () => {
    setBusy(true);
    setNote(null);
    try {
      const el = document.createElement("canvas");
      [el.width, el.height] = [PICTURE.w, PICTURE.h];
      const me = localStorage.getItem(STUDY_NAME)?.trim();
      drawTwoPicture(el.getContext("2d")!, scene, {
        title: `${me || "You"} and ${who}`,
        line: `${plural(c.groups.both.length, "idea")} lit by both, ${c.groups.you.length} only by ${me || "you"}, ${c.groups.them.length} only by ${who}`,
        left: me || "you",
        right: who,
        names,
      });
      const blob = await new Promise<Blob>((ok, no) => el.toBlob((b) => (b ? ok(b) : no(new Error("The picture couldn't be made."))), "image/png"));
      const where = await api.saveShare(blob, "lumen-two-skies.png");
      setNote({ text: where ? `Saved to ${where.split(/[\\/]/).slice(-3).join(" / ")}` : "Saved to your downloads", saved: !!where });
    } catch (err) {
      setNote({ text: err instanceof Error ? err.message : String(err), bad: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="two" ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="two-title" onClick={(e) => e.stopPropagation()}>
        <header className="bring-head">
          <h3 id="two-title">You and {who}</h3>
          <button type="button" className="rail-icon" onClick={onClose} aria-label="Close" title="Close  Esc">
            <X size={16} strokeWidth={1.6} />
          </button>
        </header>
        <div className="two-body">
          <div className="two-sky">
            <canvas
              ref={canvas}
              role="img"
              aria-label={`Both maps as one sky. ${groups.map(([g, label]) => `${label}: ${c.groups[g].length}`).join(". ")}.`}
              style={{ cursor: over ? "pointer" : undefined }}
              onPointerMove={(e) => setOver(under(e))}
              onPointerLeave={() => setOver(null)}
              // Clicks come in whole pixels, so at a star's edge the hover knows better.
              onClick={(e) => setChosen(under(e) ?? over)}
            />
            <div className="two-key">
              <span className="two-halves" aria-hidden="true" />
              Left half is you, right half is {who}
              {asOf && `, as of ${asOf}`}. Dashed means it isn't on your map or in their file.
            </div>
          </div>
          <div className="two-side">
            <div className="two-groups" role="group" aria-label="Which ideas to show">
              {groups
                .filter(([g]) => c.groups[g].length > 0)
                .map(([g, label]) => (
                  <button key={g} type="button" className={group === g ? "is-on" : ""} aria-pressed={group === g} onClick={() => setGroup(group === g ? null : g)}>
                    {label} <b>{c.groups[g].length}</b>
                  </button>
                ))}
            </div>
            <div className="two-lists">
              {group ? (
                <section>
                  <h4>{groups.find(([g]) => g === group)![1]}</h4>
                  {group === "unshared" && <p>{who} may know these or not: the file doesn't say.</p>}
                  <ul>{[...c.groups[group]].sort((a, b) => a.name.localeCompare(b.name)).map(row)}</ul>
                </section>
              ) : (
                <>
                  <p className="two-headline">{headline}</p>
                  {c.shared === 0 && <p>None of the ideas in {who}'s file are on your map. A map pack from {who} would add them.</p>}
                  {part(`You can teach ${who}`, c.youTeach, c.groups.you.length ? "You have a mix-up to clear first in each idea only you have lit." : `Nothing in ${who}'s file is dark there and lit on your map.`)}
                  {part(`${who} can teach you`, c.theyTeach, c.groups.both.length ? `You already know everything ${who} has lit.` : `Nothing in ${who}'s file is lit yet.`)}
                  {part("Learn together", c.together, "No idea on both maps is dark for both of you.")}
                  {friend.problems.length > 0 && (
                    <details className="pack-problems">
                      <summary>{plural(friend.problems.length, "thing")} in this file didn't make sense</summary>
                      <ul>
                        {friend.problems.map((p, n) => (
                          <li key={n}>{p}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
        <footer className="bring-actions">
          <button type="button" className="btn btn-sm" onClick={onBack}>
            Back
          </button>
          <span role={note?.bad ? "alert" : "status"} className={note?.bad ? "is-error" : ""}>
            {note?.text ?? (picked ? `${picked.name}. ${level(picked)}` : "")}
            {note?.saved && isTauriRuntime() && (
              <button type="button" className="link-btn" onClick={() => void api.openShares().catch(() => {})}>
                Open folder
              </button>
            )}
          </span>
          {picked && picked.mine !== null && (
            <button type="button" className="btn btn-sm" onClick={() => onShowIdea(picked.id)}>
              Show on my map
            </button>
          )}
          <button type="button" className="btn-primary-sm" disabled={busy} onClick={() => void picture()}>
            <ImageDown size={14} /> Save picture
          </button>
        </footer>
      </div>
    </div>
  );
};
