import { test } from "node:test";
import assert from "node:assert/strict";
import { encode, decode, serialize, parse } from "./github.js";

test("base64 round-trips non-English text and large logs", () => {
  const s = "Fixed ₹ rounding — naïve café 日本語 ✓ #billing";
  assert.equal(decode(encode(s)), s);
  assert.equal(Buffer.from(encode(s), "base64").toString("utf8"), s); // matches what GitHub decodes
  const big = "x".repeat(300000);
  assert.equal(decode(encode(big)), big);
  assert.equal(decode(encode(big).replace(/(.{60})/g, "$1\n")), big); // GitHub wraps base64 at 60 columns
});

test("log is stored grouped by day, one entry per line, and reads back unchanged", () => {
  const entries = [
    { id: "a", text: "one", day: "2026-11-28" },
    { id: "b", text: "two", day: "2026-12-01" },
    { id: "c", text: "three", day: "2026-12-01" },
  ];
  const out = serialize(entries);
  const data = JSON.parse(out);
  assert.deepEqual(data.days["2026-12-01"], [{ id: "b", text: "two" }, { id: "c", text: "three" }]);
  assert.equal(out.split("\n").filter((l) => l.startsWith('{"id"')).length, 3);
  assert.deepEqual(parse(data), entries);
  assert.deepEqual(parse(JSON.parse(serialize([]))), []);
});

test("older flat files still load", () => {
  const v1 = { version: 1, entries: [{ id: "a", text: "one", day: "2026-12-01" }] };
  assert.deepEqual(parse(v1), v1.entries);
  assert.deepEqual(parse({ days: { "2026-12-01": "junk" } }), []);
});
