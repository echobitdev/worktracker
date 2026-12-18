# Worklog

A one-page work tracker. Everything you have open sits on one board, whatever day you added it, and your standup writes itself.

- **Board**: the task in progress sits on the Now card with its running clock. Below it: Up next, Blocked and Done today. Open tasks stay on the board until you finish them, so you never go back to an earlier date to close one.
- **One click per step**: Start, Done, Blocked or Later. When you finish a task, the card offers the next one.
- **Add**: type a line and press Enter to queue it, or Ctrl+Enter to start it now. Use `#tags`. Press Edit to change a task's text.
- **Standup**: what you finished on your last working day, today's work, what's next and blockers, copied with one click.
- **History**: by day or week, filed under the day each task was finished. **Search** by word or `#tag`.
- Keys: `n` add a task, `Ctrl Enter` start it now, `d` finish the current task, `h` board or history, `/` search, `s` copy standup. In history: `w` day or week, `[` `]` previous or next, `t` today.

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
