"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as store from "@/lib/store";
import { standup, standupText } from "@/lib/standup";
import { CopyButton, Shortcuts } from "./client";
import { useSync, disconnect } from "@/lib/sync";
import { ConnectSync } from "./connect";

const { localDay, doneDay } = store;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const toDate = (day) => { const [y, m, d] = day.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (day, n) => { const d = toDate(day); d.setDate(d.getDate() + n); return localDay(d); };
const fmt = (day, opts) => toDate(day).toLocaleDateString("en-GB", opts);
const short = (day) => fmt(day, { weekday: "short", day: "numeric", month: "short" });
const long = (day) => fmt(day, { weekday: "long", day: "numeric", month: "long" });
const time = (iso) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
// A moment as the owner would say it: the time if it was today, otherwise the day.
const when = (iso, today) => { const d = localDay(new Date(iso)); return d === today ? time(iso) : short(d); };
const LABEL = { todo: "To do", doing: "Doing", blocked: "Blocked", done: "Done" };

function elapsed(iso, now) {
  const min = Math.max(0, Math.floor((now - new Date(iso)) / 60000));
  if (min < 60) return `${min} min`;
  if (min < 1440) return `${Math.floor(min / 60)} h ${min % 60} min`;
  return `${Math.floor(min / 1440)} d ${Math.floor((min % 1440) / 60)} h`;
}

const href = (p) => {
  const s = new URLSearchParams(Object.entries(p).filter(([, v]) => v));
  return s.size ? `/?${s}` : "/";
};

function Text({ text }) {
  return text.split(/(#[\w-]+)/g).map((part, i) =>
    part.startsWith("#") ? <Link key={i} className="tag" href={href({ q: part })}>{part}</Link> : part
  );
}

// Task text that turns into a field when you press Edit; Enter saves, Escape cancels.
function Editable({ e, onText, className }) {
  const [editing, setEditing] = useState(false);
  const cancelled = useRef(false);
  if (!editing) {
    return (
      <p className={className}>
        <Text text={e.text} />{" "}
        <button type="button" className="edit" onClick={() => { cancelled.current = false; setEditing(true); }} aria-label={`Edit “${e.text}”`}>Edit</button>
      </p>
    );
  }
  const save = (v) => { const t = v.trim(); if (!cancelled.current && t && t !== e.text) onText(e.id, t); setEditing(false); };
  return (
    <input className={`input input--inline ${className}`} defaultValue={e.text} maxLength={500} autoFocus aria-label="Task text"
      onBlur={(ev) => save(ev.target.value)}
      onKeyDown={(ev) => {
        if (ev.key === "Enter") ev.currentTarget.blur();
        if (ev.key === "Escape") { cancelled.current = true; ev.stopPropagation(); ev.currentTarget.blur(); }
      }} />
  );
}

const Check = () => <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const Cross = () => <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>;
const Chevron = ({ d }) => <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;

// One task row. The tick finishes (or reopens) it; the keys on the right are the other moves that make sense from its status.
function Row({ e, today, mixed, act }) {
  const done = e.status === "done";
  const meta = done ? `done ${when(e.doneAt, today)}`
    : e.status === "doing" ? `since ${when(e.startedAt, today)}`
    : e.day === today ? `added ${time(e.createdAt)}` : `from ${short(e.day)}`;
  return (
    <li className="row" data-status={e.status}>
      <button type="button" className="tick" aria-pressed={done} aria-label={done ? `Reopen “${e.text}”` : `Mark “${e.text}” done`}
        onClick={() => act.status(e.id, done ? "doing" : "done")}><Check /></button>
      <div className="row-main">
        <Editable e={e} onText={act.text} className="row-text" />
        <p className="row-meta">{mixed && <span className="chip" data-s={e.status}>{LABEL[e.status]}</span>}<span className="num">{meta}</span></p>
      </div>
      <div className="row-keys">
        {e.status === "todo" && <button type="button" className="key" onClick={() => act.status(e.id, "doing")}>Start</button>}
        {e.status === "doing" && <button type="button" className="key" onClick={() => act.status(e.id, "todo")}>Later</button>}
        {(e.status === "doing" || e.status === "todo") && <button type="button" className="key" onClick={() => act.status(e.id, "blocked")}>Blocked</button>}
        {e.status === "blocked" && <button type="button" className="key" onClick={() => act.status(e.id, "doing")}>Unblock</button>}
        <button type="button" className="icon-btn" aria-label={`Delete “${e.text}”`} onClick={() => act.remove(e)}><Cross /></button>
      </div>
    </li>
  );
}

function List({ id, title, items, today, act, mixed, note }) {
  if (!items.length) return null;
  return (
    <section className="list" aria-labelledby={id}>
      <h2 id={id}>{title} <span className="count num">{items.length}</span></h2>
      {note && <p className="list-note">{note}</p>}
      <ol className="rows">{items.map((e) => <Row key={e.id} e={e} today={today} mixed={mixed} act={act} />)}</ol>
    </section>
  );
}

function Empty({ title, children }) {
  return <div className="empty"><p className="empty-title">{title}</p><p>{children}</p></div>;
}

// The notebook card: the one task in progress, how long it has run, and the keys that move it on.
function NowCard({ e, next, today, act }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  return (
    <section className="now" aria-labelledby="now-h">
      <header className="now-head">
        <h2 id="now-h">Now</h2>
        {e && <p className="num">since {when(e.startedAt, today)}</p>}
      </header>
      {e ? (
        <>
          <div className="now-body">
            <Editable e={e} onText={act.text} className="now-text" />
            <p className="now-clock"><span className="now-figure">{elapsed(e.startedAt, now)}</span> on this task</p>
          </div>
          <div className="now-keys">
            <button type="button" className="step step--primary" data-key="d" onClick={() => act.status(e.id, "done")}><Check /> Done</button>
            <button type="button" className="step" onClick={() => act.status(e.id, "blocked")}>Blocked</button>
            <button type="button" className="step" onClick={() => act.status(e.id, "todo")}>Later</button>
          </div>
        </>
      ) : (
        <>
          <div className="now-body">
            <p className="now-text now-text--idle">Nothing in progress.</p>
            <p className="now-clock">{next ? "Your next task is ready to start." : "Add a task below and press Start now."}</p>
          </div>
          {next && (
            <div className="now-keys">
              <button type="button" className="step step--primary step--wide" data-key="d" onClick={() => act.status(next.id, "doing")}>Start: {next.text}</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export function Skeleton() {
  return (
    <main className="container layout" aria-busy="true" aria-label="Loading the work log">
      <div className="main-col">
        <div className="skeleton skeleton--now" />
        <div className="skeleton skeleton--input" />
        {[0, 1, 2].map((i) => <div key={i} className="skeleton skeleton--row" />)}
      </div>
      <div className="skeleton skeleton--side" />
    </main>
  );
}

export default function App() {
  const all = useSyncExternalStore(store.subscribe, store.read, () => null);
  const sync = useSync();
  const [connectOpen, setConnectOpen] = useState(false);
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => { try { setDismissed(localStorage.getItem("worklog:sync-dismissed") === "1"); } catch {} }, []);
  const sp = useSearchParams();
  const router = useRouter();
  const [error, setError] = useState("");
  const [deleted, setDeleted] = useState(null);
  const undoTimer = useRef();
  const startRef = useRef();

  useEffect(() => { navigator.storage?.persist?.(); }, []); // ask the browser not to evict the log under storage pressure

  // Every write goes through here so a full or blocked storage shows a message instead of silently losing the entry.
  const run = (fn) => {
    try { fn(); setError(""); return true; }
    catch { setError("Could not save: browser storage is full or blocked. Export a backup, then free some space."); return false; }
  };

  if (!all) return <Skeleton />;
  const entries = all.filter((e) => !e.deleted);

  const today = localDay();
  const day = DAY_RE.test(sp.get("day") ?? "") ? sp.get("day") : today;
  const view = ["day", "week"].includes(sp.get("view")) ? sp.get("view") : "board";
  const q = (sp.get("q") ?? "").trim().slice(0, 100);
  const dayParam = day === today ? "" : day;

  const by = (st) => entries.filter((e) => e.status === st);
  const doing = by("doing").sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const todo = by("todo");
  const blocked = by("blocked");
  const finished = by("done").sort((a, b) => a.doneAt.localeCompare(b.doneAt));
  const doneOn = (d) => finished.filter((e) => doneDay(e) === d);
  const s = standup(entries, today, doneDay);

  const step = view === "week" ? 7 : 1;
  const monday = addDays(day, -((toDate(day).getDay() + 6) % 7));
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const needle = q.toLowerCase();
  const found = q ? entries.filter((e) => e.text.toLowerCase().includes(needle)).reverse() : [];

  const act = {
    status: (id, st) => run(() => store.setStatus(id, st)),
    text: (id, t) => run(() => store.setText(id, t)),
    remove: (e) => {
      if (!run(() => store.remove(e.id))) return;
      setDeleted(e);
      clearTimeout(undoTimer.current);
      undoTimer.current = setTimeout(() => setDeleted(null), 8000);
    },
  };

  function onAdd(ev) {
    ev.preventDefault();
    const form = ev.currentTarget;
    const text = String(new FormData(form).get("text")).trim();
    const status = ev.nativeEvent.submitter?.value === "doing" ? "doing" : "todo";
    if (text && run(() => store.add(text, status))) form.reset();
  }

  function onExport() {
    const url = URL.createObjectURL(new Blob([store.exportJson()], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `worklog-${today}.json` });
    a.click();
    URL.revokeObjectURL(url);
  }

  async function onImport(ev) {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const live = () => store.read().filter((e) => !e.deleted).length;
      const before = live();
      if (run(() => store.importAll(data.entries ?? data))) setError(`Imported ${live() - before} new entries.`);
    } catch {
      setError("That file is not a Worklog backup. Choose a .json file made by Export.");
    }
  }

  const dismiss = () => { setDismissed(true); try { localStorage.setItem("worklog:sync-dismissed", "1"); } catch {} };
  const boardEmpty = !entries.length;
  const carried = todo.filter((e) => e.day < today).length;

  return (
    <>
      <header className="bar">
        <div className="container bar-inner">
          <Link href="/" className="wordmark" aria-label="Worklog, back to the board">Worklog</Link>
          <nav className="views" aria-label="View">
            <Link href="/" aria-current={view === "board" && !q ? "page" : undefined} data-key={view !== "board" || q ? "h" : undefined}>Board</Link>
            <Link href={href({ view: "day" })} aria-current={view !== "board" && !q ? "page" : undefined} data-key={view === "board" && !q ? "h" : undefined}>History</Link>
          </nav>
          <form className="search" role="search" onSubmit={(ev) => { ev.preventDefault(); router.push(href({ q: new FormData(ev.currentTarget).get("q").trim() })); }}>
            <label className="visually-hidden" htmlFor="q">Search tasks</label>
            <input id="q" key={q} data-key="/" className="input" type="search" name="q" defaultValue={q} placeholder="Search, or #tag" autoComplete="off" />
          </form>
        </div>
      </header>

      <main className="container layout">
        <div className="main-col">
          {error && <p className="notice" role="alert">{error}</p>}
          {connectOpen && <ConnectSync onClose={() => { setConnectOpen(false); dismiss(); }} />}
          {sync.status === "off" && !dismissed && !connectOpen && (
            <div className="notice notice--row">
              <p>Saved on this device only. Set up sync to see the same board on your phone.</p>
              <div className="notice-keys">
                <button type="button" className="btn" onClick={() => setConnectOpen(true)}>Set up sync</button>
                <button type="button" className="btn btn--quiet" onClick={dismiss}>Not now</button>
              </div>
            </div>
          )}
          {sync.status === "error" && !connectOpen && (
            <div className="notice notice--row" role="alert">
              <p>Sync paused: {sync.message}</p>
              <button type="button" className="btn" onClick={() => setConnectOpen(true)}>Reconnect</button>
            </div>
          )}
          {deleted && (
            <div className="undo" role="status">
              <p>Deleted “{deleted.text}”.</p>
              <button type="button" className="btn" onClick={() => { run(() => store.restore(deleted.id)); setDeleted(null); }}>Undo</button>
            </div>
          )}

          {q ? (
            <section className="list" aria-labelledby="found-h">
              <h2 id="found-h">{found.length} {found.length === 1 ? "task" : "tasks"} matching “{q}”</h2>
              {found.length ? <ol className="rows">{found.map((e) => <Row key={e.id} e={e} today={today} mixed act={act} />)}</ol>
                : <Empty title="No tasks match.">Try a shorter word, or a #tag you use.</Empty>}
            </section>
          ) : view === "board" ? (
            <>
              <NowCard e={doing[0]} next={todo[0]} today={today} act={act} />

              <form onSubmit={onAdd} className="composer">
                <div className="field field--in">
                  <label htmlFor="composer">Add a task</label>
                  <input id="composer" data-key="n" className="input" name="text" required maxLength={500} autoComplete="off"
                    placeholder="Fix the payment retry bug #billing"
                    onKeyDown={(ev) => { if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); ev.currentTarget.form.requestSubmit(startRef.current); } }} />
                </div>
                <button type="submit" name="as" value="todo" className="btn">Add to up next</button>
                <button ref={startRef} type="submit" name="as" value="doing" className="btn">Start now</button>
              </form>

              {boardEmpty && <Empty title="Your board is empty.">Add what you need to do. Enter queues it under Up next; Start now puts it on the card above and starts its clock.</Empty>}
              <List id="doing-h" title="Also in progress" items={doing.slice(1)} today={today} act={act} />
              <List id="todo-h" title="Up next" items={todo} today={today} act={act}
                note={carried ? `${carried} carried over from earlier days. Open tasks stay here until you finish them.` : null} />
              <List id="blocked-h" title="Blocked" items={blocked} today={today} act={act} />
              <List id="done-h" title="Done today" items={doneOn(today)} today={today} act={act} />
            </>
          ) : (
            <section className="history" aria-labelledby="hist-h">
              <div className="history-bar">
                <nav className="daynav" aria-label={view === "week" ? "Week" : "Day"}>
                  <Link className="icon-btn" data-key="[" href={href({ view, day: addDays(day, -step) })} aria-label={view === "week" ? "Previous week" : "Previous day"}><Chevron d="M10 3L5 8l5 5" /></Link>
                  <h2 id="hist-h" className="daynav-label">{view === "week" ? `Week of ${fmt(monday, { day: "numeric", month: "long" })}` : day === today ? `Today, ${long(day)}` : long(day)}</h2>
                  <Link className="icon-btn" data-key="]" href={href({ view, day: addDays(day, step) })} aria-label={view === "week" ? "Next week" : "Next day"}><Chevron d="M6 3l5 5-5 5" /></Link>
                  {day !== today && <Link className="key" data-key="t" href={href({ view })}>Today</Link>}
                </nav>
                <nav className="views views--small" aria-label="Range">
                  <Link href={href({ view: "day", day: dayParam })} aria-current={view === "day" ? "page" : undefined} data-key={view === "week" ? "w" : undefined}>Day</Link>
                  <Link href={href({ view: "week", day: dayParam })} aria-current={view === "week" ? "page" : undefined} data-key={view === "day" ? "w" : undefined}>Week</Link>
                </nav>
              </div>

              {view === "day" ? (
                <>
                  <List id="hd-h" title="Finished" items={doneOn(day)} today={today} act={act} />
                  <List id="ho-h" title="Added this day, still open" items={entries.filter((e) => e.day === day && e.status !== "done")} today={today} mixed act={act} />
                  {!doneOn(day).length && !entries.some((e) => e.day === day && e.status !== "done") && (
                    <Empty title={`Nothing finished or added on ${short(day)}.`}>Tasks show up here on the day you finish them.</Empty>
                  )}
                </>
              ) : (
                <ol className="week">
                  {weekDays.map((d) => {
                    const items = doneOn(d);
                    return (
                      <li key={d} className="week-day" data-today={d === today || undefined}>
                        <div className="week-head">
                          <Link href={href({ view: "day", day: d === today ? "" : d })}>{short(d)}</Link>
                          <span className="num">{items.length ? `${items.length} finished` : "nothing finished"}</span>
                        </div>
                        {items.length > 0 && <ul className="week-items">{items.map((e) => <li key={e.id}><Text text={e.text} /></li>)}</ul>}
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          )}
        </div>

        <aside className="standup" aria-labelledby="standup-h">
          <div className="standup-head">
            <h2 id="standup-h">Standup</h2>
            <CopyButton text={standupText(s, short)} />
          </div>
          {[
            [s.prevDay ? `Last working day, ${short(s.prevDay)}` : "Last working day", s.yesterday, "Nothing finished."],
            ["Today", s.now, "Nothing yet."],
            ...(s.next.length ? [["Up next", s.next, ""]] : []),
            ["Blockers", s.blocked, "None."],
          ].map(([title, items, none]) => (
            <div className="standup-group" key={title}>
              <h3>{title}</h3>
              {items.length ? <ul>{items.map((e) => <li key={e.id} data-status={e.status}><Text text={e.text} /></li>)}</ul> : <p className="muted">{none}</p>}
            </div>
          ))}
        </aside>
      </main>

      <footer className="container foot">
        <dl className="keys" aria-label="Keyboard shortcuts">
          {[["n", "add a task"], ["Ctrl Enter", "start it now"], ["d", "finish the current task"], ["h", "board or history"], ["/", "search"], ["s", "copy standup"]].map(([k, v]) => (
            <div key={k}><dt><kbd>{k}</kbd></dt><dd>{v}</dd></div>
          ))}
        </dl>
        <div className="backup">
          <p className="sync" data-status={sync.status} role="status">{{
            syncing: "Syncing",
            synced: `Synced${sync.at ? ` at ${sync.at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : ""}`,
            offline: "Offline: saved on this device, will sync when back",
            error: "Sync paused",
            off: "Saved on this device only",
          }[sync.status]}</p>
          {sync.status === "off"
            ? <button type="button" className="btn" onClick={() => setConnectOpen(true)}>Set up sync</button>
            : <button type="button" className="btn btn--quiet" onClick={() => { if (confirm("Stop syncing this device? Your entries stay here and on GitHub.")) disconnect(); }}>Disconnect</button>}
          <button type="button" className="btn" onClick={onExport}>Export backup</button>
          <label className="btn">
            Import
            <input type="file" accept="application/json,.json" className="visually-hidden" onChange={onImport} />
          </label>
        </div>
      </footer>
      <Shortcuts />
    </>
  );
}
