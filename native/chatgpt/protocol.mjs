import { createPublicKey, verify } from "node:crypto";

export const AUTH = "https://auth.openai.com";
export const API = "https://api.openai.com/v1";
export const SCOPES =
  "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";

// No caller-supplied URL, headers, tools or unsupported generation parameters survive.
export function responseBody(body) {
  if (
    !body ||
    typeof body.model !== "string" ||
    !body.model.trim() ||
    body.model.length > 200
  ) {
    throw new Error("请先从 Model 列表选择账户可用模型。");
  }
  if (
    !Array.isArray(body.messages) ||
    !body.messages.length ||
    body.messages.length > 100
  ) {
    throw new Error("Invalid translation messages");
  }
  const input = body.messages.map(({ role, content }) => {
    if (
      !["system", "developer", "user"].includes(role) ||
      typeof content !== "string"
    ) {
      throw new Error("Only text translation messages are supported");
    }
    return { role: role === "system" ? "developer" : role, content };
  });
  if (JSON.stringify(input).length > 200000)
    throw new Error("Translation request too large");
  return { model: body.model, input, store: false, stream: true };
}

export function validateIdToken(
  token,
  keys,
  clientId,
  nonce,
  now = Date.now() / 1000
) {
  const parts = String(token).split(".");
  if (parts.length !== 3) throw new Error("Invalid ID token");
  const header = JSON.parse(Buffer.from(parts[0], "base64url"));
  const claims = JSON.parse(Buffer.from(parts[1], "base64url"));
  const jwk = keys.find(
    (key) =>
      key.kid === header.kid &&
      key.kty === "RSA" &&
      (!key.use || key.use === "sig")
  );
  if (
    header.alg !== "RS256" ||
    !jwk ||
    !verify(
      "RSA-SHA256",
      Buffer.from(parts.slice(0, 2).join(".")),
      createPublicKey({ key: jwk, format: "jwk" }),
      Buffer.from(parts[2], "base64url")
    )
  ) {
    throw new Error("ID token signature verification failed");
  }
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (
    claims.iss !== AUTH ||
    !audiences.includes(clientId) ||
    (audiences.length > 1 && claims.azp !== clientId) ||
    (claims.azp && claims.azp !== clientId) ||
    typeof claims.exp !== "number" ||
    claims.exp <= now ||
    (claims.nbf && claims.nbf > now + 30) ||
    !claims.sub ||
    (nonce !== undefined && claims.nonce !== nonce)
  ) {
    throw new Error("ID token claims verification failed");
  }
  return claims;
}

export async function readTranslation(stream, onDelta) {
  let buffer = "",
    textLength = 0,
    completed = false;
  const chunks = [];
  const decoder = new TextDecoder();
  const consume = (frame) => {
    const raw = frame
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n");
    if (!raw || raw === "[DONE]") return;
    const event = JSON.parse(raw);
    if (
      ["error", "response.failed", "response.incomplete"].includes(event.type)
    ) {
      // Never reflect an upstream error body, which may contain input or credentials.
      throw new Error("OpenAI 未完成翻译，请检查会员额度、模型权限后重试。");
    }
    if (event.type === "response.output_text.delta") {
      const delta = typeof event.delta === "string" ? event.delta : "";
      if (delta) {
        chunks.push(delta);
        textLength += delta.length;
        onDelta?.(delta);
      }
    }
    if (event.type === "response.completed") completed = true;
    if (textLength > 200000) throw new Error("Translation response too large");
  };
  for await (const bytes of stream) {
    buffer += decoder.decode(bytes, { stream: true });
    buffer = buffer.replace(/\r\n/g, "\n");
    let end;
    while ((end = buffer.indexOf("\n\n")) >= 0) {
      consume(buffer.slice(0, end));
      buffer = buffer.slice(end + 2);
    }
    if (buffer.length > 2000000) throw new Error("Stream frame too large");
  }
  buffer += decoder.decode();
  if (buffer.trim()) consume(buffer);
  if (!completed || !textLength)
    throw new Error("OpenAI 响应中断或没有译文，请重试。");
  const text = chunks.join("");
  return { choices: [{ message: { role: "assistant", content: text } }] };
}
