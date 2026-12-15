import { protectTechnicalTerms } from "./technicalTerms";

test("paper-specific literal terms keep their source case and word boundaries", () => {
  const text = "3dgs token Tokens 3DGS token_id tokenizer";
  const value = protectTechnicalTerms(text, { pdfPaper: true });
  expect(value.terms).toEqual(["3dgs", "token", "Tokens", "3DGS", "token_id"]);
  expect(value.restore(value.text)).toBe(text);
});

test("leaves ambiguous agent and token terms for the model to judge", () => {
  const protectedValue = protectTechnicalTerms(
    "Give agents reusable instructions and supporting files. Count input tokens."
  );

  expect(protectedValue.terms).toEqual([]);
  expect(protectedValue.text).toBe(
    "Give agents reusable instructions and supporting files. Count input tokens."
  );
});

test("does not preserve ambiguous terms in ordinary language", () => {
  const protectedValue = protectTechnicalTerms(
    "The travel agent gave me a token of appreciation."
  );

  expect(protectedValue.terms).toEqual([]);
  expect(protectedValue.text).toBe(
    "The travel agent gave me a token of appreciation."
  );
});

test("leaves hyphenated words and paired alternatives in abstracts translatable", () => {
  const source =
    "Real-Time rendering achieves state-of-the-art results for real-time novel-view synthesis with optimization/density control.";
  const result = protectTechnicalTerms(source);

  expect(result.text).toBe(source);
  expect(result.terms).toEqual([]);
});

test("preserves paragraph placeholders without wrapping their numbers again", () => {
  const source = "Text{1} with {{2}}, [3], 30 fps and 1080p output.";
  const result = protectTechnicalTerms(source);
  expect(result.terms).toEqual(["1080p"]);
  expect(result.restore(result.text)).toBe(source);
});

test("keeps numbered page tags intact while protecting terms in their text", () => {
  const source = "<i1>Text</i1> <a22>CUDA</a22> and i1";
  const result = protectTechnicalTerms(source);
  expect(result.text).toBe("<i1>Text</i1> <a22>{{KTT0}}</a22> and {{KTT1}}");
  expect(result.terms).toEqual(["CUDA", "i1"]);
  expect(result.restore(result.text)).toBe(source);
});

test("still protects technical names, paths, flags and inline code", () => {
  const source =
    "Run GPT-5.6 with CUDA-enabled tooling in /usr/local/bin or ./src/tools using src/my-file.js, --dry-run and `git-lfs`.";
  const result = protectTechnicalTerms(source);

  expect(result.terms).toEqual([
    "GPT-5.6",
    "CUDA-enabled",
    "usr/local/bin",
    "src/tools",
    "src/my-file.js",
    "dry-run",
    "git-lfs",
  ]);
  expect(result.restore(result.text)).toBe(source);
});

test("protects technical names and identifier shapes without a manual list", () => {
  const protectedValue = protectTechnicalTerms(
    "Train 3DGS with PyTorch on GPU and call useEffect from api_client.v2."
  );

  expect(protectedValue.terms).toEqual([
    "3DGS",
    "PyTorch",
    "GPU",
    "useEffect",
    "api_client.v2",
  ]);
  expect(protectedValue.restore(protectedValue.text)).toBe(
    "Train 3DGS with PyTorch on GPU and call useEffect from api_client.v2."
  );
});

test("restores placeholders even when the model inserts spaces", () => {
  const protectedValue = protectTechnicalTerms("Use ChatGPT and CUDA.");
  expect(protectedValue.restore("使用 {{ KTT0 }} 和 {{KTT1}}。")).toBe(
    "使用 ChatGPT 和 CUDA。"
  );
});
