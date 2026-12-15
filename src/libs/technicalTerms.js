// Local, deterministic protection for technical terms. The source term is
// replaced before translation and restored afterwards, so this adds no
// document/chat context and does not depend on model glossary compliance.

const ALWAYS_PROTECTED_TERMS = [
  "3D Gaussian Splatting",
  "Gaussian Splatting",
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
    matches.push({ start: match.index, end: regex.lastIndex, value: match[0] });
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
export function protectTechnicalTerms(input, { pdfPaper = false } = {}) {
  const source = String(input ?? "");
  if (!source) return { text: source, terms: [], restore: (value) => value };

  const matches = [];
  // Literal paper terminology only. Web prose keeps its prompt-based policy.
  if (pdfPaper) collectMatches(source, /\btokens?\b/gi, matches);
  collectMatches(source, ALWAYS_PROTECTED_RE, matches);
  collectMatches(source, TECHNICAL_SHAPE_RE, matches);

  // Prefer the longest candidate at the same position, then discard overlaps.
  matches.sort((a, b) => a.start - b.start || b.end - a.end);
  const accepted = [];
  for (const candidate of matches) {
    if (
      accepted.length &&
      candidate.start < accepted[accepted.length - 1].end
    ) {
      continue;
    }
    accepted.push(candidate);
  }
  if (!accepted.length) {
    return { text: source, terms: [], restore: (value) => value };
  }

  const prefix = getPlaceholderPrefix(source);
  const terms = accepted.map(({ value }) => value);
  let cursor = 0;
  let protectedText = "";
  accepted.forEach((match, index) => {
    protectedText +=
      source.slice(cursor, match.start) + `{{${prefix}${index}}}`;
    cursor = match.end;
  });
  protectedText += source.slice(cursor);

  const placeholderRe = new RegExp(
    `\\{\\{\\s*${escapeRegex(prefix)}(\\d+)\\s*\\}\\}`,
    "g"
  );
  const restore = (value) => {
    if (typeof value !== "string") return value;
    return value.replace(placeholderRe, (placeholder, rawIndex) => {
      const term = terms[Number(rawIndex)];
      return term === undefined ? placeholder : term;
    });
  };

  return { text: protectedText, terms, restore };
}
