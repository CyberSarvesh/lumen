import { describe, expect, it, vi } from "vitest";
import { canSendPictures, send, SITE } from "../sendLink";

const clipboard = () => ({ writeText: vi.fn(async () => {}) }) as unknown as Clipboard;
const what = { title: "Lumen", text: "Look" };

describe("passing Lumen on", () => {
  it("uses the share sheet where there is one", async () => {
    const nav = { share: vi.fn(async () => {}), canShare: () => true, clipboard: clipboard() };
    expect(await send(what, nav)).toBe("shared");
    expect(nav.share).toHaveBeenCalledWith({ ...what, url: SITE });
    expect(nav.clipboard.writeText).not.toHaveBeenCalled();
  });

  it("copies the link where there isn't, or when the sheet fails", async () => {
    const plain = { clipboard: clipboard() } as unknown as Navigator;
    expect(await send(what, plain)).toBe("copied");
    expect(plain.clipboard.writeText).toHaveBeenCalledWith(SITE);
    const broken = { share: vi.fn(async () => Promise.reject(new Error("no"))), canShare: () => true, clipboard: clipboard() };
    expect(await send(what, broken)).toBe("copied");
  });

  it("does nothing more when the sheet is closed", async () => {
    const nav = { share: vi.fn(async () => Promise.reject(Object.assign(new Error("closed"), { name: "AbortError" }))), canShare: () => true, clipboard: clipboard() };
    expect(await send(what, nav)).toBe("stopped");
    expect(nav.clipboard.writeText).not.toHaveBeenCalled();
  });

  it("knows when a picture can't go", () => {
    expect(canSendPictures({})).toBe(false);
    expect(canSendPictures({ share: async () => {}, canShare: () => false })).toBe(false);
    expect(canSendPictures({ share: async () => {}, canShare: () => true })).toBe(true);
  });
});
