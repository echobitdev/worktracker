// The synced copy of the log is one JSON file in a private GitHub repo, read and written through GitHub's REST API.
const API = "https://api.github.com";
export const FILE = "worklog.json";
export const REPO_RE = /^[\w.-]+\/[\w.-]+$/;

export class GitHubError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// UTF-8 safe base64, in chunks so a large log never overflows the call stack.
export function encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
export const decode = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

// Grouped by day, {"version":2,"days":{"2026-12-01":[...]}}, one entry per line so each commit's diff shows which entries changed.
export function serialize(entries) {
  const days = new Map();
  for (const { day, ...e } of entries) days.set(day, [...(days.get(day) ?? []), e]);
  const blocks = [...days].map(([day, list]) => `${JSON.stringify(day)}:[\n${list.map((e) => JSON.stringify(e)).join(",\n")}\n]`);
  return `{"version":2,"days":{\n${blocks.join(",\n")}\n}}\n`;
}

// Back to a flat list; also reads version 1 files ({"entries":[...]}). merge() sanitizes the result, day included.
export function parse(data) {
  if (Array.isArray(data?.entries)) return data.entries;
  return Object.entries(data?.days ?? {}).flatMap(([day, list]) => (Array.isArray(list) ? list.map((e) => ({ ...e, day })) : []));
}

const gh = (cfg, path, init = {}) =>
  fetch(`${API}${path}`, {
    ...init,
    cache: "no-store",
    headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${cfg.token}`, "X-GitHub-Api-Version": "2022-11-28", ...init.headers },
  });

async function fail(res) {
  const msg = (await res.json().catch(() => ({}))).message || "";
  if (res.status === 401) return new GitHubError(401, "GitHub rejected the token. It may have expired; create a new one and reconnect.");
  if (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0") return new GitHubError(429, "GitHub rate limit reached; sync resumes within the hour.");
  if (res.status === 403) return new GitHubError(403, "The token cannot write to this repo. Give it Contents: Read and write.");
  if (res.status === 404) return new GitHubError(404, "Repo not found, or the token was not given access to it.");
  return new GitHubError(res.status, `GitHub error ${res.status}${msg ? `: ${msg}` : ""}`);
}

// Checks the token can write to the repo before saving the connection.
export async function checkRepo(cfg) {
  const res = await gh(cfg, `/repos/${cfg.repo}`);
  if (!res.ok) throw await fail(res);
  const repo = await res.json();
  if (repo.permissions && !repo.permissions.push) throw new GitHubError(403, "The token cannot write to this repo. Give it Contents: Read and write.");
  return { private: repo.private };
}

// etag makes polling cheap: an unchanged file answers 304, which GitHub does not count against the rate limit.
export async function readLog(cfg, etag) {
  const res = await gh(cfg, `/repos/${cfg.repo}/contents/${FILE}`, { headers: etag ? { "If-None-Match": etag } : {} });
  if (res.status === 304) return { notModified: true };
  if (res.status === 404 && (await gh(cfg, `/repos/${cfg.repo}`)).ok) return { entries: [], sha: null, etag: null }; // repo fine, file not created yet
  if (!res.ok) throw await fail(res);
  const meta = await res.json();
  let content = meta.content;
  if (!content && meta.sha) {
    // Files over 1 MB come back without content; the blob endpoint serves them up to 100 MB.
    const blob = await gh(cfg, `/repos/${cfg.repo}/git/blobs/${meta.sha}`);
    if (!blob.ok) throw await fail(blob);
    content = (await blob.json()).content;
  }
  let data;
  try { data = JSON.parse(decode(content)); } catch { throw new GitHubError(422, `${FILE} in the repo is not valid JSON. Fix or delete it on GitHub, then sync again.`); }
  return { entries: parse(data), sha: meta.sha, etag: res.headers.get("etag") };
}

// sha is the version this write is based on; GitHub refuses the write if someone saved in between (returns conflict).
export async function writeLog(cfg, entries, sha) {
  const res = await gh(cfg, `/repos/${cfg.repo}/contents/${FILE}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: `Worklog: ${entries.filter((e) => !e.deleted).length} entries`, content: encode(serialize(entries)), ...(sha && { sha }) }),
  });
  if (res.status === 409 || res.status === 422) return { conflict: true };
  if (!res.ok) throw await fail(res);
  return { sha: (await res.json()).content.sha };
}
