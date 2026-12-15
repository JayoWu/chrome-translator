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

export function extractParagraphs(items, viewport) {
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
  return blocks.filter(({ text }) => {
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
