import { test } from "node:test";
import assert from "node:assert/strict";
import { standup, standupText } from "./standup.js";

test("standup groups yesterday, today and blockers without duplicates", () => {
  const e = (id, text, status, day) => ({ id, text, status, day });
  const todays = [e(3, "ship login", "done", "2026-12-01"), e(4, "review PR", "doing", "2026-12-01")];
  const open = [e(2, "migrate db", "doing", "2026-11-28"), e(4, "review PR", "doing", "2026-12-01"), e(5, "waiting on API keys", "blocked", "2026-12-01")];
  const prevs = [e(1, "fix bug", "done", "2026-11-28"), e(2, "migrate db", "doing", "2026-11-28")];
  const s = standup({ today: "2026-12-01", prevDay: "2026-11-28", todays, prevs, open });

  assert.deepEqual(s.yesterday.map((x) => x.id), [1]);
  assert.deepEqual(s.now.map((x) => x.id), [3, 2, 4]);
  assert.deepEqual(s.blocked.map((x) => x.id), [5]);

  const text = standupText(s, (d) => d);
  assert.match(text, /Last working day \(2026-11-28\)\n- fix bug \(done\)/);
  assert.match(text, /Blockers\n- waiting on API keys/);
});

test("standup with nothing logged says so", () => {
  const s = standup({ today: "2026-12-01", prevDay: null, todays: [], prevs: [], open: [] });
  assert.equal(standupText(s, (d) => d), "Last working day\n- nothing logged\n\nToday\n- nothing yet\n\nBlockers\n- none");
});
