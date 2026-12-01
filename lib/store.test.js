import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, merge } from "./store.js";

const e = (id, updatedAt, extra = {}) => ({ id, text: `task ${id}`, status: "doing", day: "2026-12-01", createdAt: "2026-12-01T08:00:00Z", updatedAt, ...extra });

test("sanitize drops malformed rows, strips unknown fields, upgrades pre-sync entries", () => {
  const old = { id: "a", text: "t", status: "done", day: "2026-12-01", createdAt: "2026-12-01T08:00:00Z", junk: 1 };
  const out = sanitize([old, { ...old, id: "b", createdAt: "nope" }, { id: "c" }, null, { ...old, id: "d", status: "maybe" }]);
  assert.deepEqual(out, [{ id: "a", text: "t", status: "done", day: "2026-12-01", createdAt: "2026-12-01T08:00:00Z", updatedAt: "2026-12-01T08:00:00Z", deleted: false }]);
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
