// Signed session tokens. Web Crypto only, so Node and the local server share one format.

const textEncoder = new TextEncoder();
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function base64UrlToBytes(value) {
  const pad = value.length % 4 === 0 ? "" : "=".repeat(4 - (value.length % 4));
  const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/") + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function hmacKey(secret) {
  return crypto.subtle.importKey("raw", textEncoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export const SESSION_MAX_AGE_SECONDS = MAX_AGE_SECONDS;

export async function signSession(secret, now = Date.now()) {
  const exp = Math.floor(now / 1000) + MAX_AGE_SECONDS;
  const payload = bytesToBase64Url(textEncoder.encode(JSON.stringify({ exp })));
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret), textEncoder.encode(payload));
  return `${payload}.${bytesToBase64Url(new Uint8Array(signature))}`;
}

export async function verifySession(token, secret, now = Date.now()) {
  try {
    if (typeof token !== "string" || typeof secret !== "string" || secret.length < 16) return false;
    const parts = token.split(".");
    if (parts.length !== 2 || parts[0] === "" || parts[1] === "") return false;
    const [payload, signature] = parts;
    const ok = await crypto.subtle.verify(
      "HMAC",
      await hmacKey(secret),
      base64UrlToBytes(signature),
      textEncoder.encode(payload),
    );
    if (!ok) return false;
    const data = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payload)));
    return typeof data.exp === "number" && Number.isFinite(data.exp) && data.exp * 1000 > now;
  } catch {
    return false;
  }
}
