const mockListeners = {};
const mockPort = {
  postMessage: jest.fn(),
  disconnect: jest.fn(),
  onMessage: {
    addListener: (fn) => {
      mockListeners.message = fn;
    },
  },
  onDisconnect: {
    addListener: (fn) => {
      mockListeners.disconnect = fn;
    },
  },
};
const mockConnectNative = jest.fn(() => mockPort);
jest.mock("./browser", () => ({
  browser: {
    runtime: {
      id: "ours",
      getURL: (p) => `chrome-extension://ours/${p}`,
      connectNative: (...args) => mockConnectNative(...args),
    },
  },
}));
import {
  handleChatGPTCommand,
  streamChatGPTTranslation,
} from "./chatgptBackground";
beforeEach(() => {
  jest.clearAllMocks();
  mockConnectNative.mockReturnValue(mockPort);
});
afterEach(() => mockListeners.disconnect?.());

const senderFor = (index = 0) => ({
  id: "ours",
  url: `https://example.org/page-${index}`,
  tab: { id: Math.floor(index / 3) },
  frameId: index % 3,
  documentId: `doc-${index}`,
});
const sentRequests = () =>
  mockPort.postMessage.mock.calls
    .map(([message]) => message)
    .filter((message) => message.command !== "cancel");
const observe = (promise) =>
  promise.then(
    (value) => ({ value }),
    (error) => ({ error })
  );

test("queues a long-page burst across tabs and frames behind four shared translation slots", async () => {
  const requests = Array.from({ length: 80 }, (_, index) =>
    handleChatGPTCommand(
      { command: "translate", body: { index } },
      senderFor(index)
    )
  );
  expect(sentRequests()).toHaveLength(4);
  for (let index = 0; index < requests.length; index++) {
    const request = sentRequests()[index];
    expect(request.body).toEqual({ index });
    mockListeners.message({ id: request.id, ok: true, data: index });
    expect(sentRequests()).toHaveLength(Math.min(index + 5, requests.length));
  }
  await expect(Promise.all(requests)).resolves.toEqual(
    requests.map((_, index) => ({ ok: true, data: index }))
  );
});

test("reserves management capacity without exceeding the helper's six active requests", async () => {
  const translations = Array.from({ length: 8 }, (_, index) =>
    handleChatGPTCommand({ command: "translate" }, senderFor(index))
  );
  const manager = { id: "ours", url: "chrome-extension://ours/options.html" };
  const management = ["status", "models", "status"].map((command) =>
    handleChatGPTCommand({ command }, manager)
  );
  expect(sentRequests().map(({ command }) => command)).toEqual([
    "translate",
    "translate",
    "translate",
    "translate",
    "status",
    "models",
  ]);
  const status = sentRequests()[4];
  mockListeners.message({ id: status.id, ok: true, data: {} });
  expect(sentRequests().at(-1).command).toBe("status");
  expect(sentRequests()).toHaveLength(7);
  // Draining an unsuccessful request also releases exactly one slot.
  const firstTranslation = sentRequests()[0];
  mockListeners.message({
    id: firstTranslation.id,
    ok: false,
    error: "test failure",
  });
  expect(sentRequests()).toHaveLength(8);
  mockListeners.message({
    id: firstTranslation.id,
    ok: false,
    error: "late duplicate",
  });
  expect(sentRequests()).toHaveLength(8);
  mockListeners.disconnect();
  await Promise.all([...translations, ...management]);
});

test("canceling a sent stream keeps its native slot until the helper acknowledges completion", async () => {
  const controllers = Array.from({ length: 4 }, () => new AbortController());
  const deltas = jest.fn();
  const initial = controllers.map((controller, index) =>
    observe(
      streamChatGPTTranslation({}, senderFor(index), {
        signal: controller.signal,
        onDelta: deltas,
      })
    )
  );
  const initialRequests = sentRequests();
  controllers.forEach((controller) => controller.abort());
  const canceled = await Promise.all(initial);
  expect(canceled.every(({ error }) => error?.name === "AbortError")).toBe(
    true
  );
  const next = Array.from({ length: 4 }, (_, index) =>
    observe(streamChatGPTTranslation({}, senderFor(index + 4)))
  );
  expect(sentRequests()).toHaveLength(4);
  mockListeners.message({
    id: initialRequests[0].id,
    type: "delta",
    data: "late text",
  });
  expect(deltas).not.toHaveBeenCalled();
  expect(sentRequests()).toHaveLength(4);
  for (const request of initialRequests) {
    mockListeners.message({ id: request.id, ok: false, error: "Aborted" });
  }
  expect(sentRequests()).toHaveLength(8);
  for (const request of sentRequests().slice(4)) {
    mockListeners.message({
      id: request.id,
      ok: true,
      data: { streamed: true },
    });
  }
  expect((await Promise.all(next)).every(({ value }) => value?.streamed)).toBe(
    true
  );
});

test("canceling queued work never dispatches its payload or sends a native cancel", async () => {
  const active = Array.from({ length: 4 }, (_, index) =>
    handleChatGPTCommand({ command: "translate" }, senderFor(index))
  );
  const controller = new AbortController();
  const canceled = observe(
    streamChatGPTTranslation({ text: "discard" }, senderFor(4), {
      signal: controller.signal,
    })
  );
  const next = handleChatGPTCommand(
    { command: "translate", body: { text: "keep" } },
    senderFor(5)
  );
  controller.abort();
  expect((await canceled).error.name).toBe("AbortError");
  expect(mockPort.postMessage).toHaveBeenCalledTimes(4);
  mockListeners.message({ id: sentRequests()[0].id, ok: true, data: {} });
  expect(sentRequests().at(-1).body).toEqual({ text: "keep" });
  expect(sentRequests()).toHaveLength(5);
  mockListeners.disconnect();
  await Promise.all([...active, next]);
});

test("cancel is bound to the originating document", async () => {
  const sender = { id: "ours", url: "https://example.org", documentId: "doc1" };
  const result = handleChatGPTCommand(
    { command: "translate", requestId: "request" },
    sender
  );
  const id = mockPort.postMessage.mock.calls.at(-1)[0].id;
  await handleChatGPTCommand(
    { command: "cancel", requestId: "request" },
    { ...sender, documentId: "doc2" }
  );
  expect(mockPort.postMessage.mock.calls.at(-1)[0].command).toBe("translate");
  await handleChatGPTCommand(
    { command: "cancel", requestId: "request" },
    sender
  );
  expect(mockPort.postMessage.mock.calls.at(-1)[0]).toEqual({
    command: "cancel",
    id,
  });
  await expect(result).resolves.toMatchObject({ ok: false, error: "Aborted" });
});

test("account changes cancel old translations and wait for native work to finish", async () => {
  const old = Array.from({ length: 7 }, (_, index) =>
    handleChatGPTCommand(
      { command: "translate", body: { old: index } },
      senderFor(index)
    )
  );
  const initial = sentRequests();
  const manager = { id: "ours", url: "chrome-extension://ours/options.html" };
  const logout = handleChatGPTCommand({ command: "logout" }, manager);
  expect(
    (await Promise.all(old)).every(({ error }) => error === "Aborted")
  ).toBe(true);
  expect(sentRequests()).toHaveLength(4);
  await expect(
    handleChatGPTCommand({ command: "translate" }, senderFor(8))
  ).resolves.toEqual({ ok: false, error: "Aborted" });
  for (const request of initial.slice(0, 3)) {
    mockListeners.message({ id: request.id, ok: false, error: "Aborted" });
    expect(sentRequests()).toHaveLength(4);
  }
  mockListeners.message({ id: initial[3].id, ok: false, error: "Aborted" });
  expect(sentRequests().at(-1).command).toBe("logout");
  const login = handleChatGPTCommand({ command: "login" }, manager);
  expect(sentRequests()).toHaveLength(5);
  mockListeners.message({
    id: sentRequests()[4].id,
    ok: true,
    data: { signedIn: false },
  });
  await expect(logout).resolves.toMatchObject({ ok: true });
  expect(sentRequests().at(-1).command).toBe("login");
  await expect(
    handleChatGPTCommand({ command: "translate" }, senderFor(9))
  ).resolves.toEqual({ ok: false, error: "Aborted" });
  mockListeners.message({
    id: sentRequests()[5].id,
    ok: true,
    data: { signedIn: true },
  });
  await expect(login).resolves.toMatchObject({ ok: true });
  const fresh = handleChatGPTCommand(
    { command: "translate", body: { fresh: true } },
    senderFor(10)
  );
  expect(sentRequests().at(-1).body).toEqual({ fresh: true });
  expect(sentRequests()).toHaveLength(7);
  mockListeners.message({
    id: sentRequests()[6].id,
    ok: true,
    data: "translated",
  });
  await expect(fresh).resolves.toEqual({ ok: true, data: "translated" });
});

test("logout waits for model requests that may still be refreshing credentials", async () => {
  const manager = { id: "ours", url: "chrome-extension://ours/options.html" };
  const models = handleChatGPTCommand({ command: "models" }, manager);
  const logout = handleChatGPTCommand({ command: "logout" }, manager);
  expect(sentRequests().map(({ command }) => command)).toEqual(["models"]);
  mockListeners.message({ id: sentRequests()[0].id, ok: true, data: [] });
  await expect(models).resolves.toMatchObject({ ok: true });
  expect(sentRequests().map(({ command }) => command)).toEqual([
    "models",
    "logout",
  ]);
  mockListeners.message({
    id: sentRequests()[1].id,
    ok: true,
    data: { signedIn: false },
  });
  await expect(logout).resolves.toMatchObject({ ok: true });
});

test.each(["login", "logout"])(
  "%s fails promptly if canceling old translations disconnects the helper",
  async (command) => {
    const active = handleChatGPTCommand({ command: "translate" }, senderFor());
    mockPort.postMessage.mockImplementationOnce(() => {
      throw new Error("Synthetic disconnect during account transition");
    });
    const manager = { id: "ours", url: "chrome-extension://ours/options.html" };
    await expect(
      handleChatGPTCommand({ command }, manager)
    ).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining("本机助手未安装或已断开"),
    });
    await expect(active).resolves.toEqual({ ok: false, error: "Aborted" });
    const fresh = handleChatGPTCommand(
      { command: "translate", body: { fresh: true } },
      senderFor(1)
    );
    expect(sentRequests().map(({ command }) => command)).toEqual([
      "translate",
      "translate",
    ]);
    const request = sentRequests().at(-1);
    mockListeners.message({ id: request.id, ok: true, data: "fresh" });
    await expect(fresh).resolves.toEqual({ ok: true, data: "fresh" });
  }
);

test("web content and foreign extensions cannot manage login or credentials", async () => {
  await expect(
    handleChatGPTCommand(
      { command: "login" },
      { id: "other", url: "chrome-extension://ours/options.html" }
    )
  ).rejects.toThrow();
  for (const command of ["login", "logout", "status", "models"]) {
    await expect(
      handleChatGPTCommand(
        { command },
        { id: "ours", url: "https://example.org" }
      )
    ).rejects.toThrow();
  }
});
test("settings route can query status and content scripts can translate", async () => {
  const result = handleChatGPTCommand(
    { command: "status" },
    { id: "ours", url: "chrome-extension://ours/options.html#/apis" }
  );
  const request = mockPort.postMessage.mock.calls.at(-1)[0];
  mockListeners.message({
    id: request.id,
    ok: true,
    data: { signedIn: false },
  });
  await expect(result).resolves.toEqual({
    ok: true,
    data: { signedIn: false },
  });
  const translation = handleChatGPTCommand(
    { command: "translate", body: {} },
    { id: "ours", url: "https://example.org" }
  );
  mockListeners.disconnect();
  await expect(translation).resolves.toMatchObject({ ok: false });
});

test("forwards native deltas before the terminal streaming response", async () => {
  const sender = { id: "ours", url: "https://example.org", documentId: "doc1" };
  const deltas = [];
  const streaming = streamChatGPTTranslation(
    { model: "gpt-5.6-luna", messages: [] },
    sender,
    { onDelta: (delta) => deltas.push(delta) }
  );
  const request = mockPort.postMessage.mock.calls.at(-1)[0];
  expect(request).toMatchObject({ command: "translate", stream: true });

  mockListeners.message({ id: request.id, type: "delta", data: "你" });
  mockListeners.message({ id: request.id, type: "delta", data: "好" });
  expect(deltas).toEqual(["你", "好"]);

  mockListeners.message({
    id: request.id,
    ok: true,
    data: { streamed: true },
  });
  await expect(streaming).resolves.toEqual({ streamed: true });
});

test("prioritizes selections over visible and prefetched pages across tabs", async () => {
  const requests = Array.from({ length: 5 }, (_, index) =>
    handleChatGPTCommand(
      { command: "translate", body: { index } },
      senderFor(index)
    )
  );
  requests.push(
    streamChatGPTTranslation({ index: 5 }, senderFor(5), {
      priority: "viewport",
    })
  );
  requests.push(
    streamChatGPTTranslation({ index: 6 }, senderFor(6), {
      priority: "selection",
    })
  );
  expect(sentRequests()).toHaveLength(4);
  for (let index = 0; index < requests.length; index++) {
    mockListeners.message({
      id: sentRequests()[index].id,
      ok: true,
      data: "done",
    });
  }
  await Promise.all(requests);
  expect(sentRequests().map((r) => r.body.index)).toEqual([
    0, 1, 2, 3, 6, 5, 4,
  ]);
});
