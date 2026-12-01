"use client";
import { useEffect, useState } from "react";
import * as store from "./store";
import { readLog, writeLog, REPO_RE, GitHubError } from "./github";

const CFG_KEY = "worklog:github";
const SYNCED_FOR = "worklog:synced-repo";
const EVERY = 20000; // poll while visible; also syncs on focus, on reconnect and shortly after each edit
const PUSH_DELAY = 1500; // batches quick edits into one commit

export function getConfig() {
  try {
    const c = JSON.parse(localStorage.getItem(CFG_KEY));
    return c && typeof c.token === "string" && REPO_RE.test(c.repo) ? c : null;
  } catch { return null; }
}
export function connect(cfg) { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); window.dispatchEvent(new Event("worklog:sync")); }
export function disconnect() { localStorage.removeItem(CFG_KEY); localStorage.removeItem(SYNCED_FOR); window.dispatchEvent(new Event("worklog:sync")); }

// status: off (not connected) | syncing | synced | offline | error
export function useSync() {
  const [state, setState] = useState({ status: "syncing", at: null, message: "" });

  useEffect(() => {
    let busy = false, again = false, stopped = false, etag = null;

    async function sync() {
      if (busy) { again = true; return; }
      const cfg = getConfig();
      if (!cfg) { etag = null; setState({ status: "off", at: null, message: "" }); return; }
      if (!navigator.onLine) { setState((s) => ({ ...s, status: "offline" })); return; }
      busy = true;
      setState((s) => ({ ...s, status: "syncing" }));
      try {
        // A device's first sync with a repo pushes everything it already has.
        const mark = localStorage.getItem(store.DIRTY) || (localStorage.getItem(SYNCED_FOR) === cfg.repo ? null : "first");
        let remote = await readLog(cfg, mark ? null : etag);
        if (!remote.notModified) {
          for (let attempt = 0; ; attempt++) {
            store.applyRemote(remote.entries);
            const theirs = store.merge([], remote.entries);
            const merged = store.merge(theirs, store.read());
            if (JSON.stringify(merged) === JSON.stringify(theirs)) { etag = remote.etag; break; }
            const w = await writeLog(cfg, merged, remote.sha);
            if (!w.conflict) { etag = null; break; } // next poll re-reads to pick up the new version tag
            if (attempt >= 3) throw new GitHubError(409, "Another device keeps saving at the same moment; retrying shortly.");
            remote = await readLog(cfg, null); // someone saved in between: re-read, merge again, retry
          }
          if (mark && localStorage.getItem(store.DIRTY) === mark) localStorage.removeItem(store.DIRTY);
          localStorage.setItem(SYNCED_FOR, cfg.repo);
        }
        setState({ status: "synced", at: new Date(), message: "" });
      } catch (err) {
        // The local copy is untouched either way; the next sync retries.
        setState(err instanceof GitHubError ? { status: "error", at: null, message: err.message } : (s) => ({ ...s, status: "offline" }));
      } finally {
        busy = false;
        if (again && !stopped) { again = false; sync(); }
      }
    }

    sync();
    const tick = setInterval(() => document.visibilityState === "visible" && sync(), EVERY);
    const onVisible = () => document.visibilityState === "visible" && sync();
    const onStorage = (e) => { if ((e.key === store.DIRTY && e.newValue) || e.key === CFG_KEY) sync(); };
    let pushTimer;
    const unsub = store.subscribe(() => {
      clearTimeout(pushTimer);
      pushTimer = setTimeout(() => localStorage.getItem(store.DIRTY) && sync(), PUSH_DELAY);
    });
    for (const ev of ["worklog:sync", "online", "focus"]) window.addEventListener(ev, sync);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("storage", onStorage);
    return () => {
      stopped = true; clearInterval(tick); clearTimeout(pushTimer); unsub();
      for (const ev of ["worklog:sync", "online", "focus"]) window.removeEventListener(ev, sync);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  return state;
}
