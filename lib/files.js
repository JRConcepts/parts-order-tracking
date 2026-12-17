import { readFileSync } from "node:fs";
import { join } from "node:path";

// Each read uses a static path so @vercel/nft includes the file, and falls back
// to the function root (process.cwd() is /var/task on Vercel).
function readText(moduleUrl, cwdPath) {
  try {
    return readFileSync(moduleUrl, "utf8");
  } catch (error) {
    if (!error || error.code !== "ENOENT") throw error;
    return readFileSync(cwdPath, "utf8");
  }
}

export function readOrdersText() {
  return readText(new URL("../data/parts.txt", import.meta.url), join(process.cwd(), "data", "parts.txt"));
}

export function readLoginHtml() {
  return readText(new URL("../templates/login.html", import.meta.url), join(process.cwd(), "templates", "login.html"));
}

export function readIndexHtml() {
  return readText(new URL("../templates/index.html", import.meta.url), join(process.cwd(), "templates", "index.html"));
}

export function readStyles() {
  return readText(new URL("../assets/styles.css", import.meta.url), join(process.cwd(), "assets", "styles.css"));
}

export function readAppJs() {
  return readText(new URL("../assets/app.js", import.meta.url), join(process.cwd(), "assets", "app.js"));
}

export function readPartsJs() {
  return readText(new URL("./parts.js", import.meta.url), join(process.cwd(), "lib", "parts.js"));
}
