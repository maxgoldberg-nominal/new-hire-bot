// Posts a fake hire so you can check the format.
// Set SLACK_CHANNEL to a test channel first (e.g. #test-new-hire-bot)!
const { config, requireConfig } = require("./config");
requireConfig(["slackToken", "slackChannel"]);
const { announceHire } = require("./slack");

announceHire({
  name: "David S.",
  role: "Software Engineer - Backend",
  location: "New York, NY",
  recruiter: "Alex Cohen",
  startDate: "January 11, 2027",
})
  .then(() => console.log(`Test message posted to ${config.slackChannel}`))
  .catch((err) => {
    console.error(err.data?.error || err.message);
    process.exit(1);
  });
