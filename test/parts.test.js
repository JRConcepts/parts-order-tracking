import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  LINE_ID_SEP,
  SEARCH_FIELDS,
  TAIL,
  carrierFilters,
  fieldText,
  lineContentKey,
  parseParts,
  rowsInView,
  selectRows,
  trackUrl,
  withLineIds,
} from "../lib/parts.js";

// The shipped list. Update these when orders are added on purpose.
const EXPECTED_COUNT = 227;
const ORDER_HASH = "65e729bdb17cc9d4335fb0495b6aa9bbce5917ba222c84593313299c7f6a4dd9";
const SOURCE_HASH = "e40094d561ceeb011513e7a5c88659f7de8d072a9d012918dfa3840f07f79116";
const NOTE_HASH = "0d8bf3170ac2ec0b88cbfb37ee12300452e4b5832c091645aa7c49f2e4513819";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataPath = path.join(root, "data", "parts.txt");
const sha = (value) => crypto.createHash("sha256").update(value).digest("hex");

const text = fs.readFileSync(dataPath, "utf8");
const { orders, sources, notes } = parseParts(text);

test("data file keeps every source line", () => {
  const fileLines = text.split("@@ORDERS\n")[1].replace(/\n$/, "").split("\n");
  assert.equal(fileLines.length, EXPECTED_COUNT);
  assert.equal(orders.length, EXPECTED_COUNT);
  assert.deepEqual(orders.map((row) => row.raw), fileLines);
  assert.equal(sha(fileLines.join("\n")), ORDER_HASH);
  assert.equal(sources.length, 22);
  assert.equal(sources[0], "1b67c793");
  assert.equal(sources[19], "ed0770f4");
  assert.equal(sha(sources.join("\n")), SOURCE_HASH);
  assert.equal(notes.length, 8);
  assert.equal(notes[0], "");
  assert.equal(sha(notes.join("\n")), NOTE_HASH);
  assert.equal(orders[0].raw, "|6700302670|1|Tail load (overnight stock truck)||12/07|SO000748417|350352|||0|0");
  assert.equal(orders.at(-1).raw, "SA121626|8934847050A1|1|FedEx|542582478973|12/18|SO000778247||5553789|YC301184|21|0");
});

test("carrier counts and filters", () => {
  assert.equal(orders.filter((row) => row.carrier === "UPS").length, 115);
  assert.equal(orders.filter((row) => row.carrier === "FedEx").length, 95);
  assert.equal(orders.filter((row) => row.carrier === TAIL).length, 13);
  assert.equal(orders.filter((row) => row.carrier === "").length, 4);
  assert.deepEqual(
    carrierFilters(orders).map((filter) => [filter.value, filter.label, filter.count]),
    [
      ["all", "All carriers", 227],
      ["UPS", "UPS", 115],
      ["FedEx", "FedEx", 95],
      [TAIL, "Tail load", 13],
      ["none", "No carrier listed", 4],
    ],
  );
});

test("tracking links only for UPS and FedEx", () => {
  for (const row of orders) {
    const url = trackUrl(row.carrier, row.tracking);
    if (row.carrier === "UPS") {
      assert.equal(url, `https://www.ups.com/track?tracknum=${row.tracking}`);
    } else if (row.carrier === "FedEx") {
      assert.equal(url, `https://www.fedex.com/fedextrack/?trknbr=${row.tracking}`);
    } else {
      assert.equal(url, null);
    }
  }
  assert.ok(orders.filter((row) => row.carrier === TAIL).every((row) => row.tracking === ""));
  assert.equal(trackUrl("UPS", "OMEM3"), "https://www.ups.com/track?tracknum=OMEM3");
  assert.equal(trackUrl("", "OMEM3"), null);
  assert.equal(trackUrl("FedEx", "12 34"), null);
  assert.equal(trackUrl("UPS", "javascript:alert(1)"), null);
  assert.equal(trackUrl(TAIL, "12345"), null);
});

test("search covers part, order ref, tracking, sales order, and invoice", () => {
  assert.deepEqual(SEARCH_FIELDS, ["part", "orderRef", "tracking", "salesOrder", "invoice"]);
  assert.equal(selectRows(orders, { query: "   " }).length, 227);

  const byInvoice = selectRows(orders, { query: "350352" });
  assert.equal(byInvoice.length, 1);
  assert.equal(byInvoice[0].part, "6700302670");
  assert.equal(byInvoice[0].carrier, TAIL);

  const byOrder = selectRows(orders, { query: "so000748417" });
  assert.equal(byOrder.length, 1);
  assert.equal(byOrder[0].part, "6700302670");

  const byTracking = selectRows(orders, { query: "1Z40W3610140915284" });
  assert.equal(byTracking.length, 1);
  assert.equal(byTracking[0].carrier, "UPS");
  assert.equal(trackUrl(byTracking[0].carrier, byTracking[0].tracking), "https://www.ups.com/track?tracknum=1Z40W3610140915284");

  const byFedEx = selectRows(orders, { query: "534593344125" });
  assert.equal(byFedEx.length, 1);
  assert.equal(byFedEx[0].carrier, "FedEx");
  assert.equal(trackUrl(byFedEx[0].carrier, byFedEx[0].tracking), "https://www.fedex.com/fedextrack/?trknbr=534593344125");

  assert.equal(selectRows(orders, { query: "kept both as printed" }).length, 0);
  const duplicates = selectRows(orders, { query: "9011908814" }).filter((row) => row.note.includes("kept both as printed"));
  assert.deepEqual(duplicates.map((row) => row.qty).sort((a, b) => a - b), [1, 10]);
  assert.equal(duplicates[0].tracking, "534593329309");

  assert.equal(selectRows(orders, { carrier: TAIL, query: "6700302670" }).length, 1);
  assert.equal(selectRows(orders, { carrier: "UPS", query: "6700302670" }).length, 0);
  assert.equal(selectRows(orders, { carrier: "none" }).length, 4);
  assert.deepEqual(
    selectRows(orders, { carrier: "none", sortKey: "date", sortDir: "asc" }).map((row) => row.tracking),
    ["OMEM3", "OMEM6", "OMEM6", "3962537920"],
  );
});

test("notes from the source stay on the row", () => {
  const omem = orders.find((row) => row.tracking === "OMEM3");
  assert.equal(
    omem.note,
    'Carrier blank on email; "OMEM3" is not a carrier tracking number and has no tracking link. Order Ref blank on email.',
  );
  assert.equal(fieldText(omem, "carrier"), "Not listed");
  assert.equal(fieldText(omem, "orderRef"), "none on email");

  const noSalesOrder = orders.find((row) => row.part === "633100R910B0");
  assert.equal(noSalesOrder.note, 'Sales Order shows "No data available" on email.');
  assert.equal(noSalesOrder.salesOrder, "");
  assert.equal(fieldText(noSalesOrder, "orderRef"), "none on email");

  const unidentified = orders.find((row) => row.tracking === "3962537920");
  assert.equal(unidentified.note, "Carrier blank on email; tracking number has no carrier link, carrier not identified.");
  assert.equal(trackUrl(unidentified.carrier, unidentified.tracking), null);
});

test("columns sort, with blanks last", () => {
  const byDate = selectRows(orders, { sortKey: "date", sortDir: "asc" });
  assert.equal(byDate[0].date, "12/01");
  assert.equal(byDate.at(-1).date, "12/18");
  let lastDate = -1;
  let lastIndex = -1;
  for (const row of byDate) {
    const value = Number(row.date.slice(0, 2)) * 100 + Number(row.date.slice(3, 5));
    if (value === lastDate) assert.ok(row.index > lastIndex);
    else assert.ok(value > lastDate);
    lastDate = value;
    lastIndex = row.index;
  }

  const newest = selectRows(orders, { sortKey: "date", sortDir: "desc" });
  assert.equal(newest[0].date, "12/18");
  assert.equal(newest.at(-1).date, "12/01");

  const byQty = selectRows(orders, { sortKey: "qty", sortDir: "desc" }).map((row) => row.qty);
  for (let i = 1; i < byQty.length; i += 1) assert.ok(byQty[i] <= byQty[i - 1]);
  assert.equal(byQty[0], Math.max(...orders.map((row) => row.qty)));

  const carriers = selectRows(orders, { sortKey: "carrier", sortDir: "asc" });
  assert.equal(carriers[0].carrier, "FedEx");
  assert.equal(carriers.at(-1).carrier, "");
  const carriersDesc = selectRows(orders, { sortKey: "carrier", sortDir: "desc" });
  assert.equal(carriersDesc[0].carrier, "UPS");
  assert.equal(carriersDesc.at(-1).carrier, "");
});

test("a bad line is rejected and a new line can be appended", () => {
  assert.throws(() => parseParts("@@ORDERS\na|b|c\n"), /expected 12 fields/);
  const extra = `${text}R100|0000000000|2|UPS|1Z999AA10123456784|12/18|SO000000001||8AAA0001|T000001|0|0\n`;
  const parsed = parseParts(extra);
  assert.equal(parsed.orders.length, 228);
  assert.equal(parsed.orders.at(-1).part, "0000000000");
  assert.equal(parsed.orders.at(-1).qty, 2);
  assert.equal(
    trackUrl(parsed.orders.at(-1).carrier, parsed.orders.at(-1).tracking),
    "https://www.ups.com/track?tracknum=1Z999AA10123456784",
  );
});

test("the page does not carry dealership branding", () => {
  const banned = ["Toyota", "Boulware", "09212"];
  const files = [
    "templates/index.html",
    "templates/login.html",
    "assets/app.js",
    "assets/styles.css",
    "data/parts.txt",
    "README.md",
    "lib/parts.js",
  ];
  for (const file of files) {
    const body = fs.readFileSync(path.join(root, file), "utf8");
    for (const word of banned) {
      assert.equal(body.includes(word), false, `${file} contains ${word}`);
    }
  }
  const html = fs.readFileSync(path.join(root, "templates/index.html"), "utf8");
  assert.match(html, /<title>Parts Order Tracking<\/title>/);
  assert.match(html, /<h1>Parts Order Tracking<\/h1>/);
  assert.match(html, /href="\/styles\.css"/);
  assert.match(html, /src="\/app\.js"/);
  assert.match(html, /Log out/);
  assert.match(html, /Show archived/);
  assert.match(html, /Archive all received/);
  const app = fs.readFileSync(path.join(root, "assets/app.js"), "utf8");
  assert.match(app, /fetch\("\/api\/parts"/);
  assert.doesNotMatch(app, /parts\.txt/);
  assert.doesNotMatch(app, /AUTH_|SESSION_SECRET|BLOB_READ_WRITE_TOKEN/);
});

test("line ids stay put when a line is appended", () => {
  const identified = withLineIds(orders);
  assert.equal(identified.length, EXPECTED_COUNT);
  assert.equal(new Set(identified.map((row) => row.id)).size, EXPECTED_COUNT);
  assert.equal(identified[0].id, lineContentKey(orders[0]));
  assert.equal(identified.at(-1).id, lineContentKey(orders.at(-1)));

  const extra = parseParts(`${text}R100|0000000000|2|UPS|1Z999AA10123456784|12/18|SO000000001||8AAA0001|T000001|0|0\n`);
  const appended = withLineIds(extra.orders);
  assert.deepEqual(appended.slice(0, EXPECTED_COUNT).map((row) => row.id), identified.map((row) => row.id));
  assert.equal(appended.at(-1).id, lineContentKey(appended.at(-1)));

  const duplicate = parseParts([
    "@@ORDERS",
    "A|111|1|UPS|TRACK|12/01|SO1||MU|SHIP|0|0",
    "A|111|1|UPS|TRACK|12/02|SO2||MU|SHIP|0|0",
    "B|222|1|FedEx|FX1|12/03|SO3||MU|SHIP2|0|0",
    "@@SOURCES",
    "0|src",
    "@@NOTES",
    "0|",
    "",
  ].join("\n"));
  const rows = withLineIds(duplicate.orders);
  assert.equal(rows[0].id, lineContentKey(rows[0]));
  assert.equal(rows[1].id, `${lineContentKey(rows[0])}${LINE_ID_SEP}${rows[1].index}`);
  assert.equal(rows[2].id, lineContentKey(rows[2]));
  assert.equal(new Set(rows.map((row) => row.id)).size, 3);
});

test("archived lines are hidden until asked for", () => {
  const rows = [
    { part: "a", archivedAt: "" },
    { part: "b", archivedAt: "2026-12-17T00:00:00.000Z" },
    { part: "c" },
  ];
  assert.deepEqual(rowsInView(rows, false).map((row) => row.part), ["a", "c"]);
  assert.deepEqual(rowsInView(rows, true).map((row) => row.part), ["a", "b", "c"]);
});
