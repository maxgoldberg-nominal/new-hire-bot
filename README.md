# New Hire Bot

Posts a celebration to **#rcr-new-hires** whenever a candidate is marked **Hired** in Gem ATS.

It checks Gem every 5 minutes, looks up the person's name (first name + last initial), role, office, recruiter and start date, and posts the same card the original bot did: the GIF, "We have a new hire!", and the NAME / ROLE / LOCATION / RECRUITER / START DATE fields.

Rebuilt in December 2026 after the original was lost when a laptop was wiped. It now runs on Railway, not a laptop.

## What's different from v1

- **Recruiter is pulled from the req's current hiring team**, not the application. v1 kept showing whoever owned the req when the candidate applied, which is why it kept saying Tasha after reqs moved to Alex and Viv. If a job has no recruiter on its hiring team, it falls back to the application's recruiter.
- **No double posts.** Announced hires are saved to a state file. On top of that, before posting, the bot checks recent messages in the channel and skips anyone it already welcomed. This check needs the `channels:history` scope; without it, the bot skips the check.
- **Catches up after downtime.** On its first run, it looks back to `SEED_BEFORE`, posts anything hired after that, and treats older hires as already done.
- **Runs on a server**, so your laptop can be asleep, off, or wiped.

## Files

| File | What it does |
|---|---|
| `index.js` | Main loop: polls Gem, posts new hires, saves state |
| `gem.js` | Gem ATS API (Basic auth, `/applications/?status=hired`, candidate, job and offer lookups) |
| `slack.js` | The Slack message layout, plus the duplicate check |
| `state.js` | Saves which hires have been announced |
| `preview.js` | `npm run preview` shows what *would* post, without posting anything |
| `test-message.js` | `npm run test-message` posts a fake hire, to check the format |

## Settings

| Variable | Example | Notes |
|---|---|---|
| `GEM_API_KEY` | | Gem ATS API key |
| `SLACK_BOT_TOKEN` | `xoxb-…` | New Hire Bot → OAuth & Permissions → Bot User OAuth Token |
| `SLACK_CHANNEL` | `C0B9LHSAMQV` | #rcr-new-hires. The channel ID is safer than the name |
| `STATE_FILE` | `/data/state.json` | Must be on a Railway Volume |
| `SEED_BEFORE` | `2026-12-04T16:32:00Z` | First run only (see above) |
| `POLL_INTERVAL_MINUTES` | `5` | |
| `LOOKBACK_HOURS` | `72` | How far back each check looks |
| `HIRE_GIF_URL` | `https://i.imgur.com/h2GJ0Bf.gif` | Must be a public URL |

## Deploy on Railway

1. In Railway: **New Project → Deploy from GitHub repo →** pick this repo.
2. Right-click the service → **Attach Volume**, with mount path `/data`.
3. On the **Variables** tab, add everything in the Settings table above. Use `STATE_FILE=/data/state.json`.
4. Railway runs `npm start` automatically. Open **Deployments → View logs**. You should see `Checking Gem for hires…`, and then either `No new hires.` or `Announced …`.

## Before going live (recommended)

Run a preview locally to check that names, offices, recruiters and start dates come through, without posting anything:

```bash
cp .env.example .env    # fill in GEM_API_KEY
npm install
npm run preview -- 2026-12-01
```

## Slack app scopes

- `chat:write`: required
- `channels:history`: optional, turns on the duplicate check for a public channel (`groups:history` if the channel is private)

After adding a scope, reinstall the app to the workspace. Make sure the bot is in the channel (`/invite @New Hire Bot`).
