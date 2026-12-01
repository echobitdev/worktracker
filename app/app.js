"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as store from "@/lib/store";
import { standup, standupText } from "@/lib/standup";
import { CopyButton, Shortcuts } from "./client";
import { useSync, disconnect } from "@/lib/sync";
import { ConnectSync } from "./connect";

const { localDay, STATUSES } = store;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const toDate = (day) => { const [y, m, d] = day.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (day, n) => { const d = toDate(day); d.setDate(d.getDate() + n); return localDay(d); };
const fmt = (day, opts) => toDate(day).toLocaleDateString("en-GB", opts);
const short = (day) => fmt(day, { weekday: "short", day: "numeric", month: "short" });
const long = (day) => fmt(day, { weekday: "long", day: "numeric", month: "long" });
const time = (iso) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const LABEL = { doing: "Doing", done: "Done", blocked: "Blocked" };

const href = (p) => {
  const s = new URLSearchParams(Object.entries(p).filter(([, v]) => v));
  return s.size ? `/?${s}` : "/";
};

// Seeded torn edge for the Now sheet: the same shape on every render.
const torn = (() => {
  let s = 7; const pts = [];
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let x = 0; x <= 100; x += 2.5) pts.push(`${x}% calc(100% - ${(rnd() * 7).toFixed(1)}px)`);
  return `polygon(0 0, 100% 0, ${pts.reverse().join(", ")})`;
})();

function Text({ text }) {
  return text.split(/(#[\w-]+)/g).map((part, i) =>
    part.startsWith("#") ? <Link key={i} className="tag" href={href({ q: part })}>{part}</Link> : part
  );
}

function Empty({ title, children }) {
  return <div className="empty"><p className="empty-title">{title}</p><p>{children}</p></div>;
}

function Entry({ e, showDay, onStatus, onDelete }) {
  return (
    <li className="entry" data-status={e.status}>
      <time className="num" dateTime={e.createdAt}>{showDay ? `${short(e.day)}, ` : ""}{time(e.createdAt)}</time>
      <p className="entry-text"><Text text={e.text} /></p>
      <div className="entry-actions">
        <div className="seg" role="group" aria-label="Status">
          {STATUSES.map((st) => (
            <button key={st} type="button" data-s={st} aria-pressed={e.status === st} onClick={() => onStatus(e.id, st)}>{LABEL[st]}</button>
          ))}
        </div>
        <button type="button" className="icon-btn" aria-label={`Delete “${e.text}”`} onClick={() => onDelete(e)}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
        </button>
      </div>
    </li>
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
  const view = sp.get("view") === "week" ? "week" : "day";
  const q = (sp.get("q") ?? "").trim().slice(0, 100);
  const dayParam = day === today ? "" : day;

  const open = entries.filter((e) => e.status !== "done");
  const prevDay = entries.reduce((m, e) => (e.day < today && (!m || e.day > m) ? e.day : m), null);
  const s = standup({ today, prevDay, open, todays: entries.filter((e) => e.day === today), prevs: entries.filter((e) => e.day === prevDay) });
  const now = open.filter((e) => e.status === "doing").at(-1);

  const step = view === "week" ? 7 : 1;
  const monday = addDays(day, -((toDate(day).getDay() + 6) % 7));
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const needle = q.toLowerCase();
  const rows = q ? entries.filter((e) => e.text.toLowerCase().includes(needle)).reverse()
    : view === "week" ? entries.filter((e) => e.day >= weekDays[0] && e.day <= weekDays[6])
    : entries.filter((e) => e.day === day);

  function onAdd(ev) {
    ev.preventDefault();
    const form = ev.currentTarget;
    const data = new FormData(form);
    const text = String(data.get("text")).trim();
    if (text && run(() => store.add(text, data.get("status")))) form.reset();
  }

  const onStatus = (id, st) => run(() => store.setStatus(id, st));

  function onDelete(e) {
    if (!run(() => store.remove(e.id))) return;
    setDeleted(e);
    clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setDeleted(null), 8000);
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

  return (
    <>
      <header className="bar">
        <div className="container bar-inner">
          <Link href="/" className="wordmark" aria-label="Worklog, back to today">Worklog</Link>
          <nav className="daynav" aria-label={view === "week" ? "Week" : "Day"}>
            <Link className="icon-btn" data-key="[" href={href({ day: addDays(day, -step), view: view === "week" && "week" })} aria-label={view === "week" ? "Previous week" : "Previous day"}>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </Link>
            <span className="daynav-label">{view === "week" ? `Week of ${fmt(monday, { day: "numeric", month: "short" })}` : day === today ? `Today, ${short(day)}` : short(day)}</span>
            <Link className="icon-btn" data-key="]" href={href({ day: addDays(day, step), view: view === "week" && "week" })} aria-label={view === "week" ? "Next week" : "Next day"}>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </Link>
            {day !== today && <Link className="chip" data-key="t" href={href({ view: view === "week" && "week" })}>Today</Link>}
          </nav>
          <nav className="views" aria-label="View">
            <Link href={href({ day: dayParam })} aria-current={view === "day" && !q ? "page" : undefined} data-key={view === "week" ? "w" : undefined}>Day</Link>
            <Link href={href({ day: dayParam, view: "week" })} aria-current={view === "week" && !q ? "page" : undefined} data-key={view === "day" ? "w" : undefined}>Week</Link>
          </nav>
          <form className="search" role="search" onSubmit={(ev) => { ev.preventDefault(); router.push(href({ q: new FormData(ev.currentTarget).get("q").trim() })); }}>
            <label className="visually-hidden" htmlFor="q">Search entries</label>
            <input id="q" key={q} data-key="/" className="input" type="search" name="q" defaultValue={q} placeholder="Search, or #tag" autoComplete="off" />
          </form>
        </div>
      </header>

      <main className="container layout">
        <div className="main-col">
          {error && <p className="notice" role="alert">{error}</p>}
          {(connectOpen || (sync.status === "off" && !dismissed)) && (
            <ConnectSync onClose={() => { setConnectOpen(false); setDismissed(true); try { localStorage.setItem("worklog:sync-dismissed", "1"); } catch {} }} />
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

          <div className="now">
            <section className="now-sheet" style={{ clipPath: torn }} aria-labelledby="now-h">
              <h2 id="now-h" className="now-label">Now</h2>
              {now ? (
                <>
                  <p className="now-text"><Text text={now.text} /></p>
                  <div className="now-foot">
                    <p className="now-since">Since {now.day === today ? "" : `${short(now.day)}, `}<span className="num">{time(now.createdAt)}</span></p>
                    <button type="button" className="btn" onClick={() => run(() => store.setStatus(now.id, "done"))}>Mark done</button>
                  </div>
                </>
              ) : (
                <p className="now-empty">Nothing in progress. Log what you’re on and it pins here.</p>
              )}
            </section>
          </div>

          <form onSubmit={onAdd} className="composer">
            <label htmlFor="composer">What are you working on?</label>
            <div className="composer-row">
              <input id="composer" data-key="n" className="input" name="text" required maxLength={500} autoComplete="off"
                placeholder="Fixing the payment retry bug #billing" />
              <label className="visually-hidden" htmlFor="composer-status">Status</label>
              <select id="composer-status" name="status" className="input select" defaultValue="doing">
                {STATUSES.map((st) => <option key={st} value={st}>{LABEL[st]}</option>)}
              </select>
              <button type="submit" className="btn btn--primary">Log it</button>
            </div>
          </form>

          {q ? (
            <section className="log" aria-labelledby="log-h">
              <h2 id="log-h">{rows.length} {rows.length === 1 ? "entry" : "entries"} matching “{q}”</h2>
              {rows.length ? <ol className="entries">{rows.map((e) => <Entry key={e.id} e={e} showDay onStatus={onStatus} onDelete={onDelete} />)}</ol>
                : <Empty title="No entries match.">Try a shorter word, or a #tag you use.</Empty>}
            </section>
          ) : view === "week" ? (
            <section className="log" aria-labelledby="log-h">
              <h2 id="log-h">Week of {long(monday)}</h2>
              <ol className="week">
                {weekDays.map((d) => {
                  const items = rows.filter((e) => e.day === d);
                  const done = items.filter((e) => e.status === "done").length;
                  return (
                    <li key={d} className="week-day" data-today={d === today || undefined}>
                      <div className="week-head">
                        <Link href={href({ day: d === today ? "" : d })}>{short(d)}</Link>
                        <span className="num">{items.length ? `${done} of ${items.length} done` : "Nothing logged"}</span>
                      </div>
                      {items.length > 0 && (
                        <ul className="week-items">
                          {items.map((e) => <li key={e.id}><span className="pill" data-s={e.status}>{LABEL[e.status]}</span> <Text text={e.text} /></li>)}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ol>
            </section>
          ) : (
            <section className="log" aria-labelledby="log-h">
              <h2 id="log-h">{long(day)}</h2>
              {rows.length ? <ol className="entries">{rows.map((e) => <Entry key={e.id} e={e} onStatus={onStatus} onDelete={onDelete} />)}</ol>
                : day === today ? <Empty title="Nothing logged today yet.">Each line you log becomes your standup and your answer to “what did you do?”. Start with what you’re on now.</Empty>
                : <Empty title={`Nothing logged on ${short(day)}.`}>Days you log show up here, with times and status.</Empty>}
            </section>
          )}
        </div>

        <aside className="standup" aria-labelledby="standup-h">
          <div className="standup-head">
            <h2 id="standup-h">Standup</h2>
            <CopyButton text={standupText(s, short)} />
          </div>
          {[
            [prevDay ? `Last working day, ${short(prevDay)}` : "Last working day", s.yesterday, "Nothing marked done."],
            ["Today", s.now, "Nothing yet."],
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
          {[["n", "new entry"], ["/", "search"], ["s", "copy standup"], ["w", "day or week"], ["[ ]", "previous, next"], ["t", "today"]].map(([k, v]) => (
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
