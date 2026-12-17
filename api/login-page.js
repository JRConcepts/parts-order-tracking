import { loginPage } from "../lib/routes.js";

export function GET(request) {
  return loginPage(request);
}

export function HEAD(request) {
  return loginPage(request);
}
