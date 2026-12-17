import { login } from "../lib/routes.js";

export function POST(request) {
  return login(request);
}
