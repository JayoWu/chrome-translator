import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import {
  AUTH,
  responseBody,
  validateIdToken,
  readTranslation,
} from "./protocol.mjs";

test("request strips destination, credentials, tools and unsupported fields", () => {
  const result = responseBody({
    model: "account-model",
    messages: [
      { role: "system", content: "Translate" },
      { role: "user", content: "Hi" },
    ],
    url: "https://attacker.example",
    headers: { Authorization: "secret" },
    tools: [{ type: "web_search" }],
    temperature: 1,
    store: true,
  });
  assert.deepEqual(result, {
    model: "account-model",
    input: [
      { role: "developer", content: "Translate" },
      { role: "user", content: "Hi" },
    ],
    store: false,
    stream: true,
  });
  assert.throws(() =>
    responseBody({ model: "x", messages: [{ role: "tool", content: "x" }] })
  );
  assert.throws(() =>
    responseBody({
      model: "x",
      messages: [{ role: "assistant", content: "prior context" }],
    })
  );
  assert.throws(() => responseBody({ model: "", messages: [] }));
});

const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = {
  ...pair.publicKey.export({ format: "jwk" }),
  kid: "test",
  use: "sig",
};
const claims = {
  iss: AUTH,
  aud: "client",
  sub: "account",
  nonce: "nonce",
  exp: 2000,
};
function jwt(value, header = { alg: "RS256", kid: "test" }) {
  const text = [header, value]
    .map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
    .join(".");
  return `${text}.${sign("RSA-SHA256", Buffer.from(text), pair.privateKey).toString("base64url")}`;
}
test("validates signed identity; rejects bad signature, issuer, audience, nonce and expiry", () => {
  assert.equal(
    validateIdToken(jwt(claims), [jwk], "client", "nonce", 1000).sub,
    "account"
  );
  for (const change of [
    { iss: "https://attacker.example" },
    { aud: "other" },
    { nonce: "other" },
    { exp: 999 },
    { sub: "" },
    { aud: ["client", "other"], azp: "other" },
  ]) {
    assert.throws(() =>
      validateIdToken(
        jwt({ ...claims, ...change }),
        [jwk],
        "client",
        "nonce",
        1000
      )
    );
  }
  assert.throws(() =>
    validateIdToken(
      jwt(claims, { alg: "none", kid: "test" }),
      [jwk],
      "client",
      "nonce",
      1000
    )
  );
  const parts = jwt(claims).split(".");
  parts[1] = Buffer.from(JSON.stringify({ ...claims, sub: "forged" })).toString(
    "base64url"
  );
  assert.throws(() =>
    validateIdToken(parts.join("."), [jwk], "client", "nonce", 1000)
  );
});

async function* events(items) {
  const wire = Buffer.from(
    items.map((item) => `data: ${JSON.stringify(item)}\r\n\r\n`).join("")
  );
  // Exercise CR/LF and multibyte text boundaries.
  for (let i = 0; i < wire.length; i++) yield wire.subarray(i, i + 1);
}
test("requires completed event and preserves UTF-8 across SSE chunks", async () => {
  const deltas = [];
  const output = await readTranslation(
    events([
      { type: "response.output_text.delta", delta: "你" },
      { type: "response.output_text.delta", delta: "好" },
      { type: "response.completed" },
    ]),
    (delta) => deltas.push(delta)
  );
  assert.equal(output.choices[0].message.content, "你好");
  assert.deepEqual(deltas, ["你", "好"]);
  await assert.rejects(
    readTranslation(
      events([{ type: "response.output_text.delta", delta: "partial" }])
    )
  );
  for (const type of ["response.failed", "response.incomplete", "error"]) {
    await assert.rejects(
      readTranslation(
        events([
          { type: "response.output_text.delta", delta: "partial" },
          { type, error: { message: "secret" } },
        ])
      ),
      (error) => !error.message.includes("secret")
    );
  }
});
