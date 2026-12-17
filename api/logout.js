import { logout } from "../lib/routes.js";

export function POST(request) {
  return logout(request);
}
