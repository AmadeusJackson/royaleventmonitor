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

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
