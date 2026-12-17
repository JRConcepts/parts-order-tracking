import { homePage } from "../lib/routes.js";

export function GET(request) {
  return homePage(request);
}

export function HEAD(request) {
  return homePage(request);
}
