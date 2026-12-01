import { test } from "node:test";
import assert from "node:assert/strict";
import { encode, decode, serialize } from "./github.js";

test("base64 round-trips non-English text and large logs", () => {
  const s = "Fixed ₹ rounding — naïve café 日本語 ✓ #billing";
  assert.equal(decode(encode(s)), s);
  assert.equal(Buffer.from(encode(s), "base64").toString("utf8"), s); // matches what GitHub decodes
  const big = "x".repeat(300000);
  assert.equal(decode(encode(big)), big);
  assert.equal(decode(encode(big).replace(/(.{60})/g, "$1\n")), big); // GitHub wraps base64 at 60 columns
});

test("serialized log is valid JSON with one entry per line", () => {
  const entries = [{ id: "a", text: "one" }, { id: "b", text: "two" }];
  const out = serialize(entries);
  assert.deepEqual(JSON.parse(out).entries, entries);
  assert.equal(out.split("\n").filter((l) => l.startsWith('{"id"')).length, 2);
});
