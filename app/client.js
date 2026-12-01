"use client";
import { useEffect, useState } from "react";

export function CopyButton({ text }) {
  const [state, setState] = useState("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2000);
  }
  return (
    <button type="button" className="btn" data-key="s" onClick={copy} aria-live="polite">
      {state === "copied" ? "Copied" : state === "failed" ? "Copy blocked, select the text" : "Copy standup"}
    </button>
  );
}

// Any element with data-key="<key>" is focused (inputs) or clicked (links, buttons) by that key.
export function Shortcuts() {
  useEffect(() => {
    function onKey(e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const typing = e.target.closest?.("input, textarea, select, [contenteditable]");
      if (typing) {
        if (e.key === "Escape") e.target.blur();
        return;
      }
      const el = document.querySelector(`[data-key="${CSS.escape(e.key)}"]`);
      if (!el) return;
      e.preventDefault();
      el.matches("input") ? el.focus() : el.click();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return null;
}
