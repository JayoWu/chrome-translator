const mockListeners = {};
const mockPort = {
  postMessage: jest.fn(),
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
jest.mock("./browser", () => ({
  browser: {
    runtime: {
      id: "ours",
      getURL: (p) => `chrome-extension://ours/${p}`,
      connectNative: () => mockPort,
    },
  },
}));
import {
  handleChatGPTCommand,
  streamChatGPTTranslation,
} from "./chatgptBackground";
afterEach(() => mockListeners.disconnect?.());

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
