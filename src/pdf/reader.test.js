import { extractParagraphs } from "./paragraphs";
import { isPdfTab, pdfUrl } from "./source";
import { translateBlocks } from "./translate";

const viewport = { width: 600, convertToViewportPoint: (x, y) => [x, 800 - y] };
function run(str, x, y, width = 235, height = 10) {
  return { str, transform: [height, 0, 0, height, x, 800 - y], height, width };
}

test("keeps two columns separate even when a taller heading overlaps the other column's baseline", () => {
  const items = [
    run("3D Gaussian Splatting", 60, 20, 492, 18),
    run("Our method renders at high resolu-", 60, 50),
    run("1 Introduction", 305, 60, 180, 14),
    run("tion with fast rendering", 60, 62),
    run("on consumer hardware.", 60, 74),
    run("Right column starts here", 305, 80),
    run("and stays separate", 305, 92),
    run("from the abstract.", 305, 104),
    run("2", 300, 780, 5),
  ];
  const blocks = extractParagraphs(items, viewport);
  expect(blocks.map((b) => b.text)).toEqual([
    "3D Gaussian Splatting",
    "Our method renders at high resolution with fast rendering on consumer hardware.",
    "1 Introduction",
    "Right column starts here and stays separate from the abstract.",
  ]);
  expect(blocks[1]).toMatchObject({ left: 60, right: 295 });
});
test("joins inline runs and CJK lines but omits standalone equations and emails", () => {
  const blocks = extractParagraphs(
    [
      run("Attention", 60, 50, 48),
      run("is all you need", 111, 50, 80),
      run("这是中文论文的第一行", 60, 110),
      run("和第二行。", 60, 122),
      run("X = Y + Z", 60, 145),
      run("test@example.com", 60, 200),
    ],
    viewport
  );
  expect(blocks.map((b) => b.text)).toEqual([
    "Attention is all you need",
    "这是中文论文的第一行和第二行。",
  ]);
  expect(extractParagraphs([], viewport)).toEqual([]);
});
test("keeps a wrapped final word in a widely spaced sentence", () => {
  const blocks = extractParagraphs(
    [
      run("The robot estimates the position of an", 60, 50),
      run("object.", 60, 67, 34),
      run("Another paragraph.", 60, 97),
    ],
    viewport
  );
  expect(blocks.map((b) => b.text)).toEqual([
    "The robot estimates the position of an object.",
    "Another paragraph.",
  ]);
});
test("keeps authors, table rows and display equations on the PDF canvas", () => {
  const blocks = extractParagraphs(
    [
      run("Learning from many views", 160, 90, 280, 18),
      run("Alice Chen", 160, 130, 80),
      run("John Smith", 360, 130, 80),
      run("University of Toronto", 210, 150, 180),
      run("Abstract", 270, 210, 60, 12),
      run("The robot uses 3DGS to model scenes.", 85, 240, 420),
      run("Method", 85, 310, 65),
      run("Accuracy", 300, 310, 75),
      run("X = Y + Z", 180, 370, 100),
      run("Figure 1: A robot.", 85, 475, 100),
    ],
    { ...viewport, height: 800 },
    1
  );
  expect(blocks.map((b) => b.text)).toEqual([
    "Learning from many views",
    "Abstract",
    "The robot uses 3DGS to model scenes.",
    "Figure 1: A robot.",
  ]);
  expect(blocks[0]).toMatchObject({ heading: true, centered: true });
});

test("preserves dense numeric tables and bibliographies while translating captions", () => {
  const blocks = extractParagraphs(
    [
      run("Table 1. Reconstruction error.", 60, 60),
      run("Mic Chair Ship Lego Drums", 60, 85),
      run("Ours 33.26 33.98 29.62 29.14 34.10", 60, 97),
      run("References", 60, 130, 100, 14),
      run("[1] Alice Chen. Robots. 2023.", 60, 150),
      run("In Proceedings of the Conference.", 73, 162),
      run("A Appendix", 60, 200, 120, 14),
    ],
    { ...viewport, height: 800 },
    3
  );
  expect(blocks.map((b) => b.text)).toEqual([
    "Table 1. Reconstruction error.",
    "References",
    "A Appendix",
  ]);
});

test("recognizes versioned arXiv papers and rejects unsupported URLs", () => {
  const check = (url) => isPdfTab({ id: 8, url });
  expect(check("https://arxiv.org/pdf/1706.03762v7#page=4")).toBe(true);
  expect(check("https://arxiv.org/abs/1706.03762")).toBe(false);
  expect(check("https://example.org/a.PDF?download=1")).toBe(true);
  expect(check("file:///C:/papers/a.pdf")).toBe(true);
  for (const value of [
    "file:///a.pdf",
    "data:application/pdf,invalid",
    "https://name:password@site/p.pdf",
    "chrome://settings/",
  ]) {
    expect(() => pdfUrl(value)).toThrow();
  }
});
const params = () => ({
  blocks: [{ text: "First" }, { text: "Next" }],
  api: { apiSlug: "ChatGPT", useContext: true, contextSize: 10 },
  fromLang: "auto",
  toLang: "zh-CN",
  done: {},
  signal: new AbortController().signal,
  onResult: jest.fn(),
});
test("retries only unfinished blocks and excludes document context and persistent cache", async () => {
  const opts = params();
  const translate = jest.fn().mockResolvedValue({ trText: "下一段" });
  await translateBlocks({
    ...opts,
    done: { 0: { text: "第一段" }, 1: { error: true } },
    translate,
  });
  expect(translate).toHaveBeenCalledTimes(1);
  expect(translate.mock.calls[0][0]).toMatchObject({
    text: "Next",
    apiSetting: { pdfPaper: true, useContext: false, contextSize: 0 },
    docInfo: {},
    useCache: false,
  });
  expect(opts.onResult).toHaveBeenCalledWith(1, { text: "下一段" });
});
test("stop prevents late stream output and queued work", async () => {
  const opts = params(),
    controller = new AbortController();
  const translate = jest.fn(async ({ onStreamChunk }) => {
    controller.abort();
    onStreamChunk({ isComplete: false, text: "late" });
    return { trText: "stale" };
  });
  await translateBlocks({ ...opts, signal: controller.signal, translate });
  expect(translate).toHaveBeenCalledTimes(1);
  expect(opts.onResult).not.toHaveBeenCalled();
});
