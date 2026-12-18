import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { sha256Hex } from "../lib/auth.js";
import { memoryStore } from "../lib/store.js";
import { signSession } from "../lib/session.js";
import { createServer } from "../server.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const secret = "test-session-secret-value";

function testEnv(extra = {}) {
  return {
    AUTH_USERNAME_SHA256: sha256Hex("team"),
    AUTH_PASSWORD_SHA256: sha256Hex("secret"),
    SESSION_SECRET: secret,
    ...extra,
  };
}

function cookiePair(response) {
  const list = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  const raw = list[0] || response.headers.get("set-cookie") || "";
  return { raw, pair: raw.split(";")[0] };
}

async function withServer(fn, options = {}) {
  const server = createServer({
    env: options.env ?? testEnv(),
    store: options.store === undefined ? memoryStore() : options.store,
    now: options.now,
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
}

async function login(base, username = "team", password = "secret", headers = {}) {
  return fetch(`${base}/api/login`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
    body: new URLSearchParams({ username, password }),
    redirect: "manual",
  });
}

test("the order list is not a public file", () => {
  assert.equal(fs.existsSync(path.join(root, ".github/workflows/pages.yml")), false);
  assert.deepEqual(fs.readdirSync(path.join(root, "public")), [".gitkeep"]);
  const found = [];
  const skip = new Set(["node_modules", ".git", ".data", "dist"]);
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (skip.has(entry.name) || entry.name === ".vercel") continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === "parts.txt") found.push(path.relative(root, full));
    }
  }
  walk(root);
  assert.deepEqual(found, [path.join("data", "parts.txt")]);

  const config = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
  assert.equal(config.outputDirectory, undefined);
  const includeFiles = config.functions["api/*.js"].includeFiles;
  assert.match(includeFiles, /^\{.+\}$/);
  const patterns = includeFiles.slice(1, -1).split(",");
  const covered = (file) => patterns.some((pattern) => {
    if (pattern.endsWith("/**")) return file.startsWith(`${pattern.slice(0, -3)}/`);
    return file === pattern;
  });
  for (const file of ["data/parts.txt", "templates/login.html", "templates/index.html", "assets/app.js", "assets/styles.css", "lib/parts.js"]) {
    assert.equal(covered(file), true, `${file} is missing from includeFiles`);
  }
  for (const rewrite of config.rewrites) {
    const destination = rewrite.destination.split("?")[0].replace(/^\//, "");
    assert.equal(fs.existsSync(path.join(root, `${destination}.js`)), true, rewrite.destination);
  }
  const built = spawnSync(process.execPath, ["scripts/build.js"], { cwd: root, encoding: "utf8" });
  assert.equal(built.status, 0, built.stderr);
  assert.equal(fs.existsSync(path.join(root, "dist")), false);
  assert.deepEqual(fs.readdirSync(path.join(root, "public")), [".gitkeep"]);
});

test("pages and the order list require a session", async () => {
  await withServer(async (base) => {
    const home = await fetch(`${base}/`, { redirect: "manual" });
    assert.equal(home.status, 303);
    assert.equal(home.headers.get("location"), "/login");

    const parts = await fetch(`${base}/api/parts`);
    assert.equal(parts.status, 401);
    assert.equal((await parts.json()).error, "Sign in required.");
    assert.equal(JSON.stringify(await fetch(`${base}/api/parts`).then((response) => response.text())).includes("6700302670"), false);

    const app = await fetch(`${base}/app.js`);
    assert.equal(app.status, 401);
    const library = await fetch(`${base}/lib/parts.js`);
    assert.equal(library.status, 401);
    const styles = await fetch(`${base}/styles.css`);
    assert.equal(styles.status, 200);
    assert.equal((await styles.text()).includes("6700302670"), false);

    const missing = await fetch(`${base}/data/parts.txt`);
    assert.equal(missing.status, 404);
    assert.equal((await missing.text()).includes("6700302670"), false);

    const loginPage = await fetch(`${base}/login`);
    const loginHtml = await loginPage.text();
    assert.equal(loginPage.status, 200);
    assert.match(loginHtml, /action="\/api\/login"/);
    assert.match(loginHtml, /type="password"/);
    assert.equal(loginHtml.includes("6700302670"), false);
    assert.equal(loginHtml.includes("{{message}}"), false);

    const wrong = await login(base, "team", "nope");
    assert.equal(wrong.status, 303);
    assert.equal(wrong.headers.get("location"), "/login?error=1");
    assert.equal(wrong.headers.get("set-cookie"), null);
    const wrongPage = await fetch(`${base}/login?error=1`);
    assert.match(await wrongPage.text(), /username or password is wrong/);

    const badOrigin = await login(base, "team", "secret", { origin: "https://evil.example" });
    assert.equal(badOrigin.status, 403);
    const nullOrigin = await login(base, "team", "nope", { origin: "null" });
    assert.equal(nullOrigin.status, 303);
    assert.equal(nullOrigin.headers.get("location"), "/login?error=1");

    const signedIn = await login(base);
    assert.equal(signedIn.status, 303);
    assert.equal(signedIn.headers.get("location"), "/");
    const cookie = cookiePair(signedIn);
    assert.match(cookie.raw, /HttpOnly/);
    assert.match(cookie.raw, /SameSite=Lax/);
    assert.match(cookie.raw, /Max-Age=2592000/);
    assert.doesNotMatch(cookie.raw, /Secure/);

    const secure = await login(base, "team", "secret", { "x-forwarded-proto": "https" });
    assert.match(cookiePair(secure).raw, /Secure/);

    const page = await fetch(`${base}/`, { headers: { cookie: cookie.pair } });
    const pageHtml = await page.text();
    assert.equal(page.status, 200);
    assert.match(pageHtml, /Log out/);
    assert.equal(pageHtml.includes("6700302670"), false);

    const authedParts = await fetch(`${base}/api/parts`, { headers: { cookie: cookie.pair } });
    const payload = await authedParts.json();
    assert.equal(authedParts.status, 200);
    assert.equal(payload.orders.length, 227);
    assert.equal(payload.orders[0].part, "6700302670");
    assert.equal(payload.orders[0].receivedAt, "");
    assert.equal(payload.orders[0].archivedAt, "");
    assert.equal(payload.orders[0].raw, undefined);
    assert.equal(JSON.stringify(payload).includes("@@ORDERS"), false);
    assert.match(payload.orders.find((row) => row.tracking === "OMEM3").note, /OMEM3/);

    const script = await fetch(`${base}/app.js`, { headers: { cookie: cookie.pair } });
    assert.equal(script.status, 200);
    assert.match(script.headers.get("content-type"), /javascript/);
    assert.match(await script.text(), /\/api\/parts/);

    const loggedOut = await fetch(`${base}/api/logout`, {
      method: "POST",
      headers: { cookie: cookie.pair },
      redirect: "manual",
    });
    assert.equal(loggedOut.status, 303);
    assert.equal(loggedOut.headers.get("location"), "/login");
    assert.match(cookiePair(loggedOut).raw, /Max-Age=0/);
    const after = await fetch(`${base}/api/parts`);
    assert.equal(after.status, 401);

    const expired = await signSession(secret, Date.now() - 31 * 24 * 60 * 60 * 1000);
    const stale = await fetch(`${base}/api/parts`, { headers: { cookie: `session=${expired}` } });
    assert.equal(stale.status, 401);
    const sessionToken = cookie.pair.slice("session=".length);
    const [tokenPayload, tokenSignature] = sessionToken.split(".");
    const flipped = tokenSignature[0] === "A" ? "B" : "A";
    const tampered = `session=${tokenPayload}.${flipped}${tokenSignature.slice(1)}`;
    const forged = await fetch(`${base}/api/parts`, { headers: { cookie: tampered } });
    assert.equal(forged.status, 401);
  });
});

test("https on Vercel sets a secure cookie and marks stay shared", async () => {
  const stamps = [
    "2026-12-17T15:00:00.000Z",
    "2026-12-17T16:00:00.000Z",
    "2026-12-17T17:00:00.000Z",
    "2026-12-17T18:00:00.000Z",
    "2026-12-17T19:00:00.000Z",
  ];
  let tick = 0;
  await withServer(async (base) => {
    const signedIn = await login(base);
    assert.match(cookiePair(signedIn).raw, /Secure/);
    const cookie = cookiePair(signedIn).pair;
    const headers = { cookie, "content-type": "application/json" };

    const first = await fetch(`${base}/api/parts`, { headers: { cookie } });
    const orders = (await first.json()).orders;
    const [left, right, other] = orders;
    async function post(body) {
      const response = await fetch(`${base}/api/marks`, { method: "POST", headers, body: JSON.stringify(body) });
      const payload = await response.json();
      return { status: response.status, payload };
    }

    const received = await post({ id: left.id, received: true });
    assert.equal(received.status, 200);
    assert.equal(received.payload.orders.find((row) => row.id === left.id).receivedAt, stamps[0]);

    const again = await post({ id: left.id, received: true });
    assert.equal(again.payload.orders.find((row) => row.id === left.id).receivedAt, stamps[0]);

    const tooSoon = await post({ id: right.id, archived: true });
    assert.equal(tooSoon.status, 400);

    const archived = await post({ id: left.id, archived: true });
    assert.equal(archived.payload.orders.find((row) => row.id === left.id).archivedAt, stamps[3]);
    const opened = await post({ id: left.id, archived: false });
    const restored = opened.payload.orders.find((row) => row.id === left.id);
    assert.equal(restored.archivedAt, "");
    assert.equal(restored.receivedAt, stamps[0]);

    await post({ id: right.id, received: true });
    const bulk = await post({ action: "archive-all-received" });
    const byId = new Map(bulk.payload.orders.map((row) => [row.id, row]));
    assert.ok(byId.get(left.id).archivedAt);
    assert.ok(byId.get(right.id).archivedAt);
    assert.equal(byId.get(other.id).archivedAt, "");
    assert.equal(bulk.payload.orders.length, 227);

    const cleared = await post({ id: left.id, received: false });
    const gone = cleared.payload.orders.find((row) => row.id === left.id);
    assert.equal(gone.receivedAt, "");
    assert.equal(gone.archivedAt, "");

    const unknown = await post({ id: "missing-line", received: true });
    assert.equal(unknown.status, 400);

    const foreign = await fetch(`${base}/api/marks`, {
      method: "POST",
      headers: { ...headers, origin: "https://evil.example" },
      body: JSON.stringify({ id: right.id, received: false }),
    });
    assert.equal(foreign.status, 403);
  }, {
    env: testEnv({ VERCEL: "1" }),
    now: () => stamps[Math.min(tick++, stamps.length - 1)],
  });
});

test("Vercel without a blob token does not serve marks", async () => {
  await withServer(async (base) => {
    const signedIn = await login(base);
    const response = await fetch(`${base}/api/parts`, { headers: { cookie: cookiePair(signedIn).pair } });
    assert.equal(response.status, 500);
    assert.equal((await response.json()).error, "Could not load marks.");
  }, { env: testEnv({ VERCEL: "1" }), store: null });
});

test("sign-in reports missing configuration", async () => {
  await withServer(async (base) => {
    const response = await login(base);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), "/login?error=config");
    assert.match(await (await fetch(`${base}/login?error=config`)).text(), /not configured/);
  }, {
    env: { AUTH_USERNAME_SHA256: "abcd", AUTH_PASSWORD_SHA256: "abcd", SESSION_SECRET: "short" },
  });
});
