import {
  COLUMNS,
  TAIL,
  carrierFilters,
  fieldText,
  isFilled,
  parseParts,
  selectRows,
  trackUrl,
} from "./lib/parts.js";

const MONO = new Set(["part", "orderRef", "tracking", "salesOrder", "invoice", "mu", "shipperRef"]);

const searchInput = document.querySelector("#q");
const clearButton = document.querySelector("#clear");
const carrierSelect = document.querySelector("#carrier");
const sortSelect = document.querySelector("#sort");
const directionButton = document.querySelector("#dir");
const count = document.querySelector("#count");
const empty = document.querySelector("#empty");
const tableScroll = document.querySelector(".table-scroll");
const head = document.querySelector("#head");
const body = document.querySelector("#rows");

let allRows = [];
let sortDir = "desc";

function viewState() {
  return {
    query: searchInput.value,
    carrier: carrierSelect.value,
    sortKey: sortSelect.value,
    sortDir,
  };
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

function renderRow(row) {
  const tr = document.createElement("tr");
  tr.dataset.part = row.part;
  if (row.carrier === TAIL) tr.classList.add("tail");
  for (const column of COLUMNS) {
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
    tr.append(cell);
  }
  return tr;
}

function render() {
  const shown = selectRows(allRows, viewState());
  count.textContent = `Showing ${shown.length} of ${allRows.length} lines`;
  directionButton.textContent = sortDir === "asc" ? "Ascending" : "Descending";
  clearButton.disabled = searchInput.value.length === 0;
  for (const header of head.querySelectorAll("th")) {
    const active = header.dataset.key === sortSelect.value;
    header.setAttribute("aria-sort", active ? (sortDir === "asc" ? "ascending" : "descending") : "none");
    header.querySelector(".caret").textContent = active ? (sortDir === "asc" ? " ↑" : " ↓") : "";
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

function buildHeader() {
  for (const column of COLUMNS) {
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
    head.append(th);
  }
}

function fillControls() {
  for (const filter of carrierFilters(allRows)) {
    const option = document.createElement("option");
    option.value = filter.value;
    option.textContent = `${filter.label} (${filter.count})`;
    carrierSelect.append(option);
  }
  for (const column of COLUMNS) {
    const option = document.createElement("option");
    option.value = column.key;
    option.textContent = column.label;
    sortSelect.append(option);
  }
  sortSelect.value = "date";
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
}

async function main() {
  try {
    const dataUrl = new URL("data/parts.txt", import.meta.url);
    const response = await fetch(dataUrl, { cache: "no-store" });
    if (!response.ok) throw new Error("Could not load the order list.");
    allRows = parseParts(await response.text()).orders;
    if (allRows.length === 0) throw new Error("The order list is empty.");
  } catch (error) {
    count.textContent = error instanceof Error ? error.message : "Could not load the order list.";
    return;
  }
  bind();
  fillControls();
  buildHeader();
  render();
}

main();
