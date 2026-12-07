const { WebClient } = require("@slack/web-api");
const { config } = require("./config");

const slack = new WebClient(config.slackToken);

const dash = (v) => (v && String(v).trim() ? String(v) : "—");

// Same layout as the original bot's posts in #rcr-new-hires.
function buildBlocks(hire, { withGif = true } = {}) {
  const blocks = [];
  if (withGif && config.gifUrl) {
    blocks.push({
      type: "image",
      image_url: config.gifUrl,
      alt_text: "New hire celebration",
      title: { type: "plain_text", text: "New hire celebration" },
    });
  }
  blocks.push(
    { type: "header", text: { type: "plain_text", text: ":tada: We have a new hire!", emoji: true } },
    {
      type: "section",
      text: { type: "mrkdwn", text: `Please join us in welcoming *${hire.name}* to the team! :wave:` },
    },
    {
      type: "section",
      fields: [
        { type: "mrkdwn", text: `*NAME*\n${dash(hire.name)}` },
        { type: "mrkdwn", text: `*ROLE*\n${dash(hire.role)}` },
        { type: "mrkdwn", text: `*LOCATION*\n${dash(hire.location)}` },
        { type: "mrkdwn", text: `*RECRUITER*\n${dash(hire.recruiter)}` },
        { type: "mrkdwn", text: `*START DATE*\n${dash(hire.startDate)}` },
      ],
    }
  );
  return blocks;
}

async function announceHire(hire) {
  const text = `We have a new hire! Please welcome ${hire.name}${hire.role ? ` (${hire.role})` : ""}.`;
  try {
    await slack.chat.postMessage({ channel: config.slackChannel, text, blocks: buildBlocks(hire), unfurl_links: false });
  } catch (err) {
    // If Slack can't fetch the gif it rejects the whole message, so post without it.
    if (err.data?.error === "invalid_blocks") {
      console.warn("[Slack] Gif couldn't load, posting without it.");
      await slack.chat.postMessage({ channel: config.slackChannel, text, blocks: buildBlocks(hire, { withGif: false }) });
    } else {
      throw err;
    }
  }
  console.log(`[Slack] Announced ${hire.name} — ${hire.role || "unknown role"}`);
}

// Safety net against double posts: names the bot already welcomed in the
// channel recently. Needs the channels:history (or groups:history for a
// private channel) scope; if the app doesn't have it, we just skip the check.
async function recentlyWelcomedNames(days = 45) {
  const names = new Set();
  try {
    const oldest = String(Math.floor(Date.now() / 1000) - days * 86400);
    let cursor;
    do {
      const res = await slack.conversations.history({ channel: config.slackChannel, oldest, limit: 200, cursor });
      for (const m of res.messages || []) {
        const blob = JSON.stringify(m.blocks || []) + (m.text || "");
        for (const match of blob.matchAll(/welcoming \*([^*]+)\*/g)) names.add(match[1].trim());
        for (const match of blob.matchAll(/Please welcome ([^(.]+?)(?: \(|\.)/g)) names.add(match[1].trim());
      }
      cursor = res.response_metadata?.next_cursor;
    } while (cursor);
    return names;
  } catch (err) {
    console.warn(`[Slack] Skipping duplicate check against channel history (${err.data?.error || err.message}).`);
    return null;
  }
}

module.exports = { announceHire, buildBlocks, recentlyWelcomedNames };
