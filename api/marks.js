import { postMarks } from "../lib/routes.js";

export function POST(request) {
  return postMarks(request);
}
