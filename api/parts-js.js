import { serveAsset } from "../lib/routes.js";

export function GET(request) {
  return serveAsset(request, "parts.js");
}

export function HEAD(request) {
  return serveAsset(request, "parts.js");
}
