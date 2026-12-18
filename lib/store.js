// The log lives in localStorage (instant, offline) and syncs to the server through lib/sync.js.
// sanitize and merge are shared with the server route, so both sides agree on the rules.
export const KEY = "worklog:v1";
export const STATUSES = ["todo", "doing", "blocked", "done"];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const isTime = (t) => typeof t === "string" && !Number.isNaN(Date.parse(t));

export const localDay = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Trust boundary: storage, imports and the network are checked entry by entry; bad rows are dropped, never fatal.
export function sanitize(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((e) =>
    e && typeof e.id === "string" && e.id.length <= 64 && typeof e.text === "string" && e.text.trim() &&
    STATUSES.includes(e.status) && DAY_RE.test(e.day) && isTime(e.createdAt)
  ).map(({ id, text, status, day, createdAt, updatedAt, deleted, startedAt, doneAt }) => {
    const updated = isTime(updatedAt) ? updatedAt : createdAt; // entries saved before sync existed
    return {
      id, text: text.slice(0, 500), status, day, createdAt, updatedAt: updated, deleted: deleted === true,
      startedAt: isTime(startedAt) ? startedAt : status === "todo" ? null : createdAt,
      // Finished work is filed under the day it was finished; entries from before this field use their last edit.
      doneAt: status !== "done" ? null : isTime(doneAt) ? doneAt : updated,
    };
  });
}

// Per-entry last-write-wins: the copy edited most recently survives, on every device.
// Deletes are kept as tombstones (deleted: true) so they sync instead of coming back.
// shortcut: compares device clocks; a device whose clock is far off can lose a same-minute edit. Fine for one person.
export function merge(current, incoming) {
  const byId = new Map(current.map((e) => [e.id, e]));
  for (const e of sanitize(incoming)) {
    const had = byId.get(e.id);
    if (!had || e.updatedAt > had.updatedAt) byId.set(e.id, e);
  }
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export const DIRTY = `${KEY}:dirty`;
let cache = null;
const subs = new Set();
const notify = () => subs.forEach((f) => f());

export function read() {
  if (cache) return cache;
  const raw = localStorage.getItem(KEY);
  try {
    cache = raw ? sanitize(JSON.parse(raw).entries) : [];
  } catch {
    // Unreadable data is set aside under its own key instead of being overwritten.
    localStorage.setItem(`${KEY}:unreadable-${Date.now()}`, raw);
    cache = [];
  }
  return cache;
}

function write(next, { fromSync = false } = {}) {
  localStorage.setItem(KEY, JSON.stringify({ version: 1, entries: next })); // throws when storage is full or blocked
  cache = next;
  if (!fromSync) localStorage.setItem(DIRTY, crypto.randomUUID()); // a fresh mark per edit: sync clears it only if no edit landed mid-push
  notify();
}

export function subscribe(fn) {
  subs.add(fn);
  // Another tab changed the log: drop the cache and re-read.
  const onStorage = (e) => { if (e.key === KEY || e.key === null) { cache = null; fn(); } };
  window.addEventListener("storage", onStorage);
  return () => { subs.delete(fn); window.removeEventListener("storage", onStorage); };
}

const stamp = () => new Date().toISOString();
const edit = (id, patch) => write(read().map((e) => (e.id === id ? { ...e, ...patch, updatedAt: stamp() } : e)));

export function add(text, status = "doing") {
  const now = new Date();
  const t = now.toISOString();
  write([...read(), {
    id: crypto.randomUUID(), text: text.slice(0, 500), status, day: localDay(now), createdAt: t, updatedAt: t, deleted: false,
    startedAt: status === "todo" ? null : t, doneAt: status === "done" ? t : null,
  }]);
}
export const doneDay = (e) => (e.doneAt ? localDay(new Date(e.doneAt)) : null);
export function setStatus(id, status) {
  const t = stamp();
  const e = read().find((x) => x.id === id);
  if (!e || e.status === status) return;
  edit(id, {
    status,
    startedAt: status === "todo" ? null : status === "doing" ? t : e.startedAt ?? t, // restarting a task restarts its clock
    doneAt: status === "done" ? t : null,
  });
}
export const setText = (id, text) => edit(id, { text: text.slice(0, 500) });
export const remove = (id) => edit(id, { deleted: true });
export const restore = (id) => edit(id, { deleted: false });
export const importAll = (list) => write(merge(read(), list));
export function applyRemote(list) {
  const next = merge(read(), list);
  if (JSON.stringify(next) !== JSON.stringify(read())) write(next, { fromSync: true });
}
export const exportJson = () => JSON.stringify({ version: 1, exportedAt: stamp(), entries: read().filter((e) => !e.deleted) }, null, 2);
