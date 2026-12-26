// Lumen's two typefaces, for the box: it can't load a file, so they go in as data.
import sans from "@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2?url";
import serif from "@fontsource-variable/newsreader/files/newsreader-latin-wght-normal.woff2?url";

const face = async (family: string, weights: string, url: string) => {
  const blob = await (await fetch(url)).blob();
  const data = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^;,]*/, "data:font/woff2"));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
  return `@font-face{font-family:"${family}";font-weight:${weights};src:url(${data}) format("woff2")}`;
};

let kept: Promise<string> | null = null;
/** Read once. Without them a plugin falls back to the system's typefaces. */
export const boxFonts = () =>
  (kept ??= Promise.all([face("Instrument Sans", "400 700", sans), face("Newsreader", "200 800", serif)])
    .then((f) => f.join(""))
    .catch(() => ""));
