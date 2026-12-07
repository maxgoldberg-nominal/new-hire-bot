// Shows what the bot would post, without posting anything or changing state.
// Usage: npm run preview                 (uses LOOKBACK_HOURS)
//        npm run preview -- 2026-12-01   (everything hired with activity since that date)
const { config, requireConfig } = require("./config");
requireConfig(["gemApiKey"]);
const gem = require("./gem");
const state = require("./state");

(async () => {
  const arg = process.argv[2];
  const since = arg
    ? new Date(arg).toISOString()
    : new Date(Date.now() - config.lookbackHours * 3600 * 1000).toISOString();
  const firstRun = !state.exists();
  const announced = state.load();
  const cutoff = firstRun && config.seedBefore ? new Date(config.seedBefore).getTime() : null;

  console.log(`Hired applications with Gem activity since ${since}:`);
  if (cutoff) console.log(`(First run: anything with activity before ${config.seedBefore} is skipped as already posted)`);
  console.log("");

  const apps = await gem.listHiredApplications(since);
  if (!apps.length) return console.log("None found.");

  for (const app of apps) {
    const hire = await gem.buildHire(app);
    let tag = "WOULD POST";
    if (announced.has(app.id)) tag = "already announced";
    else if (cutoff && new Date(app.last_activity_at || 0).getTime() < cutoff) tag = "skip (before cutoff)";
    console.log(`[${tag}] ${hire.name}`);
    console.log(`   Role: ${hire.role || "—"} | Location: ${hire.location || "—"}`);
    console.log(`   Recruiter: ${hire.recruiter || "—"} | Start: ${hire.startDate || "—"}`);
    console.log(`   Last Gem activity: ${hire.lastActivityAt} | app id: ${hire.id}\n`);
  }
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
