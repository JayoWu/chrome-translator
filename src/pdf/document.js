import { browser } from "../libs/browser";
import { extractParagraphs } from "./paragraphs";
import { readPdf } from "./source";

const asset = (path) => browser.runtime.getURL("pdfjs/" + path);

export async function openDocument(source, signal) {
  const [pdf, data] = await Promise.all([
    import(/* webpackIgnore: true */ asset("build/pdf.min.mjs")),
    readPdf(source, signal),
  ]);
  signal.throwIfAborted();
  pdf.GlobalWorkerOptions.workerSrc = asset("build/pdf.worker.min.mjs");
  const task = pdf.getDocument({
    data,
    cMapUrl: asset("cmaps/"),
    cMapPacked: true,
    standardFontDataUrl: asset("standard_fonts/"),
    wasmUrl: asset("wasm/"),
    useWasm: false,
    isEvalSupported: false,
    enableXfa: false,
    maxImageSize: 24000000,
    canvasMaxAreaInBytes: 64000000,
  });
  signal.addEventListener("abort", () => void task.destroy(), { once: true });
  const doc = await task.promise;
  const firstView = (await doc.getPage(1)).getViewport({ scale: 1 });
  const pages = new Map();
  return {
    count: doc.numPages,
    aspect: firstView.width / firstView.height,
    TextLayer: pdf.TextLayer,
    page(number) {
      if (!pages.has(number)) {
        const pending = doc.getPage(number).then(async (page) => {
          const content = await page.getTextContent();
          const viewport = page.getViewport({ scale: 1 });
          return {
            page,
            content,
            viewport,
            blocks: extractParagraphs(content.items, viewport, number),
          };
        });
        pages.set(number, pending);
        pending.catch(() => pages.delete(number));
        // Retain only a few text layers. Translation results are stored separately.
        if (pages.size > 4) pages.delete(pages.keys().next().value);
      }
      return pages.get(number);
    },
  };
}
