// Always start from the source type size, never the length of the translated
// string. This keeps completed paragraphs stable as other results arrive.
export function fitOverlay(el, block, scale, target) {
  const chinese = /^zh(?:-|$)/i.test(target);
  const fits = (size) => {
    el.style.fontSize = size + "px";
    return (
      el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth
    );
  };

  let hi = block.size * scale * 1.1;
  el.style.lineHeight = "";
  el.style.textIndent = "";
  if (chinese) {
    // Quantize PDF font metrics in page units, before zoom. CJK glyphs occupy
    // more of the em square than Latin text. Keep headings at their own size.
    const points = Math.round(block.size * 2) / 2;
    hi = points * scale * (block.heading ? 1 : 0.94);
    if (block.indent) el.style.textIndent = block.indent * scale + "px";
    // Use spare space for leading. Tighten the lines before shrinking type.
    for (const leading of block.heading ? ["1.18"] : ["1.5", "1.38", "1.24"]) {
      el.style.lineHeight = leading;
      if (fits(hi)) return;
    }
  }

  // Only unusually dense Chinese blocks need the measured fallback. Keep
  // the existing fit-to-box behavior for other languages.
  let lo = 0;
  for (let i = 0; i < 7; i++) {
    const size = (lo + hi) / 2;
    if (fits(size)) lo = size;
    else hi = size;
  }
  el.style.fontSize = lo + "px";
}
