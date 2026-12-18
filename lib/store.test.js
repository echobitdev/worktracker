import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, merge } from "./store.js";

const e = (id, updatedAt, extra = {}) => ({ id, text: `task ${id}`, status: "doing", day: "2026-12-01", createdAt: "2026-12-01T08:00:00Z", updatedAt, ...extra });

test("sanitize drops malformed rows, strips unknown fields, upgrades pre-sync entries", () => {
  const old = { id: "a", text: "t", status: "done", day: "2026-12-01", createdAt: "2026-12-01T08:00:00Z", junk: 1 };
  const out = sanitize([old, { ...old, id: "b", createdAt: "nope" }, { id: "c" }, null, { ...old, id: "d", status: "maybe" }]);
  assert.deepEqual(out, [{ id: "a", text: "t", status: "done", day: "2026-12-01", createdAt: "2026-12-01T08:00:00Z", updatedAt: "2026-12-01T08:00:00Z", deleted: false, startedAt: "2026-12-01T08:00:00Z", doneAt: "2026-12-01T08:00:00Z" }]);
  assert.deepEqual(sanitize("not a list"), []);
});

test("merge keeps the most recently edited copy of each entry", () => {
  const laptop = [e("a", "2026-12-01T09:00:00Z", { status: "done" }), e("b", "2026-12-01T09:00:00Z")];
  const phone = [e("a", "2026-12-01T08:30:00Z"), e("b", "2026-12-01T09:05:00Z", { status: "blocked" }), e("c", "2026-12-01T09:10:00Z")];
  const out = merge(laptop, phone);
  assert.deepEqual(out.map((x) => [x.id, x.status]), [["a", "done"], ["b", "blocked"], ["c", "doing"]]);
  assert.deepEqual(merge(phone, laptop).map((x) => [x.id, x.status]), [["a", "done"], ["b", "blocked"], ["c", "doing"]]); // same result either way round
});

test("a delete syncs as a tombstone and is not undone by an older copy", () => {
  const out = merge([e("a", "2026-12-01T10:00:00Z", { deleted: true })], [e("a", "2026-12-01T09:00:00Z")]);
  assert.equal(out[0].deleted, true);
  assert.equal(merge([e("a", "2026-12-01T09:00:00Z")], [e("a", "2026-12-01T10:00:00Z", { deleted: true })])[0].deleted, true);
});

test("only finished entries carry a finish time, and a to-do has no start time", () => {
  const base = { id: "a", text: "t", day: "2026-12-01", createdAt: "2026-12-01T08:00:00Z", updatedAt: "2026-12-03T09:00:00Z" };
  const [todo] = sanitize([{ ...base, status: "todo", doneAt: "2026-12-02T08:00:00Z", startedAt: "junk" }]);
  assert.deepEqual([todo.startedAt, todo.doneAt], [null, null]);
  const [done] = sanitize([{ ...base, status: "done", doneAt: "2026-12-02T10:00:00Z" }]);
  assert.equal(done.doneAt, "2026-12-02T10:00:00Z");
  assert.equal(sanitize([{ ...base, status: "done" }])[0].doneAt, "2026-12-03T09:00:00Z"); // pre-existing entry: last edit
});
