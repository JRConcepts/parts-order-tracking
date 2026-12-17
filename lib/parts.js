// Parse and query the parts list. The browser and the tests both use this file.

export const TAIL = "Tail load (overnight stock truck)";

export const SEARCH_FIELDS = ["part", "orderRef", "tracking", "salesOrder", "invoice"];

export const COLUMNS = [
  { key: "orderRef", label: "Order ref" },
  { key: "part", label: "Part number", prominent: true },
  { key: "qty", label: "Qty", numeric: true },
  { key: "carrier", label: "Carrier" },
  { key: "tracking", label: "Tracking" },
  { key: "date", label: "Date" },
  { key: "salesOrder", label: "Sales order" },
  { key: "invoice", label: "Invoice", hideIfEmpty: true },
  { key: "mu", label: "M/U", hideIfEmpty: true },
  { key: "shipperRef", label: "Shipper ref", hideIfEmpty: true },
  { key: "note", label: "Notes", hideIfEmpty: true },
];

const COLUMN_KEYS = new Set(COLUMNS.map((column) => column.key));

function fail(lineNo, message) {
  throw new Error(`Line ${lineNo}: ${message}`);
}

function readIndexed(line, lineNo) {
  const pipe = line.indexOf("|");
  if (pipe <= 0) fail(lineNo, "expected index|value");
  const indexText = line.slice(0, pipe).trim();
  if (!/^\d+$/.test(indexText)) fail(lineNo, "expected index|value");
  return { index: Number(indexText), value: line.slice(pipe + 1) };
}

function requireDense(bucket, name) {
  for (let index = 0; index < bucket.length; index += 1) {
    if (bucket[index] === undefined) throw new Error(`Missing ${name} ${index}`);
  }
}

export function parseParts(text) {
  const lines = String(text).split(/\r?\n/);
  let section = null;
  const orders = [];
  const sources = [];
  const notes = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lineNo = i + 1;
    if (line.startsWith("@@")) {
      section = line.slice(2).trim();
      if (section !== "ORDERS" && section !== "SOURCES" && section !== "NOTES") {
        fail(lineNo, `unknown section @@${section}`);
      }
      continue;
    }
    if (!section || line === "" || line.startsWith("#")) continue;

    if (section === "ORDERS") {
      const fields = line.split("|");
      if (fields.length !== 12) fail(lineNo, `expected 12 fields, found ${fields.length}`);
      const [orderRef, part, qtyText, carrier, tracking, date, salesOrder, invoice, mu, shipperRef, sourceText, noteText] = fields;
      if (part === "") fail(lineNo, "part number is empty");
      if (!/^\d+$/.test(qtyText)) fail(lineNo, "qty must be a whole number");
      if (!/^\d+$/.test(sourceText)) fail(lineNo, "source_index must be a whole number");
      if (!/^\d+$/.test(noteText)) fail(lineNo, "note_index must be a whole number");
      orders.push({
        orderRef,
        part,
        qty: Number(qtyText),
        carrier,
        tracking,
        date,
        salesOrder,
        invoice,
        mu,
        shipperRef,
        sourceIndex: Number(sourceText),
        noteIndex: Number(noteText),
        raw: line,
        index: orders.length,
      });
      continue;
    }

    const entry = readIndexed(line, lineNo);
    const bucket = section === "SOURCES" ? sources : notes;
    if (bucket[entry.index] !== undefined) fail(lineNo, `duplicate index ${entry.index}`);
    bucket[entry.index] = entry.value;
  }

  requireDense(sources, "source");
  requireDense(notes, "note");

  for (const row of orders) {
    if (row.sourceIndex >= sources.length) {
      throw new Error(`Part ${row.part} points at missing source ${row.sourceIndex}`);
    }
    if (row.noteIndex >= notes.length) {
      throw new Error(`Part ${row.part} points at missing note ${row.noteIndex}`);
    }
    row.source = sources[row.sourceIndex];
    row.note = notes[row.noteIndex];
  }

  return { orders, sources, notes };
}

export function trackUrl(carrier, tracking) {
  if (typeof tracking !== "string" || !/^[A-Za-z0-9]+$/.test(tracking)) return null;
  const value = encodeURIComponent(tracking);
  if (carrier === "UPS") return `https://www.ups.com/track?tracknum=${value}`;
  if (carrier === "FedEx") return `https://www.fedex.com/fedextrack/?trknbr=${value}`;
  return null;
}

export function fieldText(row, key) {
  if (key === "orderRef") return row.orderRef || "none on email";
  if (key === "carrier") return row.carrier || "Not listed";
  if (key === "qty") return String(row.qty);
  const value = row[key];
  return value == null || value === "" ? "" : String(value);
}

export function isFilled(row, key) {
  if (key === "qty") return true;
  return row[key] != null && String(row[key]) !== "";
}

export function carrierFilters(rows) {
  const counts = new Map();
  for (const row of rows) counts.set(row.carrier, (counts.get(row.carrier) || 0) + 1);
  const options = [{ value: "all", label: "All carriers", count: rows.length }];
  for (const name of ["UPS", "FedEx", TAIL]) {
    if (!counts.has(name)) continue;
    options.push({
      value: name,
      label: name === TAIL ? "Tail load" : name,
      count: counts.get(name),
    });
  }
  if (counts.has("")) {
    options.push({ value: "none", label: "No carrier listed", count: counts.get("") });
  }
  for (const [name, count] of counts) {
    if (name !== "" && name !== "UPS" && name !== "FedEx" && name !== TAIL) {
      options.push({ value: name, label: name, count });
    }
  }
  return options;
}

export function matchesCarrier(row, carrier) {
  if (carrier == null || carrier === "all") return true;
  if (carrier === "none") return row.carrier === "";
  return row.carrier === carrier;
}

export function matchesQuery(row, query) {
  const needle = String(query ?? "").trim().toLowerCase();
  if (!needle) return true;
  return SEARCH_FIELDS.some((key) => String(row[key] ?? "").toLowerCase().includes(needle));
}

function dateValue(value) {
  const match = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(String(value));
  if (!match) return null;
  let year = match[3] ? Number(match[3]) : 0;
  if (match[3] && year < 100) year += 2000;
  return year * 10000 + Number(match[1]) * 100 + Number(match[2]);
}

export function sortRows(rows, key, direction) {
  const sortKey = COLUMN_KEYS.has(key) ? key : "date";
  const dir = direction === "asc" ? 1 : -1;
  return rows.slice().sort((a, b) => {
    const aEmpty = a[sortKey] == null || a[sortKey] === "";
    const bEmpty = b[sortKey] == null || b[sortKey] === "";
    if (aEmpty || bEmpty) {
      if (aEmpty && bEmpty) return a.index - b.index;
      return aEmpty ? 1 : -1;
    }
    let compared = 0;
    if (sortKey === "qty") compared = a.qty - b.qty;
    else if (sortKey === "date") {
      const aDate = dateValue(a.date);
      const bDate = dateValue(b.date);
      compared = aDate != null && bDate != null
        ? aDate - bDate
        : String(a.date).localeCompare(String(b.date), undefined, { numeric: true, sensitivity: "base" });
    } else {
      compared = String(a[sortKey]).localeCompare(String(b[sortKey]), undefined, { numeric: true, sensitivity: "base" });
    }
    if (compared === 0) return a.index - b.index;
    return compared * dir;
  });
}

export function selectRows(rows, options = {}) {
  const query = options.query ?? "";
  const carrier = options.carrier ?? "all";
  const sortKey = options.sortKey ?? "date";
  const sortDir = options.sortDir === "asc" ? "asc" : "desc";
  const filtered = rows.filter((row) => matchesCarrier(row, carrier) && matchesQuery(row, query));
  return sortRows(filtered, sortKey, sortDir);
}

// Unit separator, which cannot appear in a pipe-delimited source line.
export const LINE_ID_SEP = "\u001f";

export function lineContentKey(row) {
  return [row.orderRef, row.part, row.tracking, row.shipperRef].join(LINE_ID_SEP);
}

// First copy of a content key keeps that key. A later copy appends its file index,
// so appending a new line does not change ids already assigned.
export function withLineIds(orders) {
  const seen = new Map();
  return orders.map((row) => {
    const key = lineContentKey(row);
    const copies = seen.get(key) ?? 0;
    seen.set(key, copies + 1);
    const id = copies === 0 ? key : `${key}${LINE_ID_SEP}${row.index}`;
    return { ...row, id };
  });
}

export function rowsInView(rows, showArchived) {
  if (showArchived) return rows;
  return rows.filter((row) => !row.archivedAt);
}
