function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function markFor(marks, id) {
  const entry = marks?.[id];
  const receivedAt = entry && typeof entry.receivedAt === "string" ? entry.receivedAt : "";
  const archivedAt = receivedAt && entry && typeof entry.archivedAt === "string" ? entry.archivedAt : "";
  return { receivedAt, archivedAt };
}

export function setReceived(marks, id, received, now) {
  const next = clone(marks);
  const current = next[id] && typeof next[id] === "object" ? next[id] : null;
  if (!received) {
    delete next[id];
    return next;
  }
  const receivedAt = current && typeof current.receivedAt === "string" && current.receivedAt ? current.receivedAt : now;
  const entry = { receivedAt };
  if (current && typeof current.archivedAt === "string" && current.archivedAt) entry.archivedAt = current.archivedAt;
  next[id] = entry;
  return next;
}

export function setArchived(marks, id, archived, now) {
  const next = clone(marks);
  const current = next[id] && typeof next[id] === "object" ? next[id] : null;
  if (!current || typeof current.receivedAt !== "string" || !current.receivedAt) {
    const error = new Error("Mark the line received before archiving it.");
    error.code = "NOT_RECEIVED";
    throw error;
  }
  if (!archived) {
    next[id] = { receivedAt: current.receivedAt };
    return next;
  }
  next[id] = {
    receivedAt: current.receivedAt,
    archivedAt: typeof current.archivedAt === "string" && current.archivedAt ? current.archivedAt : now,
  };
  return next;
}

export function archiveAllReceived(marks, ids, now) {
  const next = clone(marks);
  for (const id of ids) {
    const current = next[id];
    if (!current || typeof current.receivedAt !== "string" || !current.receivedAt || current.archivedAt) continue;
    next[id] = { receivedAt: current.receivedAt, archivedAt: now };
  }
  return next;
}

// Re-read immediately before write and retry if another save landed in between.
export async function updateMarks(store, apply) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const current = clone(await store.read());
    const next = apply(current);
    const again = await store.read();
    if (JSON.stringify(again) !== JSON.stringify(current)) continue;
    await store.write(next);
    return next;
  }
  throw new Error("Could not save marks");
}
