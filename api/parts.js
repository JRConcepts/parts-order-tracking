import { getParts } from "../lib/routes.js";

export function GET(request) {
  return getParts(request);
}

export function HEAD(request) {
  return getParts(request);
}
