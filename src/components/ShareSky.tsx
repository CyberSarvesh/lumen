import React, { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Film, ImageDown, Send, X } from "lucide-react";
import type { FullGraphResponse } from "../types/lumen";
import { api, isTauriRuntime } from "../lib/tauri";
import { canReplay, type Growth } from "../lib/growth";
import { SHAPES, drawPicture, pictureScene, type PictureShape } from "../lib/skyPicture";
import { filmMs, filmType, recordFilm } from "../lib/skyFilm";
import { canSendPictures, send } from "../lib/sendLink";
import { SlidingThumb } from "./SlidingThumb";

const NAME_KEY = "lumen.shareName";

interface ShareSkyProps {
  /** The map as shown: everything, or one subject. */
  graph: FullGraphResponse;
  growth: Growth;
  subject: string | null;
  onClose: () => void;
  onStudy?: () => void;
}

const today = () => new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
const stamp = () => {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
};

/** Your map as a picture or a short film, to keep or to show someone. */
export const ShareSky: React.FC<ShareSkyProps> = ({ graph, growth, subject, onClose, onStudy }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [shape, setShape] = useState<PictureShape>("tall");
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? "");
  const [busy, setBusy] = useState<null | "picture" | "film">(null);
  const [done, setDone] = useState(0);
  const [note, setNote] = useState<{ text: string; saved?: boolean; bad?: boolean } | null>(null);
  const stop = useRef<AbortController | null>(null);
  const scene = useMemo(() => pictureScene(graph.concepts, graph.edges), [graph]);
  const canSend = useMemo(() => !isTauriRuntime() && canSendPictures(), []);
  const canFilm = canReplay(growth) && filmType() !== null;
  const { w, h } = SHAPES[shape];

  useEffect(() => {
    if (busy === "film") return;
    let live = true;
    const paint = () => {
      const c = canvasRef.current;
      if (!live || !c) return;
      c.width = w;
      c.height = h;
      drawPicture(c.getContext("2d")!, scene, { shape, subject, name, mastery: (x) => x.mastery, caption: today() });
    };
    paint();
    // The first paint can come before the fonts do.
    void document.fonts?.ready.then(paint);
    return () => {
      live = false;
    };
  }, [scene, shape, name, subject, w, h, busy]);

  useEffect(() => () => stop.current?.abort(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      if (stop.current) stop.current.abort();
      else onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const png = () =>
    new Promise<Blob>((ok, no) =>
      canvasRef.current!.toBlob((b) => (b ? ok(b) : no(new Error("The picture couldn't be made."))), "image/png")
    );
  const attempt = async (kind: "picture" | "film", run: () => Promise<void>) => {
    setBusy(kind);
    setNote(null);
    try {
      await run();
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") setNote({ text: err instanceof Error ? err.message : String(err), bad: true });
    } finally {
      stop.current = null;
      setBusy(null);
    }
  };
  const save = async (blob: Blob, ext: string) => {
    const where = await api.saveShare(blob, `lumen-${stamp()}.${ext}`);
    setNote({ text: where ? `Saved to ${where.split(/[\\/]/).slice(-3).join(" / ")}` : "Saved to your downloads", saved: !!where });
  };
  const film = () =>
    attempt("film", async () => {
      const ctl = new AbortController();
      stop.current = ctl;
      setDone(0);
      const blob = await recordFilm(canvasRef.current!, scene, growth, {
        shape,
        subject,
        name,
        today: today(),
        signal: ctl.signal,
        onProgress: setDone,
      });
      await save(blob, blob.type.includes("mp4") ? "mp4" : "webm");
    });

  return (
    <div className="modal-backdrop" onClick={busy ? undefined : onClose}>
      <div className="share" role="dialog" aria-modal="true" aria-labelledby="share-title" onClick={(e) => e.stopPropagation()}>
        <div className={`share-stage is-${shape}`}>
          <canvas ref={canvasRef} role="img" aria-label="Preview of the picture of your map" style={{ aspectRatio: `${w} / ${h}` }} />
        </div>
        <div className="share-side">
          <button type="button" className="icon-btn share-x" onClick={onClose} disabled={!!busy} aria-label="Close">
            <X size={16} />
          </button>
          <h3 id="share-title">Share your sky</h3>
          <p>Your map as it stands, in the theme you're using. It's made on your computer and nothing is uploaded.</p>
          <div className="seg-group" role="group" aria-label="Shape">
            <SlidingThumb value={shape} />
            {(Object.keys(SHAPES) as PictureShape[]).map((s) => (
              <button
                key={s}
                type="button"
                className={`seg ${shape === s ? "on" : ""}`}
                aria-pressed={shape === s}
                disabled={!!busy}
                onClick={() => setShape(s)}
              >
                {SHAPES[s].label}
              </button>
            ))}
          </div>
          <label className="share-name">
            Name on it, if you like
            <input
              type="text"
              value={name}
              maxLength={40}
              disabled={!!busy}
              placeholder="Asha's sky"
              onChange={(e) => {
                setName(e.target.value);
                localStorage.setItem(NAME_KEY, e.target.value);
              }}
            />
          </label>
          <div className="share-do">
            {canSend && (
              <button
                type="button"
                className="btn btn-primary share-send"
                disabled={!!busy}
                onClick={() =>
                  attempt("picture", async () => {
                    const files = [new File([await png()], `lumen-${stamp()}.png`, { type: "image/png" })];
                    const how = await send({ title: "My sky in Lumen", text: "My map of what I understand. Light your own:", files });
                    if (how === "copied") setNote({ text: "The picture couldn't be sent from here. The link to Lumen is copied." });
                  })
                }
              >
                <Send size={15} /> Send it to someone
              </button>
            )}
            <button type="button" className={canSend ? "btn" : "btn btn-primary"} autoFocus disabled={!!busy} onClick={() => attempt("picture", async () => save(await png(), "png"))}>
              <ImageDown size={16} /> Save picture
            </button>
            <button
              type="button"
              className="btn"
              disabled={!!busy}
              onClick={() =>
                attempt("picture", async () => {
                  await navigator.clipboard.write([new ClipboardItem({ "image/png": png() })]);
                  setNote({ text: "Copied. Paste it anywhere." });
                })
              }
            >
              <Copy size={15} /> Copy
            </button>
            {canFilm &&
              (busy === "film" ? (
                <button type="button" className="btn share-film" onClick={() => stop.current?.abort()} style={{ ["--done" as string]: done }}>
                  Recording, {Math.round(done * 100)}%. Stop
                </button>
              ) : (
                <button type="button" className="btn share-film" disabled={!!busy} onClick={film}>
                  <Film size={15} /> Save as a {Math.round(filmMs(growth) / 1000)}-second video
                </button>
              ))}
          </div>
          <p className={`share-note ${note?.bad ? "is-bad" : ""}`} role="status">
            {note?.text}
            {note?.saved && isTauriRuntime() && (
              <button type="button" className="link-btn" onClick={() => void api.openShares().catch(() => {})}>
                Open folder
              </button>
            )}
          </p>
          {onStudy && (
            <button type="button" className="link-btn share-study" disabled={!!busy} onClick={onStudy}>
              Compare maps with a friend
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
