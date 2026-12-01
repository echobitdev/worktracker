// Pure: builds the standup from already-loaded rows so it can be tested without a database.
export function standup({ today, prevDay, todays, prevs, open }) {
  const yesterday = prevs.filter((e) => e.status === "done");
  const doingIds = new Set();
  const now = [
    ...todays.filter((e) => e.status === "done"),
    ...open.filter((e) => e.status === "doing"),
  ].filter((e) => !doingIds.has(e.id) && doingIds.add(e.id));
  const blocked = open.filter((e) => e.status === "blocked");
  return { today, prevDay, yesterday, now, blocked };
}

const list = (items, empty) => (items.length ? items.map((e) => `- ${e.text}${e.status === "done" ? " (done)" : ""}`).join("\n") : `- ${empty}`);

export function standupText(s, labelDay) {
  return [
    `${s.prevDay ? `Last working day (${labelDay(s.prevDay)})` : "Last working day"}`,
    list(s.yesterday, "nothing logged"),
    "",
    "Today",
    list(s.now, "nothing yet"),
    "",
    "Blockers",
    list(s.blocked, "none"),
  ].join("\n");
}
