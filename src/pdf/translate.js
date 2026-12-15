export async function translateBlocks({
  blocks,
  api,
  fromLang,
  toLang,
  signal,
  translate,
  onResult,
  done,
}) {
  let cursor = 0;
  async function worker() {
    while (!signal.aborted && cursor < blocks.length) {
      const index = cursor++;
      if (done[index]?.text) continue;
      try {
        const result = await translate({
          text: blocks[index].text,
          fromLang,
          toLang,
          apiSetting: {
            ...api,
            pdfPaper: true,
            useContext: false,
            contextSize: 0,
          },
          docInfo: {},
          textFormat: "text",
          signal,
          priority: "viewport",
          useCache: false,
          onStreamChunk(chunk) {
            if (
              !signal.aborted &&
              chunk.isComplete === false &&
              typeof chunk.text === "string"
            ) {
              onResult(index, { partial: chunk.text });
            }
          },
        });
        if (!signal.aborted) onResult(index, { text: result.trText });
      } catch (error) {
        if (!signal.aborted) onResult(index, { error: true });
      }
    }
  }
  // Bound queue depth even for pages with hundreds of small text items.
  await Promise.all(
    Array.from({ length: Math.min(12, blocks.length) }, worker)
  );
}
