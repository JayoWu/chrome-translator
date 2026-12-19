// Large-number units can loop even when each stream chunk is only one character.
export function checkTranslationLoop(value, source, delta) {
  // Include a small overlap for repeated units split between chunks.
  const sample = delta ? value.slice(-delta.length - 24) : value;
  const run = sample?.match(/([亿億万萬兆])(?:\s*\1){5}/)?.[0];
  if (!run || source.includes(run)) return;
  const error = new Error(
    "AI translation stopped because the output was repeating."
  );
  error.name = "TranslationLoopError";
  error.isAIStreamTerminal = true;
  throw error;
}
