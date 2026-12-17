import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { archiveAllReceived, setArchived, setReceived, updateMarks } from "../lib/marks.js";
import { MARKS_PATHNAME, blobStore, fileStore, parseMarks } from "../lib/store.js";

test("received keeps its timestamp and archive requires it", () => {
  let marks = setReceived({}, "a", true, "t1");
  marks = setReceived(marks, "a", true, "t2");
  assert.equal(marks.a.receivedAt, "t1");
  assert.equal(marks.a.archivedAt, undefined);

  marks = setArchived(marks, "a", true, "t3");
  assert.equal(marks.a.archivedAt, "t3");
  marks = setArchived(marks, "a", true, "t4");
  assert.equal(marks.a.archivedAt, "t3");
  marks = setArchived(marks, "a", false, "t5");
  assert.equal(marks.a.archivedAt, undefined);
  assert.equal(marks.a.receivedAt, "t1");

  marks = setReceived(marks, "a", false, "t6");
  assert.equal(marks.a, undefined);
  assert.throws(() => setArchived({}, "missing", true, "t7"), (error) => error.code === "NOT_RECEIVED");
});

test("archive all received skips lines that are not received", () => {
  let marks = setReceived({}, "a", true, "t1");
  marks = setReceived(marks, "b", true, "t1");
  marks = setArchived(marks, "a", true, "t1");
  marks = archiveAllReceived(marks, ["a", "b", "c"], "t2");
  assert.equal(marks.a.archivedAt, "t1");
  assert.equal(marks.b.receivedAt, "t1");
  assert.equal(marks.b.archivedAt, "t2");
  assert.equal(marks.c, undefined);
});

test("saving marks re-reads before it writes", async () => {
  const states = [{}, { other: { receivedAt: "t0" } }];
  let reads = 0;
  let written = null;
  const store = {
    async read() {
      const value = states[Math.min(reads, states.length - 1)];
      reads += 1;
      return structuredClone(value);
    },
    async write(next) {
      written = next;
    },
  };
  await updateMarks(store, (marks) => setReceived(marks, "line", true, "t1"));
  assert.equal(written.other.receivedAt, "t0");
  assert.equal(written.line.receivedAt, "t1");
  assert.ok(reads >= 4);
});

test("a local marks file round-trips", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "parts-marks-"));
  try {
    const store = fileStore(path.join(dir, "marks.json"));
    assert.deepEqual(await store.read(), {});
    await store.write({ a: { receivedAt: "t" } });
    assert.equal((await store.read()).a.receivedAt, "t");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the blob store is one private object", async () => {
  let stored = null;
  const calls = [];
  const client = {
    async get(pathname, options) {
      calls.push(["get", pathname, options]);
      if (stored == null) return null;
      return { statusCode: 200, stream: new Response(stored).body };
    },
    async put(pathname, body, options) {
      calls.push(["put", pathname, options]);
      stored = body;
    },
  };
  const store = blobStore(client);
  assert.deepEqual(await store.read(), {});
  await store.write({ a: { receivedAt: "t" } });
  assert.equal((await store.read()).a.receivedAt, "t");
  assert.equal(calls[0][1], MARKS_PATHNAME);
  assert.deepEqual(calls[0][2], { access: "private", useCache: false });
  assert.equal(calls[1][2].access, "private");
  assert.equal(calls[1][2].allowOverwrite, true);
  assert.equal(calls[1][2].addRandomSuffix, false);
  assert.equal(calls[1][2].contentType, "application/json");

  const missing = new Error("missing");
  missing.name = "BlobNotFoundError";
  const empty = blobStore({
    async get() {
      throw missing;
    },
    async put() {
      throw new Error("should not write");
    },
  });
  assert.deepEqual(await empty.read(), {});

  const broken = blobStore({
    async get() {
      return { statusCode: 200, stream: new Response("[]").body };
    },
  });
  await assert.rejects(() => broken.read(), /Marks file is invalid/);
  assert.throws(() => parseMarks("{"), /JSON/);
});
