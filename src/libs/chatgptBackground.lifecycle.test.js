const mockPorts = [];
const mockConnectNative = jest.fn();

jest.mock("./browser", () => ({
  browser: {
    runtime: {
      id: "ours",
      getURL: (path) => `chrome-extension://ours/${path}`,
      connectNative: (...args) => mockConnectNative(...args),
    },
  },
}));

let handleChatGPTCommand;
let streamChatGPTTranslation;

const senderFor = (index = 0) => ({
  id: "ours",
  url: `https://example.org/page-${index}`,
  tab: { id: index },
  frameId: index % 3,
  documentId: `doc-${index}`,
});
const manager = {
  id: "ours",
  url: "chrome-extension://ours/options.html#/apis",
};
const observe = (promise) =>
  promise.then(
    (value) => ({ value }),
    (error) => ({ error })
  );

function createMockPort() {
  let onMessage;
  let onDisconnect;
  const nativePort = {
    postMessage: jest.fn(),
    disconnect: jest.fn(),
    onMessage: { addListener: (listener) => (onMessage = listener) },
    onDisconnect: { addListener: (listener) => (onDisconnect = listener) },
    receive: (message) => onMessage?.(message),
    loseConnection: () => onDisconnect?.(),
  };
  mockPorts.push(nativePort);
  return nativePort;
}

const sentRequests = (nativePort = mockPorts[0]) =>
  nativePort.postMessage.mock.calls
    .map(([message]) => message)
    .filter(({ command }) => command !== "cancel");
const cancelRequests = (nativePort = mockPorts[0]) =>
  nativePort.postMessage.mock.calls
    .map(([message]) => message)
    .filter(({ command }) => command === "cancel");
const translate = (index) =>
  handleChatGPTCommand(
    { command: "translate", requestId: `request-${index}`, body: { index } },
    senderFor(index)
  );
const complete = (nativePort, request, data = request.body) =>
  nativePort.receive({ id: request.id, ok: true, data });
const advance = async (milliseconds) => {
  jest.advanceTimersByTime(milliseconds);
  await Promise.resolve();
};

beforeEach(() => {
  jest.resetModules();
  jest.useFakeTimers();
  jest.setSystemTime(new Date("2026-10-26T00:00:00Z"));
  mockPorts.length = 0;
  mockConnectNative.mockReset();
  mockConnectNative.mockImplementation(createMockPort);
  ({
    handleChatGPTCommand,
    streamChatGPTTranslation,
  } = require("./chatgptBackground"));
});

afterEach(async () => {
  for (const nativePort of mockPorts) nativePort.loseConnection();
  await Promise.resolve();
  jest.clearAllTimers();
  jest.useRealTimers();
});

test("timed-out sent requests retain their slots until native terminal replies", async () => {
  const active = Array.from({ length: 4 }, (_, index) => translate(index));
  const nativePort = mockPorts[0];
  const initial = sentRequests();
  await advance(239000);
  const next = translate(4);
  await advance(1000);

  expect(await Promise.all(active)).toEqual(
    active.map(() => ({ ok: false, error: "ChatGPT 请求超时，请重试。" }))
  );
  expect(cancelRequests().map(({ id }) => id)).toEqual(
    initial.map(({ id }) => id)
  );
  expect(sentRequests()).toHaveLength(4);
  nativePort.receive({ id: initial[0].id, type: "delta", data: "late" });
  expect(sentRequests()).toHaveLength(4);

  nativePort.receive({ id: initial[0].id, ok: false, error: "Aborted" });
  expect(sentRequests()).toHaveLength(5);
  expect(sentRequests()[4].body).toEqual({ index: 4 });
  for (const request of initial.slice(1)) {
    nativePort.receive({ id: request.id, ok: false, error: "Aborted" });
  }
  // Acknowledgments also cancel the watchdog for the expired requests.
  await advance(30000);
  expect(nativePort.disconnect).not.toHaveBeenCalled();
  complete(nativePort, sentRequests()[4]);
  await expect(next).resolves.toEqual({ ok: true, data: { index: 4 } });
});

test("queue waiting does not consume a request's native execution timeout", async () => {
  const active = Array.from({ length: 4 }, (_, index) => translate(index));
  const nativePort = mockPorts[0];
  const initial = sentRequests();
  const next = translate(4);
  const finished = jest.fn();
  next.then(finished);

  await advance(239000);
  expect(sentRequests()).toHaveLength(4);
  for (const request of initial) complete(nativePort, request);
  expect(sentRequests()).toHaveLength(5);
  const dispatched = sentRequests()[4];
  expect(dispatched.deadline).toBe(Date.now() + 240000);
  await Promise.all(active);

  await advance(239999);
  expect(finished).not.toHaveBeenCalled();
  expect(cancelRequests()).toHaveLength(0);
  await advance(1);
  await expect(next).resolves.toMatchObject({
    ok: false,
    error: "ChatGPT 请求超时，请重试。",
  });
  expect(cancelRequests()).toEqual([{ command: "cancel", id: dispatched.id }]);
  nativePort.receive({ id: dispatched.id, ok: false, error: "Aborted" });
});

test("canceling a waiting document removes only its queued work without native cancellation", async () => {
  const active = Array.from({ length: 4 }, (_, index) => translate(index));
  const canceled = translate(4);
  const next = translate(5);
  await handleChatGPTCommand(
    { command: "cancel", requestId: "request-4" },
    senderFor(4)
  );

  await expect(canceled).resolves.toEqual({ ok: false, error: "Aborted" });
  expect(sentRequests()).toHaveLength(4);
  expect(cancelRequests()).toHaveLength(0);
  const nativePort = mockPorts[0];
  complete(nativePort, sentRequests()[0]);
  expect(sentRequests().at(-1).body).toEqual({ index: 5 });
  nativePort.loseConnection();
  await Promise.all([...active, next]);
});

test("expired queued work never reaches the helper while active work keeps its own timeout", async () => {
  const requests = Array.from({ length: 17 }, (_, index) => translate(index));
  const nativePort = mockPorts[0];
  // Rotate each group before its execution timeout, leaving five requests
  // waiting long enough to hit the independent ten-minute queue deadline.
  for (let group = 0; group < 2; group++) {
    await advance(239000);
    for (const request of sentRequests().slice(group * 4, group * 4 + 4)) {
      complete(nativePort, request);
    }
  }
  expect(sentRequests()).toHaveLength(12);
  await advance(122000);

  expect(await Promise.all(requests.slice(12))).toEqual(
    requests.slice(12).map(() => ({
      ok: false,
      error: "ChatGPT 排队等待超时，请稍后重试。",
    }))
  );
  expect(sentRequests()).toHaveLength(12);
  expect(cancelRequests()).toHaveLength(0);
  for (const request of sentRequests().slice(8)) complete(nativePort, request);
  const completed = await Promise.all(requests.slice(0, 12));
  expect(completed.every(({ ok }) => ok)).toBe(true);
});

test("an unacknowledged cancellation resets the connection after thirty seconds without replay", async () => {
  const controller = new AbortController();
  const canceled = observe(
    streamChatGPTTranslation({ index: 0 }, senderFor(0), {
      signal: controller.signal,
    })
  );
  const others = Array.from({ length: 7 }, (_, index) => translate(index + 1));
  const nativePort = mockPorts[0];
  controller.abort();
  expect((await canceled).error.name).toBe("AbortError");
  await advance(29999);
  expect(nativePort.disconnect).not.toHaveBeenCalled();
  expect(sentRequests()).toHaveLength(4);
  await advance(1);

  expect(nativePort.disconnect).toHaveBeenCalledTimes(1);
  expect((await Promise.all(others)).every(({ ok }) => !ok)).toBe(true);
  expect(sentRequests()).toHaveLength(4);
  expect(mockConnectNative).toHaveBeenCalledTimes(1);
  expect(jest.getTimerCount()).toBe(0);

  const fresh = translate(100);
  const reconnected = mockPorts[1];
  expect(mockConnectNative).toHaveBeenCalledTimes(2);
  expect(sentRequests(reconnected).map(({ body }) => body)).toEqual([
    { index: 100 },
  ]);
  complete(reconnected, sentRequests(reconnected)[0]);
  await expect(fresh).resolves.toEqual({ ok: true, data: { index: 100 } });
});

test("disconnect clears all work and stale port callbacks cannot affect a new session", async () => {
  const old = Array.from({ length: 7 }, (_, index) => translate(index));
  const oldPort = mockPorts[0];
  oldPort.loseConnection();
  expect((await Promise.all(old)).every(({ ok }) => !ok)).toBe(true);
  expect(jest.getTimerCount()).toBe(0);

  const deltas = jest.fn();
  const fresh = Array.from({ length: 5 }, (_, index) =>
    observe(
      streamChatGPTTranslation({ index: index + 100 }, senderFor(index + 100), {
        onDelta: deltas,
      })
    )
  );
  const newPort = mockPorts[1];
  const first = sentRequests(newPort)[0];
  // Even a forged new-session ID from the retired port must be ignored.
  oldPort.receive({ id: first.id, type: "delta", data: "stale" });
  oldPort.receive({ id: first.id, ok: true, data: { streamed: true } });
  oldPort.loseConnection();
  expect(deltas).not.toHaveBeenCalled();
  expect(newPort.disconnect).not.toHaveBeenCalled();
  expect(sentRequests(newPort)).toHaveLength(4);

  newPort.receive({ id: first.id, type: "delta", data: "current" });
  expect(deltas).toHaveBeenCalledWith("current");
  expect(sentRequests(newPort)).toHaveLength(4);
  complete(newPort, first, { streamed: true });
  expect(sentRequests(newPort)).toHaveLength(5);
  for (const request of sentRequests(newPort).slice(1)) {
    complete(newPort, request, { streamed: true });
  }
  expect((await Promise.all(fresh)).every(({ value }) => value?.streamed)).toBe(
    true
  );
});

test("a send exception clears active and queued work without leaking slots into reconnection", async () => {
  const requests = Array.from({ length: 7 }, (_, index) => translate(index));
  const nativePort = mockPorts[0];
  nativePort.postMessage.mockImplementationOnce(() => {
    throw new Error("Synthetic native port failure");
  });
  complete(nativePort, sentRequests()[0]);

  const results = await Promise.all(requests);
  expect(results[0]).toEqual({ ok: true, data: { index: 0 } });
  expect(results.slice(1).every(({ ok }) => !ok)).toBe(true);
  expect(nativePort.disconnect).toHaveBeenCalledTimes(1);
  expect(jest.getTimerCount()).toBe(0);

  const fresh = Array.from({ length: 7 }, (_, index) => translate(index + 100));
  const reconnected = mockPorts[1];
  expect(sentRequests(reconnected)).toHaveLength(4);
  for (let index = 0; index < fresh.length; index++) {
    const request = sentRequests(reconnected)[index];
    expect(request.body).toEqual({ index: index + 100 });
    complete(reconnected, request);
  }
  expect((await Promise.all(fresh)).every(({ ok }) => ok)).toBe(true);
});

test("a full translation queue retains separate capacity for account and model management", async () => {
  const translations = Array.from({ length: 132 }, (_, index) =>
    translate(index)
  );
  await expect(translate(132)).resolves.toEqual({
    ok: false,
    error: "ChatGPT 排队请求过多，请稍后重试。",
  });
  const management = ["status", "models"].map((command) =>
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
  const nativePort = mockPorts[0];
  for (const request of sentRequests().slice(4))
    complete(nativePort, request, {});
  expect((await Promise.all(management)).every(({ ok }) => ok)).toBe(true);
  expect(sentRequests()).toHaveLength(6);
  nativePort.loseConnection();
  expect((await Promise.all(translations)).every(({ ok }) => !ok)).toBe(true);
});

test("an already-aborted stream does not connect to native or allocate timers", async () => {
  const controller = new AbortController();
  controller.abort();
  const result = await observe(
    streamChatGPTTranslation({}, senderFor(), { signal: controller.signal })
  );
  expect(result.error.name).toBe("AbortError");
  expect(mockConnectNative).not.toHaveBeenCalled();
  expect(mockPorts).toHaveLength(0);
  expect(jest.getTimerCount()).toBe(0);
});
