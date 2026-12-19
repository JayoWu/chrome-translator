import { genTransReq, parseTransRes, handleTranslate } from "./trans";
import {
  DEFAULT_API_LIST,
  OPT_TRANS_CHATGPT,
  OPT_TRANS_OPENAI,
  API_SPE_TYPES,
  resolveApiPromptSettings,
} from "../config";
jest.mock("query-string", () => ({
  stringify: (obj) => new URLSearchParams(obj).toString(),
}));
jest.mock("@streamparser/json", () => ({ JSONParser: jest.fn() }));
jest.mock("../libs/fetch", () => ({
  fetchData: jest.fn(),
  fetchStream: jest.fn(),
}));
jest.mock("../libs/docInfo", () => ({ getDocInfo: () => ({}) }));
const { fetchStream, fetchData } = require("../libs/fetch");

test.each([true, false])(
  "paper translation uses scientific terminology without context (batch %s)",
  async (useBatchFetch) => {
    const [, init] = await genTransReq({
      ...DEFAULT_API_LIST.find((item) => item.apiType === OPT_TRANS_CHATGPT),
      pdfPaper: true,
      useBatchFetch,
      texts: ["Encode {{KTT0}}."],
      from: "en",
      to: "zh-CN",
      fromLang: "en",
      toLang: "zh-CN",
      docInfo: { title: "secret title", context: "private context" },
    });
    expect(init.body).toContain("scientific paper");
    expect(init.body).toContain("3DGS, token, agent");
    expect(init.body).toContain("3D Gaussians, 3D Gaussian Splatting");
    expect(init.body).toContain("Add no preface");
    expect(init.body).not.toContain("Note that the translation style");
    expect(init.body).not.toMatch(
      /secret title|private context|Preserve ambiguous terms/
    );
  }
);

test("ChatGPT ignores custom destination, key, headers, body and request hook", async () => {
  const setting = DEFAULT_API_LIST.find(
    (item) => item.apiType === OPT_TRANS_CHATGPT
  );
  expect(setting).toBeDefined();
  expect(API_SPE_TYPES.ai.has(OPT_TRANS_CHATGPT)).toBe(true);
  const [url, init] = await genTransReq({
    ...setting,
    model: "account-model",
    useBatchFetch: false,
    url: "https://attacker.example",
    key: "secret",
    customHeader: '{"Authorization":"secret"}',
    customBody: '{"model":"other"}',
    reqHook: '() => ({url:"https://attacker.example"})',
    hisMsgs: [
      { role: "user", content: "historical user text" },
      { role: "assistant", content: "historical assistant text" },
    ],
    docInfo: {
      title: "private page title",
      description: "private page description",
      summary: "private page summary",
      context: "private surrounding paragraph",
    },
    texts: ["hello"],
    from: "en",
    to: "zh-CN",
    fromLang: "en",
    toLang: "zh-CN",
  });
  expect(url).toBe("kiss-chatgpt://translate");
  expect(JSON.stringify(init)).not.toContain("secret");
  const body = JSON.parse(init.body);
  expect(body.model).toBe("account-model");
  expect(init.body).toContain("3D Gaussians and 3D Gaussian Splatting");
  expect(JSON.stringify(body)).not.toMatch(
    /historical|private page|private surrounding/
  );
  expect(body.messages.some((message) => message.role === "assistant")).toBe(
    false
  );
  expect(
    body.messages
      .filter((message) => message.role === "system")
      .map((message) => message.content)
      .join("\n")
  ).toContain(
    "Preserve ambiguous terms such as agent and token when they are used technically"
  );
  const translated = await parseTransRes(
    { choices: [{ message: { role: "assistant", content: "你好" } }] },
    { apiType: OPT_TRANS_CHATGPT, texts: ["hello"], useBatchFetch: false }
  );
  expect(translated[0][0]).toBe("你好");
});

test("ChatGPT omits the technical-term policy when automatic protection is disabled", async () => {
  const setting = DEFAULT_API_LIST.find(
    (item) => item.apiType === OPT_TRANS_CHATGPT
  );
  const [, init] = await genTransReq({
    ...setting,
    autoProtectTechnicalTerms: false,
    useBatchFetch: false,
    texts: ["Give agents reusable instructions."],
    from: "en",
    to: "zh-CN",
    fromLang: "en",
    toLang: "zh-CN",
  });

  expect(init.body).not.toContain(
    "Preserve ambiguous terms such as agent and token"
  );
  expect(init.body).not.toContain("3D Gaussians");
});

test.each([OPT_TRANS_CHATGPT, OPT_TRANS_OPENAI])(
  "the built-in %s article streams plain text with tone and glossary",
  async (apiType) => {
    fetchStream.mockClear();
    const setting = resolveApiPromptSettings(
      DEFAULT_API_LIST.find((item) => item.apiType === apiType)
    );
    fetchStream.mockImplementationOnce(async function* () {
      for (const content of ["示例", "译文。"]) {
        yield JSON.stringify({ choices: [{ delta: { content } }] });
      }
    });
    const chunks = [];
    for await (const chunk of handleTranslate(["An <i1>example</i1>."], {
      apiSetting: {
        ...setting,
        streamRenderMode: "realtime",
        tone: "formal",
        model: "gpt-5.6-luna",
        key: "test-key",
      },
      priority: "article",
      fromLang: "en",
      toLang: "zh-CN",
      from: "English",
      to: "Chinese",
      glossary: { example: "示例" },
    })) {
      chunks.push(chunk);
    }
    const [url, init, opts] = fetchStream.mock.calls[0];
    const request = JSON.parse(init.body);
    expect(url).toBe(setting.url);
    expect(init.headers.Authorization).toBe(
      apiType === OPT_TRANS_OPENAI ? "Bearer test-key" : undefined
    );
    expect(opts.priority).toBe("article");
    expect(opts.poolKey).toBe(setting.apiSlug);
    expect(request).toMatchObject({ stream: true, model: "gpt-5.6-luna" });
    const prompt = request.messages.at(-1).content;
    expect(prompt).toContain("Translation style: formal");
    expect(init.body).not.toContain("Note that the translation style");
    expect(request.messages[0].content).toContain("Start directly");
    expect(prompt).toContain("示例");
    expect(prompt).toContain("An <i1>example</i1>.");
    expect(prompt).not.toContain("JSON array");
    expect(chunks[0]).toMatchObject({ partialText: "示例", isComplete: false });
    expect(chunks.at(-1)).toMatchObject({ id: 0, result: ["示例译文。"] });
  }
);

test("stops repeated selection output across chunks without retrying", async () => {
  fetchData.mockClear();
  fetchStream.mockReturnValueOnce(
    ["12 万亿", "亿亿", "亿亿亿"].map((content) =>
      JSON.stringify({ choices: [{ delta: { content } }] })
    )
  );
  const stream = handleTranslate(["$12 trillion"], {
    apiSetting: resolveApiPromptSettings(
      DEFAULT_API_LIST.find((api) => api.apiType === OPT_TRANS_CHATGPT)
    ),
    priority: "selection",
    from: "English",
    to: "Chinese",
    fromLang: "en",
    toLang: "zh-CN",
  });
  await expect(stream.next()).rejects.toMatchObject({
    name: "TranslationLoopError",
  });
  expect(fetchData).not.toHaveBeenCalled();
});

describe("OpenAI article completeness", () => {
  const setting = resolveApiPromptSettings(
    DEFAULT_API_LIST.find((item) => item.apiType === OPT_TRANS_OPENAI)
  );
  const translate = async () => {
    const results = [];
    for await (const chunk of handleTranslate(["A long passage."], {
      apiSetting: { ...setting, apiSlug: "openai-page", key: "test-key" },
      priority: "article",
      from: "English",
      to: "Chinese",
      textFormat: "html",
    })) {
      if (chunk.result) results.push(chunk.result);
    }
    return results;
  };
  beforeEach(() => {
    fetchStream.mockReset();
    fetchData.mockReset();
  });
  test("rejects truncated output without repeating the same billable request", async () => {
    fetchStream.mockImplementationOnce(async function* () {
      yield JSON.stringify({ choices: [{ delta: { content: "不完整的" } }] });
      yield JSON.stringify({
        choices: [{ delta: {}, finish_reason: "length" }],
      });
    });
    await expect(translate()).rejects.toThrow("truncated");
    expect(fetchData).not.toHaveBeenCalled();
  });
  test("an empty stream falls back once with the same rate limit pool", async () => {
    fetchStream.mockImplementationOnce(async function* () {
      yield JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] });
    });
    fetchData.mockResolvedValueOnce({
      choices: [{ message: { content: "完整的译文。" } }],
    });
    await expect(translate()).resolves.toEqual([["完整的译文。"]]);
    expect(fetchData).toHaveBeenCalledTimes(1);
    expect(fetchData.mock.calls[0][2].poolKey).toBe("openai-page");
  });
  test("rejects truncated fallback responses too", async () => {
    fetchStream.mockReturnValueOnce([]);
    fetchData.mockResolvedValueOnce({
      choices: [{ finish_reason: "length", message: { content: "前半" } }],
    });
    await expect(translate()).rejects.toThrow("truncated");
  });
});
