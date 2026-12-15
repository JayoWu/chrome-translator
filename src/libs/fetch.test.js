jest.mock("../config", () => ({
  DEFAULT_FETCH_INTERVAL: 0,
  DEFAULT_FETCH_LIMIT: 1,
}));
jest.mock("./log", () => ({ kissLog: jest.fn() }));
jest.mock("./cache", () => ({ getHttpCachePolyfill: jest.fn() }));
jest.mock("./request", () => ({
  fnPolyfill: jest.fn(),
  mergeAbortSignals: (signals) => signals.find(Boolean),
}));
jest.mock("./requestStream", () => ({ requestStream: jest.fn() }));
jest.mock("@streamparser/json", () =>
  jest.requireActual("../../node_modules/@streamparser/json/dist/cjs/index.js")
);

import { fetchData, fetchStream } from "./fetch";
import { clearFetchPool } from "./pool";
import { requestStream } from "./requestStream";
import { CHATGPT_URL } from "./chatgpt";
const { fnPolyfill } = require("./request");

describe("pooled stream lifecycle", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    fnPolyfill.mockReset();
    requestStream.mockReset();
  });

  afterEach(() => {
    clearFetchPool();
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  test("regular and streaming requests share limits only for the same API and keep poolKey local", async () => {
    const url = "https://example.test";
    const options = {
      usePool: true,
      fetchInterval: 500,
      fetchLimit: 1,
      poolKey: "page",
    };
    fnPolyfill.mockResolvedValue("page content");
    requestStream.mockImplementation(async function* () {
      yield "translated";
    });

    const page = fetchData(url, {}, options);
    jest.advanceTimersByTime(0);
    await expect(page).resolves.toBe("page content");
    expect(fnPolyfill.mock.calls[0][0].opts).not.toHaveProperty("poolKey");

    const same = fetchStream(url, {}, options);
    const queued = same.next();
    const other = fetchStream(
      url,
      {},
      { ...options, poolKey: "dictionary", fetchInterval: 0 }
    );
    const immediate = other.next();
    jest.advanceTimersByTime(100);
    expect(requestStream).toHaveBeenCalledTimes(1);
    await expect(immediate).resolves.toMatchObject({ value: "translated" });
    expect(requestStream.mock.calls[0][2]).not.toHaveProperty("poolKey");
    jest.advanceTimersByTime(400);
    await expect(queued).resolves.toMatchObject({ value: "translated" });
    await Promise.all([same.return(), other.return()]);
  });

  test("rejects the iterator when the pool is cleared before transport starts", async () => {
    const stream = fetchStream("https://example.test", {}, { usePool: true });
    const next = stream.next();
    const expectation = expect(next).rejects.toMatchObject({
      name: "AbortError",
    });

    clearFetchPool();
    await expectation;
    expect(requestStream).not.toHaveBeenCalled();
    await expect(stream.next()).resolves.toEqual({ done: true });
  });

  test("continues delivering and completing a normally scheduled stream", async () => {
    requestStream.mockImplementation(async function* () {
      yield "first chunk";
      yield "second chunk";
    });
    const stream = fetchStream("https://example.test", {}, { usePool: true });
    const first = stream.next();

    jest.runOnlyPendingTimers();
    await expect(first).resolves.toEqual({ done: false, value: "first chunk" });
    await expect(stream.next()).resolves.toEqual({
      done: false,
      value: "second chunk",
    });
    await expect(stream.next()).resolves.toEqual({ done: true });
    expect(requestStream).toHaveBeenCalledTimes(1);
  });

  test("keeps ChatGPT on the incremental stream transport", async () => {
    requestStream.mockImplementation(async function* () {
      yield '{"choices":[{"delta":{"content":"你"}}]}';
      yield '{"choices":[{"delta":{"content":"好"}}]}';
    });

    const chunks = [];
    for await (const chunk of fetchStream(
      CHATGPT_URL,
      { body: "{}" },
      { signal: undefined }
    )) {
      chunks.push(chunk);
    }

    expect(chunks).toHaveLength(2);
    expect(requestStream).toHaveBeenCalledWith(
      CHATGPT_URL,
      { body: "{}" },
      { signal: undefined }
    );
  });
});
