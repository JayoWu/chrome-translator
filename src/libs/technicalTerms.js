// Local, deterministic protection for technical terms. The source term is
// replaced before translation and restored afterwards, so this adds no
// document/chat context and does not depend on model glossary compliance.

const ALWAYS_PROTECTED_TERMS = [
  "Hugging Face",
  "Visual Studio Code",
  "Stable Diffusion",
  "GitHub Actions",
  "ROS 2",
  "ChatGPT",
  "OpenAI",
  "Codex",
  "PyTorch",
  "TensorFlow",
  "JavaScript",
  "TypeScript",
  "WebGPU",
  "WebGL",
  "CUDA",
  "3DGS",
  "NeRF",
  "SLAM",
  "LLM",
  "VLM",
  "RAG",
  "LoRA",
  "API",
  "SDK",
  "GPU",
  "CPU",
  "ROS",
  "C++",
  "C#",
  ".NET",
];

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const ALWAYS_PROTECTED_RE = new RegExp(
  `(?<![A-Za-z0-9_])(?:${ALWAYS_PROTECTED_TERMS.map(escapeRegex)
    .sort((a, b) => b.length - a.length)
    .join("|")})(?![A-Za-z0-9_])`,
  "g"
);

// Protect the whole phrase before the identifier matcher can isolate "3D".
// PDF line wraps and non-breaking spaces are common in paper titles.
const GAUSSIAN_TERM_RE =
  /(?<![A-Za-z0-9_])(?:(?:[234]D\s+)?Gaussian\s+Splatting|[234]D\s+Gaussians?)(?![A-Za-z0-9_])/gi;

// Bare graphics primitives are count nouns. Keep common statistical
// adjectives ("Gaussian noise", "Gaussian distribution") translatable.
const GAUSSIAN_NOUN_RE =
  /(?<![A-Za-z0-9_])(?:Gaussians|Gaussian(?=\s+(?:of|in|is|was|has|to|for|with|at|on|from|and|or)\b|[.,;:!?)]|$))(?![A-Za-z0-9_])/g;

// Keep quantities readable to the model. HTML serialization can turn a
// non-breaking space into "&nbsp;", and dB alone looks like a code identifier.
const GAP = String.raw`(?:[ \t\u00a0\u2009\u202f]|&(?:nbsp|#160|#x[aA]0);)*`;
const QUANTITY = String.raw`(?<![\w./])([+−-]?\d+(?:,\d{3})*(?:\.\d+)?)${GAP}(dB(?:m|FS)?|fps|FPS|[kMG]?Hz|[KMGT]i?B|[munµμ]?s|[cmnuµμ]?m|px)(?![\w/])`;
const QUANTITY_RE = new RegExp(QUANTITY, "g");
const CHINESE_QUANTITY_RE = new RegExp(
  String.raw`(?:(?<=\p{Script=Han})${GAP})?${QUANTITY}(?:${GAP}(?=\p{Script=Han}))?`,
  "gu"
);

function formatQuantities(text) {
  return text.replace(CHINESE_QUANTITY_RE, (match, number, unit, offset) => {
    const left = /\p{Script=Han}/u.test(text[offset - 1]) ? " " : "";
    const right = /\p{Script=Han}/u.test(text[offset + match.length])
      ? " "
      : "";
    return left + number + "\u00a0" + unit + right;
  });
}

// High-confidence shapes: mixed letters/numbers (3DGS, GPT-5.6), internal
// capitals (useEffect, PyTorch), and code-like identifiers (api_key, foo.bar).
const TECHNICAL_SHAPE_RE =
  /(?<![A-Za-z0-9_])(?:[A-Za-z]*\d[A-Za-z0-9]*(?:[.+_-][A-Za-z0-9]+)*|[a-z]+[A-Z][A-Za-z0-9]*|[A-Z][a-z0-9]+[A-Z][A-Za-z0-9]*|[A-Za-z][A-Za-z0-9]*(?:[_./:-][A-Za-z0-9]+)+)(?![A-Za-z0-9_])/g;

// Hyphenated prose and paired alternatives are common in abstracts. Keep
// explicit paths, command-line flags and inline code protected.
function isProseCompound(match) {
  const value = match[0];
  return (
    /^[A-Z]?[a-z]+(?:[-/][A-Z]?[a-z]+)+$/.test(value) &&
    value.indexOf("/") === value.lastIndexOf("/") &&
    !/[-/\\`]/.test(match.input[match.index - 1])
  );
}

// Keep the translator's paired tags (e.g. <i1> and </i1>) intact.
function isPlaceholderTag(match) {
  const { input, index } = match;
  return (
    input[index + match[0].length] === ">" &&
    (input.endsWith("<", index) || input.endsWith("</", index)) &&
    /^[A-Za-z]+\d+$/.test(match[0])
  );
}

function collectMatches(text, regex, matches) {
  regex.lastIndex = 0;
  let match;
  while ((match = regex.exec(text))) {
    // A bare number also matches the index in a page placeholder like {3}.
    if (
      regex === TECHNICAL_SHAPE_RE &&
      (/^[\d.]+$/.test(match[0]) ||
        isPlaceholderTag(match) ||
        isProseCompound(match))
    )
      continue;
    matches.push({
      start: match.index,
      end: regex.lastIndex,
      value: regex === QUANTITY_RE ? match[1] + " " + match[2] : match[0],
      quantity: regex === QUANTITY_RE,
    });
    if (match[0].length === 0) regex.lastIndex += 1;
  }
}

function getPlaceholderPrefix(text) {
  let prefix = "KTT";
  while (
    new RegExp(`\\{\\{\\s*${escapeRegex(prefix)}\\d+\\s*\\}\\}`).test(text)
  ) {
    prefix += "X";
  }
  return prefix;
}

/**
 * Protect technical terms in one source segment and return a restoration
 * function for complete or streaming translations.
 */
export function protectTechnicalTerms(
  input,
  { pdfPaper = false, toLang = "" } = {}
) {
  const source = String(input ?? "");
  if (!source) return { text: source, terms: [], restore: (value) => value };

  const matches = [];
  // Literal paper terminology only. Web prose keeps its prompt-based policy.
  if (pdfPaper) collectMatches(source, /\btokens?\b/gi, matches);
  collectMatches(source, GAUSSIAN_TERM_RE, matches);
  const chinese = /^zh(?:-|$)/i.test(toLang);
  if (chinese) {
    collectMatches(source, GAUSSIAN_NOUN_RE, matches);
    collectMatches(source, QUANTITY_RE, matches);
  }
  collectMatches(source, ALWAYS_PROTECTED_RE, matches);
  collectMatches(source, TECHNICAL_SHAPE_RE, matches);

  // Prefer longer matches. A label such as "Title:3D Gaussian Splatting"
  // can look like a single identifier ending inside the named phrase.
  matches.sort((a, b) => a.start - b.start || b.end - a.end);
  const accepted = [];
  for (const candidate of matches) {
    const previous = accepted.at(-1);
    if (previous && candidate.start < previous.end) {
      if (candidate.end > previous.end && /\s/.test(candidate.value)) {
        accepted[accepted.length - 1] = candidate;
      }
      continue;
    }
    accepted.push(candidate);
  }
  if (!accepted.length) {
    return { text: source, terms: [], restore: (value) => value };
  }

  const prefix = getPlaceholderPrefix(source);
  const terms = [];
  let hasQuantities = false;
  let cursor = 0;
  let protectedText = "";
  for (const { start, end, value, quantity } of accepted) {
    protectedText += source.slice(cursor, start);
    cursor = end;
    if (quantity) {
      hasQuantities = true;
      protectedText += value;
      continue;
    }
    protectedText += `{{${prefix}${terms.length}}}`;
    // Preserve the established full phrase "3D Gaussians". In Chinese prose
    // the standalone noun and TweenGS's 4D primitives use the singular.
    if (chinese && /^(?:4D\s+)?Gaussians$/i.test(value)) {
      terms.push(value.slice(0, -1));
    } else {
      terms.push(value);
    }
  }
  protectedText += source.slice(cursor);

  const placeholderRe = new RegExp(
    `\\{\\{\\s*${escapeRegex(prefix)}(\\d+)\\s*\\}\\}`,
    "g"
  );
  const restore = (value) => {
    if (typeof value !== "string") return value;
    const formatted = hasQuantities ? formatQuantities(value) : value;
    return formatted.replace(placeholderRe, (placeholder, rawIndex) => {
      const term = terms[Number(rawIndex)];
      return term === undefined ? placeholder : term;
    });
  };

  return { text: protectedText, terms, restore };
}
