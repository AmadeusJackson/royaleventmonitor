# Royal Event Monitor

> **Disclaimer:** This project was made 100% with Claude, an AI assistant. I'm not a programmer by any means. I just wanted an app that did the things I needed at competition, so I built one. I made the website so useful, easy-to-understand tools are accessible to everyone, not only people who can code.

A live match tracker for FRC events, built by Team 5842 Royal Robotics. Live at https://royaleventmonitor.com.

## Using it

There are two ways to use Royal Event Monitor:

- **Use my hosted version.** I host the site at https://royaleventmonitor.com. To get access, join the [Discord](https://discord.gg/tEu3U94MjV) and create a ticket in the request-access channel with your name, team number and what you need it for. You can also report bugs and suggest features there.
- **Build it yourself.** Everything the site runs on is in this repo. See [Running it yourself](#running-it-yourself) below to host your own copy.

## Features

- Live match tracking for your team through a competition
- Scouting for pits and stands
- Pit checklist with a fix list
- Battery tracking
- Pit map
- Drive team lineup and match-by-match changes
- Staffing board for pit crew, scouting and people
- Full-screen showcase display for a pit monitor or projector
- Team logins with synced team data shared across a team's devices

## What's in this repo

- `site/` is the whole website: the front end (`index.html`, `app.js`, `styles.css` and one script per feature), plus `_worker.js`, the Cloudflare Pages worker that handles team login and saved team data.

## Your data

Team data is stored only in the site's Cloudflare database. It is never part of this repository, and no team's data is visible here. The worker code is public so anyone can see exactly what it stores and who can read it.

## Running it yourself

The site is static files plus one Cloudflare Pages worker. You need a Cloudflare account and [Wrangler](https://developers.cloudflare.com/workers/wrangler/).

1. Bind a D1 database to the Pages project as `DB`. The worker creates its own tables on first use.
2. Set an `ADMIN_TOKEN` secret. For local runs, put it in a `.dev.vars` file, which is git-ignored.
3. Run locally with:

   ```
   npx wrangler pages dev site --d1 DB
   ```

4. Deploy with `npx wrangler pages deploy site`.

## Optional FieldScout integration

FieldScout can collect QRScout scans offline. Once the scouting lead syncs an event, team members can view its summaries on the Match Tracker and Data tab.

1. The site operator sets `FIELDSCOUT_ORIGIN` to the trusted HTTPS origin of one [FieldScout API v1](https://github.com/MECO-Robotics/FieldScout/tree/main/Cloud) deployment, with no path. Use a Pages environment variable or a git-ignored `.dev.vars` for local development. The Worker creates `fieldscout_login` in D1 automatically. Without an origin, connections are disabled.
2. The scouting lead uses the same event code as the dashboard, syncs once, and generates an event read-only key in FieldScout under **Settings → Integrations**. Keep the publisher credential in FieldScout.
3. A team admin opens **Settings → API keys → FieldScout**, checks the event code, pastes the read-only key and clicks **Connect**. This takes effect immediately for the team. The server checks the team and event before saving the key. Repeat for each event.
4. The next-match card shows projected EPA beside each scouted team. In **Data**, sort by **FS EPA**, click a team or compare teams for phase averages, offense, defense, match count and breakdown rate. FieldScout starts with zero weight in the combined rating. Raise its slider to include projected EPA. Summaries do not add individual match records or scout names.

### Using FieldScout at an event

- Use one saved sheet and one lead computer per event. Keep collecting scans in FieldScout during outages. Enable automatic sync or use **Sync now** after reconnecting.
- On **Data**, compare the published count with the valid team-match row total from that sheet. Enter the total under **Sheet total** for a local estimate. Update it after more scans. Matching counts cannot detect edits, duplicates, missing teams offset by extra rows, or unsent corrections. The API cannot see an offline upload queue.
- Visible screens check about once per minute and retry when connectivity returns. The pit card and Data tab warn after 15 minutes without changes, including scheduled breaks. The timestamp records the last change, even when every check succeeds.
- On a trusted pit device, enable **Save offline** under **Data** while online. Wait for the saved confirmation. This needs HTTPS (or localhost), browser storage and service workers. The open screen keeps its last summaries during an outage. If the homepage cannot load at all, a normal reload opens a read-only FieldScout table. Live schedules and other dashboard features require connectivity. Reconnect and select **Retry dashboard** if needed.
- Only one session and event are saved per browser profile. The copy is in local storage and expires 24 hours after the last successful check. Anyone with device access may be able to read it. Uncheck the box or use **Clear saved data** offline to remove it. Signing out, switching events or receiving a disconnect or revocation clears the copy. Offline devices cannot detect remote revocation until they reconnect. Demo and family-link sessions do not load summaries.
- Before competition, use a practice event. Verify a known team's match count, disconnect both devices, scan another match, reload the pit display, and reconnect. Confirm the new total and team averages before switching to the competition sheet and event key.

The read key is stored server-side in D1, scoped to the team, event and configured origin. Protect database access. **Disconnect FieldScout** removes that event's saved key from the dashboard. To invalidate the key everywhere, revoke or regenerate it in FieldScout. A revoked key stops working on the next check.

Run `node --test tests/fieldscout.test.mjs` with Node 24 for local tests using generated credentials and sample data. With a local FieldScout checkout, run `FIELDSCOUT_DIR=../FieldScout node --test tests/fieldscout.test.mjs` to include a 60-match simulation with the Windows scanner logic, both Workers, duplicate scans, an outage, and a simulated restart. It uses in-memory databases and no real accounts.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
