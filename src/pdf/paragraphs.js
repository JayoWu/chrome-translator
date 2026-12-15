// Work in unscaled viewport coordinates. Tiny baseline shifts often mean
// inline subscripts, while a large horizontal gap usually separates columns.
function collectLines(items, viewport) {
  const runs = [];
  for (const item of items) {
    if (!item.str?.trim() || !item.height) continue;
    const [a, b, , , x, y] = item.transform;
    const [left, base] = viewport.convertToViewportPoint(x, y);
    const [end, bottom] = viewport.convertToViewportPoint(x + a, y + b);
    if (Math.abs(bottom - base) > Math.abs(end - left)) continue;
    runs.push({
      left,
      base,
      right: left + item.width,
      size: item.height,
      text: item.str.trim(),
    });
  }
  runs.sort((a, b) => a.base - b.base);
  const rows = [];
  for (const run of runs) {
    let row = rows.at(-1);
    if (!row || run.base - row.base > Math.max(run.size, row.size) * 0.41) {
      row = { ...run, runs: [] };
      rows.push(row);
    }
    if (run.size > row.size) {
      row.size = run.size;
      row.base = run.base;
    }
    row.runs.push(run);
  }
  const lines = [];
  for (const row of rows) {
    let line;
    for (const run of row.runs.sort((a, b) => a.left - b.left)) {
      const gap = run.left - (line?.right ?? 0);
      const gutter =
        line &&
        line.right < viewport.width / 2 &&
        run.left > viewport.width / 2 &&
        gap > Math.min(line.size, run.size) * 0.85;
      if (!line || gutter || gap > row.size * 1.55) {
        line = { ...run };
        lines.push(line);
      } else {
        if (run.size > line.size) {
          line.size = run.size;
          line.base = run.base;
        }
        if (gap > row.size * 0.12 && !/^[,.;:!?，。]/.test(run.text))
          line.text += " ";
        line.text += run.text;
        line.right = Math.max(line.right, run.right);
      }
    }
  }
  return lines;
}

// Treat full-width headings/figures as boundaries between column regions.
function readingOrder(lines, width) {
  const mid = width / 2;
  const left = (l) => l.right <= mid + 1;
  const right = (l) => l.left >= mid - 1;
  const long = (l) => l.right - l.left > width * 0.21;
  const enough = (side) => lines.filter((l) => side(l) && long(l)).length >= 3;
  if (!enough(left) || !enough(right)) return lines;
  let region = [];
  const result = [];
  function flush() {
    result.push(...region.filter(left), ...region.filter((l) => !left(l)));
    region = [];
  }
  for (const l of lines) {
    if (left(l) || right(l)) region.push(l);
    else {
      flush();
      result.push(l);
    }
  }
  flush();
  return result;
}

function joinLines(a, b) {
  if (/[a-z]-$/.test(a) && /^[a-z]/.test(b)) return a.slice(0, -1) + b;
  if (/[\u3000-\u9fff-]$/.test(a) || /^[\u3000-\u9fff]/.test(b)) return a + b;
  return a + " " + b;
}

// Preserve the printed byline, figure labels and table cells on the canvas.
// Only infer a byline when we can find both a title and a body boundary.
function paperBlocks(blocks, viewport, number) {
  const { width, height } = viewport;
  const title =
    number === 1 &&
    blocks
      .filter((b) => b.top < height * 0.3 && b.text.length >= 8)
      .sort((a, b) => b.size - a.size)[0];
  const body =
    title &&
    blocks
      .filter(
        (b) =>
          b.top > title.bottom &&
          (/^(?:abstract\b|摘要|(?:fig(?:ure)?\.|figure)\s*\d|1\s+introduction)/i.test(
            b.text
          ) ||
            (b.text.length > 140 && !/[∗†@]/.test(b.text)))
      )
      .sort((a, b) => a.top - b.top)[0];
  const hasByline =
    body &&
    blocks.some(
      (b) =>
        b.top > title.bottom &&
        b.top < body.top &&
        (/[∗†@]/.test(b.text) ||
          /^(?:[\p{Lu}][\p{L}.-]+\s+){1,3}[\p{Lu}][\p{L}.-]+[\d,*]*$/u.test(
            b.text
          ))
    );
  // Repeated numeric columns and their compact header are part of a table.
  const tableRows = new Set();
  blocks.forEach((block, i) => {
    if (!/(?:\b\d+(?:\.\d+)?%?\s+){4}/.test(block.text)) return;
    tableRows.add(block);
    const header = blocks[i - 1];
    if (
      header &&
      header.size <= block.size * 1.05 &&
      Math.abs(block.top - header.bottom) < block.size &&
      Math.min(
        Math.abs(header.left - block.left),
        Math.abs(header.right - block.right)
      ) < block.size &&
      header.text.length < 100 &&
      !/^Table\b/i.test(header.text)
    )
      tableRows.add(header);
  });
  const numberedEntry = /^\[\d+\]\s+[A-Z]/;
  const bibliography =
    blocks.filter((b) => numberedEntry.test(b.text)).length >= 2;
  let inReferences = false,
    addressEnd = 0;
  return blocks.filter((b) => {
    const { text, top, left, right, size } = b;
    if (tableRows.has(b)) return false;
    if (/^(?:references|bibliography|参考文献)$/i.test(text))
      inReferences = true;
    else if (
      /^(?:[Aa]ppendix\b|APPENDIX\b|[A-Z]\.?\s+[A-Z]|附录)/.test(text) &&
      size >= 10
    )
      inReferences = false;
    else if (inReferences || (bibliography && numberedEntry.test(text))) {
      inReferences = true;
      return false;
    }
    if (
      hasByline &&
      top > title.bottom &&
      top < body.top &&
      size < title.size * 0.95
    )
      return false;
    if (
      /^Authors[’'] addresses:/i.test(text) ||
      (addressEnd && Math.abs(top - addressEnd) < size * 0.55)
    ) {
      addressEnd = b.bottom;
      return false;
    }
    if (
      /@|^ACM (?:Reference Format|Trans\.)|^\d+:\d+\s*•|•\s*\d+:\d+$/i.test(
        text
      )
    )
      return false;
    if (text.length < 90 && (top < height * 0.045 || top > height * 0.94))
      return false;
    const heading =
      /^(?:\d+(?:\.\d+)*\.?\s+[A-Z]|abstract\b|references\b|摘要)/i.test(text);
    if (!heading && text.length < 65 && b !== title) {
      if (/^(?:[\d(]|[A-Za-z]\()|[∑∏∫√≈≃=∈]|\d\s*(?:fps|ms)\b/i.test(text))
        return false;
      if (
        blocks.some(
          (other) =>
            other !== b &&
            Math.abs(other.top - top) < size * 0.65 &&
            (other.right <= left || other.left >= right) &&
            (right - left < width * 0.24 ||
              other.right - other.left < width * 0.24) &&
            other.text.length < 90
        )
      )
        return false;
    }
    b.heading = heading || (b === title && !!body);
    b.centered =
      Math.abs(left + right - width) < size * 2 &&
      (b.heading || b.bottom - top < size * 1.5);
    return true;
  });
}

export function extractParagraphs(items, viewport, number) {
  const lines = readingOrder(collectLines(items, viewport), viewport.width);
  const blocks = [];
  let prev;
  for (const line of lines) {
    const { left, right, base, size, text } = line;
    const last = blocks.at(-1);
    const starts = /^(?:[•●▪]|\[\d+\]\s|(?:\d+\.)+\d*\s)/.test(text);
    const gap = base - (prev?.base ?? 0);
    if (
      last &&
      !starts &&
      gap > size * 0.55 &&
      (gap < size * 1.48 ||
        (gap < size * 1.95 &&
          !/[.?!:。！？：]$/.test(prev.text) &&
          /^[\p{Ll}\u3400-\u9fff]/u.test(text))) &&
      Math.abs(size - prev.size) < size * 0.14 &&
      (Math.abs(left - last.left) < size * 1.1 ||
        Math.abs(left + right - last.left - last.right) < size) &&
      prev.right - prev.left > size * 10 &&
      !/@/.test(text + prev.text) &&
      last.text.length + text.length < 1800
    ) {
      last.text = joinLines(last.text, text);
      last.left = Math.min(last.left, left);
      last.right = Math.max(last.right, right);
      last.bottom = base + size * 0.22;
    } else {
      blocks.push({
        text,
        left,
        right,
        top: base - size,
        bottom: base + size * 0.22,
        size,
      });
    }
    prev = line;
  }
  const candidates = number ? paperBlocks(blocks, viewport, number) : blocks;
  return candidates.filter(({ text }) => {
    if (
      /^(?:https?:\/\/|www\.)/i.test(text) ||
      text.split(/\s+/).every((s) => s.includes("@"))
    )
      return false;
    if (text.includes("=") && !/[a-zA-Z]{3,}\s+[a-zA-Z]{3,}/.test(text))
      return false;
    if (
      /^[a-zA-Z]{1,3}$/.test(text) &&
      !/^(AI|ML|NLP|GPU|CPU|API)$/i.test(text)
    )
      return false;
    return (
      /\p{L}{2,}|[\u3000-\u9fff]/u.test(text) &&
      !/^[a-zA-Z]_[a-zA-Z]$/.test(text)
    );
  });
}
