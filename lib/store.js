import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { get, put } from "@vercel/blob";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const MARKS_PATHNAME = "parts-order-marks.json";

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function parseMarks(text) {
  if (!String(text).trim()) return {};
  const value = JSON.parse(text);
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Marks file is invalid");
  }
  return value;
}

export function memoryStore(initial = {}) {
  let marks = clone(initial);
  return {
    async read() {
      return clone(marks);
    },
    async write(next) {
      marks = clone(next);
    },
  };
}

export function fileStore(filePath = path.join(root, ".data", "marks.json")) {
  return {
    async read() {
      try {
        return parseMarks(readFileSync(filePath, "utf8"));
      } catch (error) {
        if (error && error.code === "ENOENT") return {};
        throw error;
      }
    },
    async write(marks) {
      mkdirSync(path.dirname(filePath), { recursive: true });
      const tmp = `${filePath}.${process.pid}.tmp`;
      writeFileSync(tmp, JSON.stringify(marks));
      renameSync(tmp, filePath);
    },
  };
}

export function blobStore(client = { get, put }) {
  return {
    async read() {
      let result;
      try {
        result = await client.get(MARKS_PATHNAME, { access: "private", useCache: false });
      } catch (error) {
        if (error && (error.status === 404 || error.name === "BlobNotFoundError")) return {};
        throw error;
      }
      if (result == null) return {};
      if (result.statusCode !== 200 || !result.stream) throw new Error("Could not read marks");
      return parseMarks(await new Response(result.stream).text());
    },
    async write(marks) {
      await client.put(MARKS_PATHNAME, JSON.stringify(marks), {
        access: "private",
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: "application/json",
        cacheControlMaxAge: 60,
      });
    },
  };
}

function failingStore(message) {
  const fail = async () => {
    throw new Error(message);
  };
  return { read: fail, write: fail };
}

export function getMarksStore(env = process.env) {
  if (env.BLOB_READ_WRITE_TOKEN) return blobStore();
  if (env.VERCEL) return failingStore("Marks storage is not configured.");
  return fileStore();
}
