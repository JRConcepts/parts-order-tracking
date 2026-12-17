import { readFileSync } from "node:fs";
import {
  checkCredentials,
  clearSessionCookie,
  isSameOrigin,
  readCookie,
  sessionCookie,
  sessionSecret,
  wantsSecure,
} from "./auth.js";
import { archiveAllReceived, setArchived, setReceived, updateMarks } from "./marks.js";
import { loadOrders, presentOrders, projectFile, readOrdersText } from "./orders.js";
import { verifySession } from "./session.js";
import { getMarksStore } from "./store.js";

const securityHeaders = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
  "content-security-policy":
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; connect-src 'self'",
};

const ASSETS = {
  "styles.css": { file: ["assets", "styles.css"], type: "text/css; charset=utf-8", auth: false },
  "app.js": { file: ["assets", "app.js"], type: "text/javascript; charset=utf-8", auth: true },
  "parts.js": { file: ["lib", "parts.js"], type: "text/javascript; charset=utf-8", auth: true },
};

const LOGIN_MESSAGES = {
  "1": "The username or password is wrong.",
  config: "Sign-in is not configured.",
};

function resolve(options = {}) {
  const env = options.env ?? process.env;
  return {
    env,
    store: options.store ?? getMarksStore(env),
    now: options.now ?? (() => new Date().toISOString()),
  };
}

function withSecurity(headers) {
  const next = new Headers(headers);
  for (const [key, value] of Object.entries(securityHeaders)) next.set(key, value);
  return next;
}

function json(data, status = 200, extra) {
  const headers = withSecurity({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "private, no-store",
  });
  if (extra) for (const [key, value] of Object.entries(extra)) headers.append(key, value);
  return new Response(JSON.stringify(data), { status, headers });
}

function html(body, status = 200) {
  return new Response(body, {
    status,
    headers: withSecurity({
      "content-type": "text/html; charset=utf-8",
      "cache-control": "private, no-store",
    }),
  });
}

function text(body, status, extra) {
  const headers = withSecurity({ "content-type": "text/plain; charset=utf-8", "cache-control": "private, no-store" });
  if (extra) for (const [key, value] of Object.entries(extra)) headers.set(key, value);
  return new Response(body, { status, headers });
}

function redirect(location, cookie) {
  const headers = withSecurity({ location, "cache-control": "private, no-store" });
  if (cookie) headers.append("set-cookie", cookie);
  return new Response(null, { status: 303, headers });
}

function methodNotAllowed(allow) {
  return text("Method not allowed", 405, { allow });
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}

async function readBody(request) {
  const length = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(length) && length > 65536) throw new Error("too large");
  const body = await request.text();
  if (body.length > 65536) throw new Error("too large");
  return body;
}

async function sessionOk(request, env) {
  const secret = sessionSecret(env);
  if (!secret) return { configured: false, ok: false };
  const token = readCookie(request.headers.get("cookie"), "session");
  if (!token) return { configured: true, ok: false };
  return { configured: true, ok: await verifySession(token, secret) };
}

async function requirePage(request, env) {
  const session = await sessionOk(request, env);
  if (!session.configured) return redirect("/login?error=config");
  if (!session.ok) return redirect("/login");
  return null;
}

async function requireApi(request, env) {
  const session = await sessionOk(request, env);
  if (!session.configured) return json({ error: "Sign-in is not configured." }, 500);
  if (!session.ok) return json({ error: "Sign in required." }, 401);
  return null;
}

function readOrderList() {
  try {
    return loadOrders(readOrdersText());
  } catch {
    return null;
  }
}

export function loginPage(request) {
  if (request.method !== "GET" && request.method !== "HEAD") return methodNotAllowed("GET, HEAD");
  const code = new URL(request.url).searchParams.get("error");
  const message = LOGIN_MESSAGES[code] ?? "";
  const page = readFileSync(projectFile("templates", "login.html"), "utf8").replace(
    "{{message}}",
    message ? `<p class="error" role="alert">${escapeHtml(message)}</p>` : "",
  );
  return html(page);
}

export async function homePage(request, options) {
  if (request.method !== "GET" && request.method !== "HEAD") return methodNotAllowed("GET, HEAD");
  const ctx = resolve(options);
  const denied = await requirePage(request, ctx.env);
  if (denied) return denied;
  return html(readFileSync(projectFile("templates", "index.html"), "utf8"));
}

export async function login(request, options) {
  if (request.method !== "POST") return methodNotAllowed("POST");
  const ctx = resolve(options);
  if (!isSameOrigin(request)) return json({ error: "Cross-origin request was rejected." }, 403);
  let username = "";
  let password = "";
  try {
    const params = new URLSearchParams(await readBody(request));
    username = params.get("username") ?? "";
    password = params.get("password") ?? "";
  } catch {
    return redirect("/login?error=1");
  }
  const result = checkCredentials(username, password, ctx.env);
  if (!result.configured) return redirect("/login?error=config");
  if (!result.ok) return redirect("/login?error=1");
  const cookie = await sessionCookie(sessionSecret(ctx.env), { secure: wantsSecure(request, ctx.env) });
  return redirect("/", cookie);
}

export async function logout(request, options) {
  if (request.method !== "POST") return methodNotAllowed("POST");
  const ctx = resolve(options);
  if (!isSameOrigin(request)) return json({ error: "Cross-origin request was rejected." }, 403);
  const cookie = clearSessionCookie({ secure: wantsSecure(request, ctx.env) });
  return redirect("/login", cookie);
}

export async function getParts(request, options) {
  if (request.method !== "GET" && request.method !== "HEAD") return methodNotAllowed("GET, HEAD");
  const ctx = resolve(options);
  const denied = await requireApi(request, ctx.env);
  if (denied) return denied;
  const orders = readOrderList();
  if (!orders || orders.length === 0) return json({ error: "Could not read the order list." }, 500);
  let marks;
  try {
    marks = await ctx.store.read();
  } catch {
    return json({ error: "Could not load marks." }, 500);
  }
  return json({ orders: presentOrders(orders, marks) });
}

export async function postMarks(request, options) {
  if (request.method !== "POST") return methodNotAllowed("POST");
  const ctx = resolve(options);
  if (!isSameOrigin(request)) return json({ error: "Cross-origin request was rejected." }, 403);
  const denied = await requireApi(request, ctx.env);
  if (denied) return denied;
  let body;
  try {
    body = JSON.parse(await readBody(request));
  } catch {
    return json({ error: "Invalid request." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid request." }, 400);
  const orders = readOrderList();
  if (!orders || orders.length === 0) return json({ error: "Could not read the order list." }, 500);
  const ids = new Set(orders.map((row) => row.id));
  const stamp = ctx.now();
  try {
    if (body.action === "archive-all-received" && body.id == null && body.received == null && body.archived == null) {
      await updateMarks(ctx.store, (marks) => archiveAllReceived(marks, ids, stamp));
    } else if (typeof body.id === "string" && ids.has(body.id) && typeof body.received === "boolean" && body.archived == null && body.action == null) {
      await updateMarks(ctx.store, (marks) => setReceived(marks, body.id, body.received, stamp));
    } else if (typeof body.id === "string" && ids.has(body.id) && typeof body.archived === "boolean" && body.received == null && body.action == null) {
      await updateMarks(ctx.store, (marks) => setArchived(marks, body.id, body.archived, stamp));
    } else {
      return json({ error: "Invalid request." }, 400);
    }
  } catch (error) {
    if (error && error.code === "NOT_RECEIVED") return json({ error: error.message }, 400);
    return json({ error: "Could not save marks." }, 500);
  }
  let marks;
  try {
    marks = await ctx.store.read();
  } catch {
    return json({ error: "Could not load marks." }, 500);
  }
  return json({ orders: presentOrders(orders, marks) });
}

export async function serveAsset(request, name, options) {
  if (request.method !== "GET" && request.method !== "HEAD") return methodNotAllowed("GET, HEAD");
  const asset = ASSETS[name];
  if (!asset) return text("Not found", 404);
  if (asset.auth) {
    const ctx = resolve(options);
    const denied = await requireApi(request, ctx.env);
    if (denied) return denied;
  }
  let body;
  try {
    body = readFileSync(projectFile(...asset.file));
  } catch {
    return text("Not found", 404);
  }
  return new Response(body, {
    status: 200,
    headers: withSecurity({
      "content-type": asset.type,
      "cache-control": "no-cache",
    }),
  });
}

export async function route(request, options) {
  const path = new URL(request.url).pathname;
  if (path === "/favicon.ico") return new Response(null, { status: 204, headers: withSecurity({}) });
  if (path === "/login" || path === "/api/login-page") return loginPage(request);
  if (path === "/" || path === "/api/home") return homePage(request, options);
  if (path === "/api/login") return login(request, options);
  if (path === "/api/logout") return logout(request, options);
  if (path === "/api/parts") return getParts(request, options);
  if (path === "/api/marks") return postMarks(request, options);
  if (path === "/styles.css" || path === "/api/styles-css") return serveAsset(request, "styles.css", options);
  if (path === "/app.js" || path === "/api/app-js") return serveAsset(request, "app.js", options);
  if (path === "/lib/parts.js" || path === "/api/parts-js") return serveAsset(request, "parts.js", options);
  return text("Not found", 404);
}
