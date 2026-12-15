import { protectTechnicalTerms } from "./technicalTerms";

test.each([false, true])(
  "keeps TweenGS measurements visible and joins each number to its unit (paper: %s)",
  (pdfPaper) => {
    const result = protectTechnicalTerms(
      "TweenGS gains 2.53&nbsp;dB and recovers 0.99\u00a0dB of the 2.53\u202fdB. CUDA",
      { toLang: "zh-CN", pdfPaper }
    );
    expect(result.text).toBe(
      "{{KTT0}} gains 2.53 dB and recovers 0.99 dB of the 2.53 dB. {{KTT1}}"
    );
    expect(result.terms).toEqual(["TweenGS", "CUDA"]);
    const translated = result.restore(
      "{{KTT0}} 获得2.53  dB的提升，恢复了  2.53&nbsp;dB 中的0.99dB。"
    );
    expect(translated).toBe(
      "TweenGS 获得 2.53\u00a0dB 的提升，恢复了 2.53\u00a0dB 中的 0.99\u00a0dB。"
    );
    expect(result.restore(translated)).toBe(translated);
  }
);

test("formats quantities without changing signs, precision, markup or identifiers", () => {
  const result = protectTechnicalTerms(
    "At 30fps and 1,024&#160;Hz, latency is 8.00 ms. Change: −1.2 dB.",
    { toLang: "zh-TW" }
  );
  expect(result.text).toBe(
    "At 30 fps and 1,024 Hz, latency is 8.00 ms. Change: −1.2 dB."
  );
  expect(
    result.restore("以30fps輸出（1,024&#xA0;Hz），延時8.00 ms，變化為−1.2dB。")
  ).toBe(
    "以 30\u00a0fps 輸出（1,024\u00a0Hz），延時 8.00\u00a0ms，變化為 −1.2\u00a0dB。"
  );
  const untouched =
    "<i1>3DGS</i1> 1080p v1.2ms {3} x_30fps 10steps /30fps/test";
  expect(result.restore(untouched)).toBe(untouched);
});

test("keeps existing measurement handling for non-Chinese targets", () => {
  const source = "gain 2.53&nbsp;dB at 30fps";
  const result = protectTechnicalTerms(source, { toLang: "fr" });
  expect(result.restore(result.text)).toBe(source);
});

test.each([false, true])(
  "normalizes graphics primitives for Chinese prose (paper: %s)",
  (pdfPaper) => {
    const source =
      "4D Gaussian Splatting uses 4D Gaussians. Each Gaussian of the performer and the trained Gaussians render any viewpoint. 3D Gaussians remain distinct.";
    const result = protectTechnicalTerms(source, { pdfPaper, toLang: "zh-CN" });
    expect(result.terms).toEqual([
      "4D Gaussian Splatting",
      "4D Gaussian",
      "Gaussian",
      "Gaussian",
      "3D Gaussians",
    ]);
    expect(result.text).toContain("the trained {{KTT3}} render any viewpoint");
    expect(result.restore("训练好的 {{KTT3}} 可以渲染任意视角。")).toBe(
      "训练好的 Gaussian 可以渲染任意视角。"
    );
  }
);

test("keeps Gaussian adjectives translatable and other target languages unchanged", () => {
  const source =
    "Gaussian noise, Gaussian distribution and nonGaussian models.";
  expect(
    protectTechnicalTerms(source, { toLang: "zh-CN" }).terms
  ).not.toContain("Gaussian");
  const english = "4D Gaussians and trained Gaussians";
  const result = protectTechnicalTerms(english, { toLang: "fr" });
  expect(result.restore(result.text)).toBe(english);
});

test("a title label touching 3D does not break a multiword term", () => {
  const result = protectTechnicalTerms(
    "Title:3D Gaussian Splatting for Real-Time Rendering"
  );
  expect(result.text).toBe("Title:{{KTT0}} for Real-Time Rendering");
  expect(result.restore("用于实时渲染的 {{KTT0}}")).toBe(
    "用于实时渲染的 3D Gaussian Splatting"
  );
});

test.each([false, true])(
  "protects whole graphics terms in web and PDF text (paper: %s)",
  (pdfPaper) => {
    const text =
      "3D Gaussian Splatting uses 3D Gaussians, a 3D Gaussian and 3d\u00a0gaussians. Gaussian noise is different.";
    const value = protectTechnicalTerms(text, { pdfPaper });
    expect(value.terms).toEqual([
      "3D Gaussian Splatting",
      "3D Gaussians",
      "3D Gaussian",
      "3d\u00a0gaussians",
    ]);
    expect(value.text).toBe(
      "{{KTT0}} uses {{KTT1}}, a {{KTT2}} and {{KTT3}}. Gaussian noise is different."
    );
    expect(value.restore(value.text)).toBe(text);
    expect(
      protectTechnicalTerms("3D GaussiansExtra and x3D Gaussians").terms
    ).not.toContain("3D Gaussians");
  }
);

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
