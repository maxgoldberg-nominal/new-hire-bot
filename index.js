const { config, requireConfig } = require("./config");
requireConfig(["gemApiKey", "slackToken", "slackChannel"]);

const gem = require("./gem");
const slack = require("./slack");
const state = require("./state");

let running = false;

async function poll() {
  if (running) return; // don't overlap if a poll runs long
  running = true;
  try {
    const firstRun = !state.exists();
    const announced = state.load();
    let sinceMs = Date.now() - config.lookbackHours * 3600 * 1000;
    // First run: look back at least to SEED_BEFORE so hires missed while the
    // bot was down still get announced.
    if (firstRun && config.seedBefore) sinceMs = Math.min(sinceMs, new Date(config.seedBefore).getTime() - 3600 * 1000);
    const since = new Date(sinceMs).toISOString();

    console.log(`[Bot] Checking Gem for hires with activity since ${since}...`);
    const apps = await gem.listHiredApplications(since);
    let fresh = apps.filter((a) => !announced.has(a.id));

    // First run with an empty state file: mark older hires as already done
    // so the bot doesn't re-announce everyone.
    if (firstRun && config.seedBefore) {
      const cutoff = new Date(config.seedBefore).getTime();
      const old = fresh.filter((a) => new Date(a.last_activity_at || 0).getTime() < cutoff);
      old.forEach((a) => announced.add(a.id));
      fresh = fresh.filter((a) => !announced.has(a.id));
      console.log(`[Bot] First run: marked ${old.length} older hire(s) as already announced.`);
    }

    if (!fresh.length) {
      console.log("[Bot] No new hires.");
      state.save(announced);
      return;
    }

    const alreadyPosted = await slack.recentlyWelcomedNames();
    for (const app of fresh) {
      const hire = await gem.buildHire(app);
      if (alreadyPosted?.has(hire.name)) {
        console.log(`[Bot] ${hire.name} was already welcomed in the channel; skipping.`);
      } else {
        await slack.announceHire(hire);
      }
      announced.add(app.id);
      state.save(announced); // save after each one so a crash can't cause double posts
    }
  } catch (err) {
    console.error(`[Bot] Poll failed: ${err.message}`);
  } finally {
    running = false;
  }
}

console.log("==============================================");
console.log(" Gem → Slack New Hire Bot");
console.log(` Channel       : ${config.slackChannel}`);
console.log(` Poll interval : every ${config.pollMinutes} min`);
console.log(` Looks back    : ${config.lookbackHours} hours`);
console.log(` State file    : ${state.file}`);
console.log("==============================================");

poll();
setInterval(poll, config.pollMinutes * 60 * 1000);

process.on("SIGTERM", () => {
  console.log("[Bot] Shutting down.");
  process.exit(0);
});
