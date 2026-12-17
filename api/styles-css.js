import { serveAsset } from "../lib/routes.js";

export function GET(request) {
  return serveAsset(request, "styles.css");
}

export function HEAD(request) {
  return serveAsset(request, "styles.css");
}
