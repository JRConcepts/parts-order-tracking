import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadOrders, readOrdersText } from "./lib/orders.js";
import { route } from "./lib/routes.js";

const root = path.dirname(fileURLToPath(import.meta.url));

async function toRequest(req) {
  const host = req.headers.host || "127.0.0.1";
  const url = new URL(req.url ?? "/", `http://${host}`);
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value == null) continue;
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
    } else {
      headers.append(key, value);
    }
  }
  const method = req.method || "GET";
  if (method === "GET" || method === "HEAD") return new Request(url, { method, headers });
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 65536) break;
    chunks.push(chunk);
  }
  return new Request(url, { method, headers, body: Buffer.concat(chunks) });
}

async function writeResponse(res, response, method) {
  const headers = {};
  const cookies = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  response.headers.forEach((value, key) => {
    if (key === "set-cookie") return;
    headers[key] = value;
  });
  if (cookies.length === 1) headers["set-cookie"] = cookies[0];
  else if (cookies.length > 1) headers["set-cookie"] = cookies;
  const body = method === "HEAD" ? undefined : Buffer.from(await response.arrayBuffer());
  res.writeHead(response.status, headers);
  res.end(body);
}

export function createServer(options = {}) {
  return http.createServer(async (req, res) => {
    try {
      const request = await toRequest(req);
      const response = await route(request, options);
      await writeResponse(res, response, req.method);
    } catch (error) {
      console.error(error instanceof Error ? error.message : error);
      res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      res.end("Could not handle the request.");
    }
  });
}

function main() {
  let count = 0;
  try {
    count = loadOrders(readOrdersText()).length;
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
if (invokedPath === fileURLToPath(import.meta.url) || invokedPath === path.join(root, "server.js")) main();
