// Runs inside a worker_thread with a memory cap (SECURITY §7.2).
// Plain .mjs so it loads without a TypeScript loader in the thread.
import { parentPort, workerData } from "node:worker_threads";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";

/** @param {unknown} err */
function errName(err) {
  return err && typeof err === "object" && "name" in err ? String(err.name) : "Error";
}

/** @param {Uint8Array} data @param {number} maxPages */
async function extract(data, maxPages) {
  const task = pdfjs.getDocument({
    data,
    isEvalSupported: false, // never compile PDF-supplied code
    disableFontFace: true, // no font loading
    useSystemFonts: false,
    enableXfa: false,
    stopAtErrors: false,
    verbosity: 0,
  });
  try {
    let doc;
    try {
      doc = await task.promise;
    } catch (err) {
      const name = errName(err);
      if (name === "PasswordException") return { ok: false, code: "encrypted" };
      return { ok: false, code: "invalid", detail: name };
    }
    const numPages = doc.numPages;
    if (numPages > maxPages) return { ok: false, code: "too_many_pages", numPages };
    const pages = [];
    for (let n = 1; n <= numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      let text = "";
      for (const item of content.items) {
        if (!("str" in item)) continue;
        text += item.str;
        text += item.hasEOL ? "\n" : " ";
      }
      pages.push({ page: n, text: text.replace(/[ \t]+\n/g, "\n").trim() });
      page.cleanup();
    }
    return { ok: true, numPages, pages };
  } finally {
    // pdfjs v6: the loading task owns the document lifecycle.
    await task.destroy().catch(() => {});
  }
}

const { data, maxPages } = workerData;
extract(data, maxPages)
  .then((result) => parentPort?.postMessage(result))
  .catch((err) => parentPort?.postMessage({ ok: false, code: "invalid", detail: errName(err) }));
