import {
  COLUMNS,
  TAIL,
  carrierFilters,
  fieldText,
  isFilled,
  rowsInView,
  selectRows,
  trackUrl,
} from "./lib/parts.js";

const MONO = new Set(["part", "orderRef", "tracking", "salesOrder", "invoice", "mu", "shipperRef"]);

const searchInput = document.querySelector("#q");
const clearButton = document.querySelector("#clear");
const carrierSelect = document.querySelector("#carrier");
const sortSelect = document.querySelector("#sort");
const directionButton = document.querySelector("#dir");
const showArchived = document.querySelector("#show-archived");
const archiveAll = document.querySelector("#archive-all");
const notice = document.querySelector("#notice");
const count = document.querySelector("#count");
const empty = document.querySelector("#empty");
const tableScroll = document.querySelector(".table-scroll");
const head = document.querySelector("#head");
const body = document.querySelector("#rows");

let allRows = [];
let sortDir = "desc";
let saving = false;

function viewState() {
  return {
    query: searchInput.value,
    carrier: carrierSelect.value,
    sortKey: sortSelect.value,
    sortDir,
  };
}

function formatWhen(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function renderTracking(cell, row) {
  const url = trackUrl(row.carrier, row.tracking);
  if (url) {
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.className = "track";
    link.textContent = row.tracking;
    link.setAttribute("aria-label", `Track ${row.tracking} on ${row.carrier}`);
    cell.append(link);
    cell.classList.add("mono");
    return;
  }
  if (row.tracking) {
    cell.textContent = row.tracking;
    cell.classList.add("mono");
    return;
  }
  cell.textContent = "—";
  cell.classList.add("placeholder");
}

function renderField(row, column) {
  const cell = document.createElement("td");
  cell.dataset.label = column.short || column.label;
  cell.classList.add(column.key);
  if (column.numeric) cell.classList.add("num");
  if (column.prominent) cell.classList.add("part");
  if (column.key === "tracking") {
    renderTracking(cell, row);
  } else {
    const filled = isFilled(row, column.key);
    const text = fieldText(row, column.key);
    cell.textContent = text || "—";
    if (!filled) cell.classList.add("placeholder");
    else if (MONO.has(column.key)) cell.classList.add("mono");
    if (column.hideIfEmpty && !filled) cell.classList.add("optional");
  }
  return cell;
}

function renderStatus(row) {
  const cell = document.createElement("td");
  cell.className = "status";
  cell.dataset.label = "Status";
  const stack = document.createElement("div");
  stack.className = "stack";
  const label = document.createElement("label");
  label.className = "check";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = Boolean(row.receivedAt);
  input.addEventListener("change", () => {
    saveMark({ id: row.id, received: input.checked });
  });
  label.append(input, document.createTextNode("Received"));
  stack.append(label);
  if (row.receivedAt) {
    const when = document.createElement("p");
    when.className = "when";
    when.textContent = `Received ${formatWhen(row.receivedAt)}`;
    stack.append(when);
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = row.archivedAt ? "Unarchive" : "Archive";
    button.addEventListener("click", () => {
      saveMark({ id: row.id, archived: !row.archivedAt });
    });
    stack.append(button);
  }
  cell.append(stack);
  return cell;
}

function renderRow(row) {
  const tr = document.createElement("tr");
  tr.dataset.part = row.part;
  if (row.carrier === TAIL) tr.classList.add("tail");
  if (row.receivedAt) tr.classList.add("received");
  if (row.archivedAt) tr.classList.add("archived");
  for (const column of COLUMNS) {
    if (column.key === "note") tr.append(renderStatus(row));
    tr.append(renderField(row, column));
  }
  return tr;
}

function syncCarriers() {
  const current = carrierSelect.value || "all";
  const pool = rowsInView(allRows, showArchived.checked);
  carrierSelect.replaceChildren();
  for (const filter of carrierFilters(pool)) {
    const option = document.createElement("option");
    option.value = filter.value;
    option.textContent = `${filter.label} (${filter.count})`;
    carrierSelect.append(option);
  }
  if ([...carrierSelect.options].some((option) => option.value === current)) carrierSelect.value = current;
}

function render() {
  const pool = rowsInView(allRows, showArchived.checked);
  const shown = selectRows(pool, viewState());
  const archivedCount = allRows.filter((row) => row.archivedAt).length;
  count.textContent = !showArchived.checked && archivedCount
    ? `Showing ${shown.length} of ${pool.length} lines (${archivedCount} archived hidden)`
    : `Showing ${shown.length} of ${pool.length} lines`;
  directionButton.textContent = sortDir === "asc" ? "Ascending" : "Descending";
  clearButton.disabled = searchInput.value.length === 0;
  archiveAll.disabled = !allRows.some((row) => row.receivedAt && !row.archivedAt);
  for (const header of head.querySelectorAll("th")) {
    const caret = header.querySelector(".caret");
    if (!caret) continue;
    const active = header.dataset.key === sortSelect.value;
    header.setAttribute("aria-sort", active ? (sortDir === "asc" ? "ascending" : "descending") : "none");
    caret.textContent = active ? (sortDir === "asc" ? " ↑" : " ↓") : "";
  }
  const fragment = document.createDocumentFragment();
  for (const row of shown) fragment.append(renderRow(row));
  body.replaceChildren(fragment);
  const none = shown.length === 0;
  empty.hidden = !none;
  tableScroll.hidden = none;
}

function chooseSort(key) {
  if (sortSelect.value === key) sortDir = sortDir === "asc" ? "desc" : "asc";
  else {
    sortSelect.value = key;
    sortDir = "asc";
  }
  render();
}

function sortHeader(column) {
  const th = document.createElement("th");
  th.scope = "col";
  th.dataset.key = column.key;
  if (column.numeric) th.classList.add("num");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "sort";
  const label = document.createElement("span");
  label.textContent = column.label;
  const caret = document.createElement("span");
  caret.className = "caret";
  caret.setAttribute("aria-hidden", "true");
  button.append(label, caret);
  button.addEventListener("click", () => chooseSort(column.key));
  th.append(button);
  return th;
}

function buildHeader() {
  for (const column of COLUMNS) {
    if (column.key === "note") {
      const status = document.createElement("th");
      status.scope = "col";
      status.dataset.key = "status";
      status.textContent = "Status";
      head.append(status);
    }
    head.append(sortHeader(column));
  }
}

function fillControls() {
  for (const column of COLUMNS) {
    const option = document.createElement("option");
    option.value = column.key;
    option.textContent = column.label;
    sortSelect.append(option);
  }
  sortSelect.value = "date";
}

function showError(message) {
  notice.hidden = false;
  notice.textContent = message;
}

async function saveMark(body) {
  if (saving) return;
  saving = true;
  notice.hidden = true;
  try {
    const response = await fetch("/api/marks", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    if (response.status === 401) {
      window.location.assign("/login");
      return;
    }
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "Could not save.");
    allRows = payload.orders;
    syncCarriers();
    render();
  } catch (error) {
    showError(error instanceof Error ? error.message : "Could not save.");
    render();
  } finally {
    saving = false;
  }
}

function bind() {
  searchInput.addEventListener("input", render);
  searchInput.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && searchInput.value) {
      searchInput.value = "";
      render();
    }
  });
  clearButton.addEventListener("click", () => {
    searchInput.value = "";
    searchInput.focus();
    render();
  });
  carrierSelect.addEventListener("change", render);
  sortSelect.addEventListener("change", render);
  directionButton.addEventListener("click", () => {
    sortDir = sortDir === "asc" ? "desc" : "asc";
    render();
  });
  showArchived.addEventListener("change", () => {
    syncCarriers();
    render();
  });
  archiveAll.addEventListener("click", () => {
    const ready = allRows.filter((row) => row.receivedAt && !row.archivedAt).length;
    if (ready === 0) return;
    const noun = ready === 1 ? "line" : "lines";
    if (!window.confirm(`Archive ${ready} received ${noun}?`)) return;
    saveMark({ action: "archive-all-received" });
  });
}

async function main() {
  try {
    const response = await fetch("/api/parts", { cache: "no-store" });
    if (response.status === 401) {
      window.location.assign("/login");
      return;
    }
    if (!response.ok) throw new Error("Could not load the order list.");
    const payload = await response.json();
    allRows = payload.orders;
    if (!Array.isArray(allRows) || allRows.length === 0) throw new Error("The order list is empty.");
  } catch (error) {
    count.textContent = error instanceof Error ? error.message : "Could not load the order list.";
    return;
  }
  bind();
  fillControls();
  buildHeader();
  syncCarriers();
  render();
}

main();
