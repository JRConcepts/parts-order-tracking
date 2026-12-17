import { createHash, timingSafeEqual } from "node:crypto";
import { SESSION_MAX_AGE_SECONDS, signSession } from "./session.js";

export function sha256Hex(value) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function isHex64(value) {
  return typeof value === "string" && /^[0-9a-f]{64}$/i.test(value);
}

export function hexEqual(left, right) {
  if (!isHex64(left) || !isHex64(right)) return false;
  return timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}

export function sessionSecret(env) {
  const secret = env.SESSION_SECRET;
  if (typeof secret !== "string" || secret.length < 16) return null;
  return secret;
}

export function checkCredentials(username, password, env) {
  const userHash = env.AUTH_USERNAME_SHA256 ?? "";
  const passHash = env.AUTH_PASSWORD_SHA256 ?? "";
  const userText = typeof username === "string" && username.length <= 200 ? username : "";
  const passText = typeof password === "string" && password.length <= 200 ? password : "";
  const userOk = hexEqual(sha256Hex(userText), userHash);
  const passOk = hexEqual(sha256Hex(passText), passHash);
  const lengthOk = username === userText && password === passText && userText !== "" && passText !== "";
  const configured = isHex64(userHash) && isHex64(passHash) && sessionSecret(env) != null;
  return { configured, ok: configured && lengthOk && userOk && passOk };
}

export function wantsSecure(request, env) {
  if (env.VERCEL) return true;
  const forwarded = request.headers.get("x-forwarded-proto");
  if (forwarded) return forwarded.split(",")[0].trim() === "https";
  return new URL(request.url).protocol === "https:";
}

export function readCookie(header, name) {
  if (!header) return "";
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return "";
}

export function isSameOrigin(request) {
  const origin = request.headers.get("origin");
  // Referrer-Policy: no-referrer makes browsers send "Origin: null" on form posts.
  // A concrete other origin is still rejected. SameSite=Lax blocks cross-site cookie posts.
  if (!origin || origin === "null") return true;
  const host = (request.headers.get("x-forwarded-host") || request.headers.get("host") || "").split(",")[0].trim();
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function cookieParts(value, { secure, maxAge }) {
  const parts = [`session=${value}`, "HttpOnly", "SameSite=Lax", "Path=/", `Max-Age=${maxAge}`];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export async function sessionCookie(secret, { secure, now = Date.now() }) {
  const token = await signSession(secret, now);
  return cookieParts(token, { secure, maxAge: SESSION_MAX_AGE_SECONDS });
}

export function clearSessionCookie({ secure }) {
  return cookieParts("", { secure, maxAge: 0 });
}
