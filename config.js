require("dotenv").config();

const config = {
  gemApiKey: process.env.GEM_API_KEY,
  gemBaseUrl: (process.env.GEM_BASE_URL || "https://api.gem.com/ats/v0").replace(/\/$/, ""),
  slackToken: process.env.SLACK_BOT_TOKEN,
  // Channel ID is safest (C0B9LHSAMQV = #rcr-new-hires). A #name also works.
  slackChannel: process.env.SLACK_CHANNEL,
  pollMinutes: Number(process.env.POLL_INTERVAL_MINUTES || 5),
  // How far back each poll looks for hired applications.
  lookbackHours: Number(process.env.LOOKBACK_HOURS || 72),
  // Where the list of already-announced hires is saved. On Railway, point this
  // at a Volume (e.g. /data/state.json) so it survives redeploys.
  stateFile: process.env.STATE_FILE || "state.json",
  // First run only: hires whose last Gem activity is before this time are
  // marked as already announced instead of posted. ISO time, e.g.
  // 2026-12-04T16:32:00Z (just after the last post the old bot made).
  seedBefore: process.env.SEED_BEFORE || null,
  gifUrl: process.env.HIRE_GIF_URL || "https://i.imgur.com/h2GJ0Bf.gif",
};

function requireConfig(keys) {
  const missing = keys.filter((k) => !config[k]);
  if (missing.length) {
    const names = {
      gemApiKey: "GEM_API_KEY",
      slackToken: "SLACK_BOT_TOKEN",
      slackChannel: "SLACK_CHANNEL",
    };
    console.error(`[Bot] Missing settings: ${missing.map((k) => names[k] || k).join(", ")}`);
    console.error("[Bot] Locally: copy .env.example to .env and fill it in. On Railway: add them on the Variables tab.");
    process.exit(1);
  }
}

module.exports = { config, requireConfig };
