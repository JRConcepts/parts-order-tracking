import { markFor } from "./marks.js";
import { parseParts, withLineIds } from "./parts.js";
import { readOrdersText } from "./files.js";

export { readOrdersText };

export function loadOrders(text = readOrdersText()) {
  return withLineIds(parseParts(text).orders);
}

const PUBLIC_KEYS = ["id", "index", "orderRef", "part", "qty", "carrier", "tracking", "date", "salesOrder", "invoice", "mu", "shipperRef", "note"];

export function presentOrders(orders, marks) {
  return orders.map((row) => {
    const view = {};
    for (const key of PUBLIC_KEYS) view[key] = row[key];
    return { ...view, ...markFor(marks, row.id) };
  });
}
