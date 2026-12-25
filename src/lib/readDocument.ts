// Reading a document's words on this computer, before anything is sent
// anywhere. PDF pages are kept apart, so the learner can choose which to use.

export interface ReadDocument {
  title: string;
  /** The words of each page; a text file is a single page. */
  pages: string[];
}

const MOST_BYTES = 80 * 1024 * 1024;
const MOST_PAGES = 1000;

export const DOCUMENT_TYPES = ".pdf,.txt,.md,.markdown";

export async function readDocument(file: File): Promise<ReadDocument> {
  if (file.size > MOST_BYTES) throw new Error("This file is larger than 80 MB. Try a single chapter.");
  const title = file.name.replace(/\.[^.]+$/, "");
  const pages = /\.pdf$/i.test(file.name) ? await pdfPages(await file.arrayBuffer()) : [tidyPage(await file.text())];
  if (!pages.some((p) => p.length > 40)) {
    throw new Error(
      /\.pdf$/i.test(file.name)
        ? "This PDF has no text in it: it looks scanned. Lumen can't read pictures of pages yet."
        : "There is nothing to read in this file."
    );
  }
  return { title, pages };
}

/** Even spacing, and no control characters. */
export const tidyPage = (text: string) =>
  text
    .replace(/\r\n?/g, "\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

async function pdfPages(data: ArrayBuffer): Promise<string[]> {
  // Loaded only when someone opens a PDF: it is larger than the rest of the app.
  const [pdfjs, { default: PdfWorker }] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?worker"),
  ]);
  const port = new PdfWorker();
  const worker = pdfjs.PDFWorker.create({ port });
  try {
    const doc = await pdfjs.getDocument({ data, worker, isEvalSupported: false }).promise.catch((e: Error) => {
      throw new Error(
        e.name === "PasswordException" ? "This PDF is locked with a password. Save an unlocked copy first." : "This file couldn't be opened as a PDF."
      );
    });
    const pages: string[] = [];
    for (let i = 1; i <= Math.min(doc.numPages, MOST_PAGES); i++) {
      const { items } = await (await doc.getPage(i)).getTextContent();
      pages.push(tidyPage(items.map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : "") : "")).join("")));
    }
    return pages;
  } finally {
    worker.destroy();
    port.terminate();
  }
}

export interface Excerpt {
  text: string;
  /** The last page that fitted, counted from 1. */
  to: number;
  /** That page itself was cut short. */
  cut: boolean;
}

/** Pages `from` to `to` (counted from 1), as many as fit in `room` characters. */
export function excerpt(pages: string[], from: number, to: number, room: number): Excerpt {
  let text = "";
  for (let n = from; n <= Math.min(to, pages.length); n++) {
    const next = text ? `${text}\n\n${pages[n - 1]}` : pages[n - 1];
    if (next.length > room) {
      return text ? { text, to: n - 1, cut: false } : { text: next.slice(0, room), to: n, cut: true };
    }
    text = next;
  }
  return { text, to: Math.min(to, pages.length), cut: false };
}
