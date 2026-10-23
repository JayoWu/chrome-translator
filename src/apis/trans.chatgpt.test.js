jest.mock("query-string", () => ({
  stringify: (obj) => new URLSearchParams(obj).toString(),
}));
jest.mock("@streamparser/json", () => ({ JSONParser: jest.fn() }));
jest.mock("../libs/fetch", () => ({
  fetchData: jest.fn(),
  fetchStream: jest.fn(),
}));
jest.mock("../libs/docInfo", () => ({ getDocInfo: () => ({}) }));
import { genTransReq, parseTransRes } from "./trans";
import { DEFAULT_API_LIST, OPT_TRANS_CHATGPT, API_SPE_TYPES } from "../config";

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
