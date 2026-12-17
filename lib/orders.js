import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { markFor } from "./marks.js";
import { parseParts, withLineIds } from "./parts.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function projectFile(...parts) {
  const fromModule = path.join(root, ...parts);
  if (existsSync(fromModule)) return fromModule;
  const fromCwd = path.join(process.cwd(), ...parts);
  if (existsSync(fromCwd)) return fromCwd;
  return fromModule;
}

export function readOrdersText() {
  return readFileSync(projectFile("data", "parts.txt"), "utf8");
}

export function loadOrders(text = readOrdersText()) {
  return withLineIds(parseParts(text).orders);
}

const PUBLIC_KEYS = ["id", "index", "orderRef", "part", "qty", "carrier", "tracking", "date", "salesOrder", "invoice", "mu", "shipperRef", "note"];

export function presentOrders(orders, marks) {
  return orders.map((row) => {
    const view = {};
    for (const key of PUBLIC_KEYS) view[key] = row[key];
    return { ...view, ...markFor(marks, row.id) };
  });
}
