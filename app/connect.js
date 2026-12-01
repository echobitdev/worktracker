"use client";
import { useState } from "react";
import { checkRepo, REPO_RE } from "@/lib/github";
import { connect } from "@/lib/sync";

const TOKEN_URL = "https://github.com/settings/personal-access-tokens/new";

export function ConnectSync({ onClose }) {
  const [state, setState] = useState({ busy: false, error: "" });

  async function onSubmit(ev) {
    ev.preventDefault();
    const data = new FormData(ev.currentTarget);
    const repo = String(data.get("repo")).trim().replace(/^https:\/\/github\.com\//, "").replace(/\/$/, "");
    const token = String(data.get("token")).trim();
    if (!REPO_RE.test(repo)) return setState({ busy: false, error: "Write the repo as owner/name, for example sam/worklog-data." });
    setState({ busy: true, error: "" });
    try {
      const info = await checkRepo({ repo, token });
      // Trust boundary: a public repo would publish the whole log, so it is refused outright.
      if (!info.private) return setState({ busy: false, error: "That repo is public, so anyone could read your log. Make it private on GitHub, then connect." });
      connect({ repo, token });
      onClose();
    } catch (err) {
      setState({ busy: false, error: err.status ? err.message : "Could not reach GitHub. Check your connection and try again." });
    }
  }

  return (
    <form className="connect" onSubmit={onSubmit} aria-labelledby="connect-h" noValidate>
      <h2 id="connect-h">Sync your devices</h2>
      <p>Your log is saved to a private GitHub repo, so every device you connect shows the same entries.</p>
      <ol className="connect-steps">
        <li>Create a new <strong>private</strong> repo on GitHub, for example <code>worklog-data</code>.</li>
        <li><a href={TOKEN_URL} target="_blank" rel="noreferrer">Create a fine-grained token</a> with access to only that repo and <strong>Contents: Read and write</strong>.</li>
        <li>Paste both below. Do this once on each device.</li>
      </ol>
      <div className="connect-fields">
        <div className="field">
          <label htmlFor="repo">Repo</label>
          <input id="repo" name="repo" className="input" placeholder="owner/worklog-data" autoComplete="off" autoCapitalize="none" spellCheck="false" required aria-invalid={!!state.error || undefined} aria-describedby="connect-msg" />
        </div>
        <div className="field">
          <label htmlFor="token">Token</label>
          <input id="token" name="token" type="password" className="input" placeholder="github_pat_…" autoComplete="off" required aria-describedby="connect-msg" />
        </div>
      </div>
      <p id="connect-msg" className="field-msg" role={state.error ? "alert" : undefined}>{state.error}</p>
      <div className="connect-actions">
        <button type="submit" className="btn" disabled={state.busy} aria-busy={state.busy || undefined}>{state.busy ? "Checking…" : "Connect"}</button>
        <button type="button" className="btn btn--quiet" onClick={onClose}>Not now</button>
      </div>
      <p className="muted connect-note">The token stays in this browser and is sent only to GitHub. Every save is a commit, so the repo also keeps your full history.</p>
    </form>
  );
}
