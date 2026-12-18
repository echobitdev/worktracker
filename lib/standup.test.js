import { test } from "node:test";
import assert from "node:assert/strict";
import { standup, standupText } from "./standup.js";

const doneDay = (e) => e.doneOn ?? null;
const e = (id, text, status, doneOn) => ({ id, text, status, doneOn });

test("standup files finished work under the day it was finished, not the day it was added", () => {
  const entries = [
    e(1, "fix bug", "done", "2026-11-27"),
    e(2, "old report", "done", "2026-11-20"),
    e(3, "migrate db", "done", "2026-12-01"), // added last week, finished today
    e(4, "review PR", "doing"),
    e(5, "waiting on API keys", "blocked"),
    e(6, "write docs", "todo"),
  ];
  const s = standup(entries, "2026-12-01", doneDay);
  assert.equal(s.prevDay, "2026-11-27");
  assert.deepEqual(s.yesterday.map((x) => x.id), [1]);
  assert.deepEqual(s.now.map((x) => x.id), [3, 4]);
  assert.deepEqual(s.next.map((x) => x.id), [6]);
  assert.deepEqual(s.blocked.map((x) => x.id), [5]);

  const text = standupText(s, (d) => d);
  assert.match(text, /Last working day \(2026-11-27\)\n- fix bug \(done\)/);
  assert.match(text, /Today\n- migrate db \(done\)\n- review PR\n\nUp next\n- write docs\n\nBlockers\n- waiting on API keys/);
});

test("standup with nothing logged says so and leaves out the empty Up next", () => {
  const s = standup([], "2026-12-01", doneDay);
  assert.equal(standupText(s, (d) => d), "Last working day\n- nothing finished\n\nToday\n- nothing yet\n\nBlockers\n- none");
});
