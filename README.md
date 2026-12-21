# Royal Event Monitor

A live match tracker for FRC events, built by Team 5842 Royal Robotics. Live at https://royaleventmonitor.com.

## What's in this repo

- `site/` is the whole website: the front end, plus `_worker.js`, the Cloudflare Pages worker that handles team login and saved team data.

## Your data

Team data is stored only in the site's Cloudflare database. It is never part of this repository, and no team's data is visible here. The worker code is public so anyone can see exactly what it stores and who can read it.

## Running it

The site deploys to Cloudflare Pages with a D1 database bound as `DB` and an `ADMIN_TOKEN` secret. For local testing, use `wrangler pages dev site`.
