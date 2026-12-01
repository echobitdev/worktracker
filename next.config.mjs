// Static site for GitHub Pages; the Pages workflow sets PAGES_BASE_PATH (e.g. /worktracker).
export default { output: "export", basePath: process.env.PAGES_BASE_PATH || "", images: { unoptimized: true }, agentRules: false };
