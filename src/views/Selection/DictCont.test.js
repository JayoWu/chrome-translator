/* eslint-disable testing-library/no-container, testing-library/no-unnecessary-act */
import { act } from "react";
import { createRoot } from "react-dom/client";
import DictCont from "./DictCont";
import { apiDict, apiMicrosoftDict, apiYoudaoDict } from "../../apis";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock("../../apis", () => ({
  apiDict: jest.fn(),
  apiMicrosoftDict: jest.fn(),
  apiYoudaoDict: jest.fn(),
}));

jest.mock("../../hooks/I18n", () => ({
  useI18n: () => (key, fallback) =>
    key === "dictionary_try_other" ? "Try {name}" : fallback || key,
}));

jest.mock("./AudioBtn", () => ({
  AudioBtn: () => null,
  BaiduAudioBtn: () => null,
  BrowserTtsBtn: ({ text }) => `Speak ${text}`,
}));

jest.mock("./CopyBtn", () => {
  const React = require("react");
  return function MockCopyButton({ text }) {
    return React.createElement(
      "button",
      { type: "button", "data-copy-text": text },
      "copy"
    );
  };
});

jest.mock("./FavBtn", () => {
  const React = require("react");
  return function MockFavoriteButton({ word }) {
    return React.createElement(
      "button",
      { type: "button", "data-favorite-word": word },
      "favorite"
    );
  };
});

let container;
let root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const show = (text, enDict = "Bing", props = {}) =>
  act(async () =>
    root.render(<DictCont text={text} enDict={enDict} compact {...props} />)
  );
const click = (label) =>
  act(async () => {
    Array.from(container.querySelectorAll("button"))
      .find((button) => button.textContent === label)
      .click();
  });

test("resets dictionary actions to the current query while loading", async () => {
  apiMicrosoftDict
    .mockResolvedValueOnce({
      word: "previous lemma",
      trs: [{ def: "previous definition" }],
    })
    .mockReturnValueOnce(new Promise(() => {}));
  await show("previous");
  expect(container.querySelector("[data-copy-text]").dataset.copyText).toBe(
    "previous lemma\nprevious definition"
  );

  await show("current");
  expect(container.querySelector("[data-copy-text]").dataset.copyText).toBe(
    "current"
  );
  expect(
    container.querySelector("[data-favorite-word]").dataset.favoriteWord
  ).toBe("current");
  expect(container.querySelector(".MuiCircularProgress-root")).not.toBeNull();
});

test("keeps the selected word and retries only the failed dictionary", async () => {
  apiMicrosoftDict
    .mockRejectedValueOnce(new Error("Failed to fetch"))
    .mockResolvedValueOnce({
      word: "minute",
      trs: [{ def: "分钟" }],
      aus: [{ key: "英", phonetic: "ˈmɪnɪt" }],
    });
  await show("minutes");
  expect(container.textContent).not.toContain("Failed to fetch");
  expect(container.textContent).toContain("favorite_word_lookup_failed");
  expect(container.textContent).toContain("Speak minutes");
  expect(container.textContent).not.toContain("dictionary_try_chatgpt");
  expect(apiYoudaoDict).not.toHaveBeenCalled();
  await click("retry");
  expect(apiMicrosoftDict.mock.calls).toEqual([["minutes"], ["minutes"]]);
  expect(apiYoudaoDict).not.toHaveBeenCalled();
  expect(container.textContent).toContain("分钟");
  expect(container.textContent).toContain("ˈmɪnɪt");
  expect(container.querySelector('[role="status"]')).toBeNull();
  expect(container.querySelector("[data-copy-text]").dataset.copyText).toBe(
    "minute\n分钟"
  );
  expect(
    container.querySelector("[data-favorite-word]").dataset.favoriteWord
  ).toBe("minute");
});

test("keeps the selected form readable and offers to check its pronunciation without sending a second query automatically", async () => {
  apiMicrosoftDict.mockResolvedValueOnce({
    word: "minute",
    trs: [{ def: "分" }],
  });
  apiYoudaoDict.mockResolvedValueOnce({
    ec: {
      word: {
        "return-phrase": "minutes",
        usphone: "ˈmɪnɪts",
        trs: [{ tran: "分钟" }],
      },
    },
  });
  await show("minutes");
  expect(container.textContent).toContain("minutes");
  expect(container.textContent).toContain("Bing · minute");
  expect(container.textContent).toContain("Speak minutes");
  expect(apiYoudaoDict).not.toHaveBeenCalled();
  await click("Try Youdao");
  expect(apiYoudaoDict).toHaveBeenCalledWith("minutes");
  expect(container.textContent).toContain("ˈmɪnɪts");
  expect(container.textContent).not.toContain("Bing · minute");
});

test("looks up just the current word with a second dictionary only on request", async () => {
  apiMicrosoftDict
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ word: "next", trs: [{ def: "下一个" }] });
  apiYoudaoDict.mockResolvedValueOnce({
    ec: {
      word: {
        "return-phrase": "minutes",
        ukphone: "ˈmɪnɪts",
        trs: [{ tran: "分钟" }],
      },
    },
  });
  await show("minutes");
  expect(container.textContent).toContain("favorite_word_definition_not_found");
  expect(apiYoudaoDict).not.toHaveBeenCalled();
  await click("Try Youdao");
  expect(apiYoudaoDict).toHaveBeenCalledWith("minutes");
  expect(container.textContent).toContain("ˈmɪnɪts");
  expect(container.querySelector("[data-copy-text]").dataset.copyText).toBe(
    "minutes\n分钟"
  );
  await show("next");
  expect(apiMicrosoftDict).toHaveBeenLastCalledWith("next");
  expect(apiYoudaoDict).toHaveBeenCalledTimes(1);
  expect(container.textContent).toContain("下一个");
});

test("respects Youdao as the preferred dictionary and a disabled dictionary", async () => {
  await show("minutes", "-");
  expect(apiMicrosoftDict).not.toHaveBeenCalled();
  expect(apiYoudaoDict).not.toHaveBeenCalled();
  apiYoudaoDict.mockRejectedValueOnce(new Error("Failed to fetch"));
  await show("minutes", "Youdao");
  expect(container.textContent).toContain("Try Bing");
  expect(apiMicrosoftDict).not.toHaveBeenCalled();
});

const chatgptApi = {
  apiSlug: "my-subscription",
  apiType: "ChatGPT",
  model: "current-model",
  dictPrompt: "Long configured dictionary prompt",
  dictUserPrompt: "{{context}} {{title}} {{text}}",
  aiTerms: "Private glossary",
};

test("sends only the requested word to ChatGPT on click and keeps the result local to that word", async () => {
  const definition = "/ˈmɪnɪts/ n.\n分、議事録";
  apiMicrosoftDict
    .mockRejectedValueOnce(new Error("Failed to fetch"))
    .mockResolvedValueOnce({ word: "next", trs: [{ def: "次" }] });
  apiYoudaoDict.mockResolvedValueOnce(null);
  apiDict.mockResolvedValueOnce(definition);
  const props = { chatgptApi, toLang: "ja" };
  await show("minutes", "Bing", props);
  expect(container.textContent).toContain("dictionary_try_chatgpt");
  await click("Try Youdao");
  expect(container.textContent).toContain("favorite_word_definition_not_found");
  expect(apiDict).not.toHaveBeenCalled();
  await click("dictionary_try_chatgpt");
  expect(apiDict).toHaveBeenCalledTimes(1);
  expect(apiDict).toHaveBeenCalledWith({
    text: "minutes",
    fromLang: "en",
    toLang: "ja",
    docInfo: {},
    context: "",
    apiSetting: {
      apiSlug: "my-subscription",
      apiType: "ChatGPT",
      model: "current-model",
      autoProtectTechnicalTerms: false,
      dictPrompt: expect.stringMatching(/{{to}}.*IPA/),
      dictUserPrompt: "{{text}}",
    },
  });
  expect(container.textContent).toContain("dictionary_chatgpt_source");
  expect(container.textContent).toContain(definition);
  expect(container.textContent).toContain("Speak minutes");
  expect(container.querySelector("[data-copy-text]").dataset.copyText).toBe(
    "minutes\n" + definition
  );
  expect(
    container.querySelector("[data-favorite-word]").dataset.favoriteWord
  ).toBe("minutes");
  await show("next", "Bing", props);
  expect(apiMicrosoftDict).toHaveBeenLastCalledWith("next");
  expect(apiDict).toHaveBeenCalledTimes(1);
  expect(container.textContent).toContain("次");
  expect(container.textContent).not.toContain("dictionary_try_chatgpt");
});

test("keeps ChatGPT errors private and supports retry and normal dictionary choices", async () => {
  apiMicrosoftDict.mockResolvedValueOnce(null);
  apiDict
    .mockRejectedValueOnce(new Error("Upstream login details"))
    .mockResolvedValueOnce("/ˈmɪnɪts/ n. 分钟");
  await show("minutes", "Bing", { chatgptApi, toLang: "zh-CN" });
  await click("dictionary_try_chatgpt");
  expect(container.textContent).toContain("ChatGPT");
  expect(container.textContent).toContain("favorite_word_lookup_failed");
  expect(container.textContent).not.toContain("Upstream login details");
  expect(container.textContent).toContain("Try Bing");
  expect(container.textContent).toContain("Try Youdao");
  await click("retry");
  expect(apiDict).toHaveBeenCalledTimes(2);
  expect(container.textContent).toContain("分钟");
  expect(apiMicrosoftDict).toHaveBeenCalledTimes(1);
  expect(apiYoudaoDict).not.toHaveBeenCalled();
});
