// Pure: builds the standup from the live entries. doneDay(e) gives the local day an entry was finished, or null.
export function standup(entries, today, doneDay) {
  const done = entries.filter((e) => e.status === "done");
  // Last working day: the most recent day before today on which something was finished.
  const prevDay = done.reduce((m, e) => { const d = doneDay(e); return d < today && (!m || d > m) ? d : m; }, null);
  return {
    today, prevDay,
    yesterday: done.filter((e) => doneDay(e) === prevDay),
    now: [...done.filter((e) => doneDay(e) === today), ...entries.filter((e) => e.status === "doing")],
    next: entries.filter((e) => e.status === "todo"),
    blocked: entries.filter((e) => e.status === "blocked"),
  };
}

const list = (items, empty) => (items.length ? items.map((e) => `- ${e.text}${e.status === "done" ? " (done)" : ""}`).join("\n") : `- ${empty}`);

export function standupText(s, labelDay) {
  return [
    s.prevDay ? `Last working day (${labelDay(s.prevDay)})` : "Last working day",
    list(s.yesterday, "nothing finished"),
    "",
    "Today",
    list(s.now, "nothing yet"),
    ...(s.next.length ? ["", "Up next", list(s.next)] : []),
    "",
    "Blockers",
    list(s.blocked, "none"),
  ].join("\n");
}
