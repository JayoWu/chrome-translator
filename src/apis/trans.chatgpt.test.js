jest.mock("query-string", () => ({
  stringify: (obj) => new URLSearchParams(obj).toString(),
}));
jest.mock("@streamparser/json", () => ({ JSONParser: jest.fn() }));
jest.mock("../libs/fetch", () => ({
  fetchData: jest.fn(),
  fetchStream: jest.fn(),
}));
jest.mock("../libs/docInfo", () => ({ getDocInfo: () => ({}) }));
import { genTransReq, parseTransRes, handleTranslate } from "./trans";
import {
  DEFAULT_API_LIST,
  OPT_TRANS_CHATGPT,
  API_SPE_TYPES,
  resolveApiPromptSettings,
} from "../config";
const { fetchStream } = require("../libs/fetch");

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
});

test("the built-in ChatGPT article streams plain text with tone and glossary", async () => {
  const setting = resolveApiPromptSettings(
    DEFAULT_API_LIST.find((item) => item.apiType === OPT_TRANS_CHATGPT)
  );
  fetchStream.mockImplementationOnce(async function* () {
    for (const content of ["示例", "译文。"]) {
      yield JSON.stringify({ choices: [{ delta: { content } }] });
    }
  });
  const chunks = [];
  for await (const chunk of handleTranslate(["An <i1>example</i1>."], {
    apiSetting: { ...setting, streamRenderMode: "realtime", tone: "formal" },
    priority: "article",
    fromLang: "en",
    toLang: "zh-CN",
    from: "English",
    to: "Chinese",
    glossary: { example: "示例" },
  })) {
    chunks.push(chunk);
  }
  const request = JSON.parse(fetchStream.mock.calls[0][1].body);
  const prompt = request.messages.at(-1).content;
  expect(prompt).toContain("formal");
  expect(prompt).toContain("示例");
  expect(prompt).toContain("An <i1>example</i1>.");
  expect(prompt).not.toContain("JSON array");
  expect(chunks[0]).toMatchObject({ partialText: "示例", isComplete: false });
  expect(chunks.at(-1)).toMatchObject({ id: 0, result: ["示例译文。"] });
});
