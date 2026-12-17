import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseParts } from "./lib/parts.js";

const root = path.dirname(fileURLToPath(import.meta.url));
const dataPath = path.join(root, "data", "parts.txt");

const files = {
  "/": "public/index.html",
  "/index.html": "public/index.html",
  "/styles.css": "public/styles.css",
  "/app.js": "public/app.js",
  "/lib/parts.js": "lib/parts.js",
  "/data/parts.txt": "data/parts.txt",
};

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

const securityHeaders = {
  "Cache-Control": "no-cache",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

export function createServer() {
  return http.createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (url.pathname === "/favicon.ico") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD", "Content-Type": "text/plain; charset=utf-8" });
      response.end("Method not allowed");
      return;
    }
    const relative = files[url.pathname];
    if (!relative) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }
    fs.readFile(path.join(root, relative), (error, body) => {
      if (error) {
        response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
        response.end("Could not read the page.");
        return;
      }
      const type = types[path.extname(relative)] ?? "application/octet-stream";
      response.writeHead(200, { "Content-Type": type, ...securityHeaders });
      response.end(request.method === "HEAD" ? undefined : body);
    });
  });
}

function main() {
  let count = 0;
  try {
    count = parseParts(fs.readFileSync(dataPath, "utf8")).orders.length;
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
  if (count === 0) {
    console.error("No part lines in data/parts.txt");
    process.exit(1);
  }
  const port = Number(process.env.PORT) || 4173;
  const server = createServer();
  server.on("error", (error) => {
    console.error(error.message);
    process.exit(1);
  });
  server.listen(port, "0.0.0.0", () => {
    console.log("Parts Order Tracking");
    console.log(`http://127.0.0.1:${port}`);
    console.log(`${count} part lines from data/parts.txt`);
  });
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) main();
