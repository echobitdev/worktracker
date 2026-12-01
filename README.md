# Worklog

A one-page daily work tracker. Log what you're doing, keep the current task pinned, and copy a ready-made standup.

- **Log**: type a line and press Enter. Use `#tags`. Each line is marked Doing, Done or Blocked.
- **Now**: your latest Doing entry stays pinned at the top.
- **Standup**: your last working day's finished work, today's work and blockers, copied with one click (or press `s`).
- **Week view** and **search** (click any `#tag`).
- Keys: `n` new entry, `/` search, `s` copy standup, `w` day or week, `[` `]` previous or next, `t` today, `Esc` leave a field.

## Run locally

```bash
npm install
npm run dev      # http://localhost:3000
npm test
```

## Deploy to GitHub Pages (free, no other services)

1. Push this repo to GitHub. Free Pages needs this app repo to be **public**; it holds code only, never your log.
2. In the repo, go to **Settings > Pages** and set **Source** to **GitHub Actions**.
3. Every push to `main` now tests, builds and deploys to `https://<you>.github.io/<repo>/`.

## Set up sync (once per device)

1. Create a second repo, **private**, for example `worklog-data`. This is where your log lives.
2. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new):
   - **Repository access:** only `worklog-data`
   - **Permissions:** Contents, Read and write
   - **Expiration:** your choice. When it expires, the app says "Sync paused"; create a new token and press Reconnect.
3. Open the app, choose **Set up sync**, and paste `owner/worklog-data` and the token.

The app refuses public repos, so your log can't be exposed by mistake.

## How sync works

- Every device keeps a full copy in localStorage, so the app opens instantly and works offline.
- The synced copy is `worklog.json` in your private repo. Each save is a commit, so GitHub keeps your full history, and you can restore any past version from there.
- Changes are pushed about 1.5 seconds after you stop editing (quick edits become one commit). A device pulls when you open or switch to it, when it comes back online, and every 20 seconds while it's open. Pulls with no changes don't count against GitHub's rate limit.
- Merging is per entry: the most recent edit of each entry wins, and deletes sync too. If two devices save at the same moment, GitHub rejects the second save; that device re-reads, merges and saves again, so both edits are kept.
- **Export backup** and **Import** still work for a manual copy.
