// Passing Lumen on: with the phone's own share sheet where there is one, else by
// copying. Nothing goes through a server of ours.

/** Where the demo lives. It needs nothing installed. */
export const SITE = "https://lumen.sarveshmohite.me";

export type Sent = "shared" | "copied" | "stopped";

/** Hands `what` to the share sheet, or copies the link. Closing the sheet is not an error. */
export async function send(what: { title: string; text: string; url?: string; files?: File[] }, nav: Pick<Navigator, "share" | "canShare" | "clipboard"> = navigator): Promise<Sent> {
  const all = { url: SITE, ...what };
  if (typeof nav.share === "function" && (!all.files || nav.canShare?.(all))) {
    try {
      await nav.share(all);
      return "shared";
    } catch (err) {
      if ((err as Error)?.name === "AbortError") return "stopped";
    }
  }
  await nav.clipboard.writeText(all.url);
  return "copied";
}

/** Whether a picture can go straight to the share sheet, as on most phones. */
export function canSendPictures(nav: Partial<Pick<Navigator, "share" | "canShare">> = navigator): boolean {
  return typeof nav.share === "function" && !!nav.canShare?.({ files: [new File([""], "sky.png", { type: "image/png" })] });
}
