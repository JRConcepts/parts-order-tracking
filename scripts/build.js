import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseParts } from "../lib/parts.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const text = fs.readFileSync(path.join(root, "data", "parts.txt"), "utf8");
const { orders } = parseParts(text);
if (orders.length === 0) {
  console.error("No part lines in data/parts.txt");
  process.exit(1);
}

fs.rmSync(path.join(root, "dist"), { recursive: true, force: true });

const publicDir = path.join(root, "public");
const allowed = new Set([".gitkeep"]);
if (fs.existsSync(publicDir)) {
  const extra = fs.readdirSync(publicDir).filter((name) => !allowed.has(name));
  if (extra.length > 0) {
    console.error(`public/ must stay empty so the order list is not a static file. Found: ${extra.join(", ")}`);
    process.exit(1);
  }
}

console.log(`Parts order tracker ready: ${orders.length} part lines`);
console.log("No static site is written. data/parts.txt stays on the server.");
