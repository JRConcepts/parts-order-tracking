import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseParts } from "../lib/parts.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataPath = path.join(root, "data", "parts.txt");
const dist = path.join(root, "dist");
const { orders } = parseParts(fs.readFileSync(dataPath, "utf8"));

if (orders.length === 0) {
  console.error("No part lines in data/parts.txt");
  process.exit(1);
}

const html = fs.readFileSync(path.join(root, "public", "index.html"), "utf8");
const app = fs.readFileSync(path.join(root, "public", "app.js"), "utf8");
if (/<(?:link|script)[^>]+(?:href|src)="\//.test(html)) {
  console.error("index.html uses a root-absolute asset path. Pages needs a relative path.");
  process.exit(1);
}
if (app.includes('fetch("/') || app.includes("fetch('/")) {
  console.error("app.js fetches a root-absolute path. Pages needs a relative path.");
  process.exit(1);
}

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, "lib"), { recursive: true });
fs.mkdirSync(path.join(dist, "data"), { recursive: true });
for (const file of ["index.html", "styles.css", "app.js"]) {
  fs.copyFileSync(path.join(root, "public", file), path.join(dist, file));
}
fs.copyFileSync(path.join(root, "lib", "parts.js"), path.join(dist, "lib", "parts.js"));
fs.copyFileSync(dataPath, path.join(dist, "data", "parts.txt"));
fs.writeFileSync(path.join(dist, ".nojekyll"), "");

console.log(`Built Parts Order Tracking: ${orders.length} part lines`);
console.log(dist);
