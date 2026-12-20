# Logans-Sub.com

Landing page for [Logans-Sub.com](https://logans-sub.com/), served by Express with EJS templates.

## Layout

```
server.js                  Express app (port 4080, binds 127.0.0.1)
views/index.ejs            the landing page
views/partials/head.ejs    <head>, Tailwind config, fonts
views/partials/header.ejs  announcement bar + sticky nav + mobile menu
views/partials/footer.ejs  site footer
views/partials/honeypot.ejs hidden anti-spam field shared by the forms
public/css/site.css        custom styles (transitions, tabs, modals, toast)
public/js/site.js          tabs, modals, forms, mobile menu
index.html                 static design reference the templates were built from
deploy/                    systemd unit, nginx vhost, deploy script
```

Shared values (title, tagline, signup email and keyword) live in `app.locals.site`
in `server.js`. CSS/JS URLs carry a content hash (`?v=`) so a deploy never serves stale assets.

## Form submissions

Subscriptions are paid by mail (cash or check). The tier cards, both logos, the header's
"Sub, Buy Now" button and the footer's "Sub, Subscribe" link all open the mail-in instructions
popup (`#subscribeModal`); nothing about a subscription is sent to this server.

| Form | Endpoint | Collects |
| --- | --- | --- |
| Sub a Friend | `POST /api/leads/referral` (JSON) | friend's email and phone |
| Lookbook portal | `POST /api/leads/lookbook` (multipart) | email and photo (JPEG/PNG/WebP/GIF/HEIC, 15 MB max) |

Each submission is appended as one JSON line to `$DATA_DIR/leads.jsonl`. Lookbook photos are saved
under `$DATA_DIR/lookbook/` with random names and are never served over HTTP. Uploads are checked
by file signature, and each IP is limited to 20 submissions per 10 minutes.

On the server `DATA_DIR` is `/var/lib/logans-sub` (owner-only). To read submissions:

```bash
npm run leads
```

```bash
npm run photos
```

`npm run photos` copies the lookbook photos into `data/lookbook/` (gitignored) on this machine.

## Run locally

```bash
npm install
npm run dev
```

Then open http://127.0.0.1:4080/.

## Deploy

```bash
npm run deploy
```

This installs the systemd unit and nginx vhost from `deploy/` (rolling the vhost back if
`nginx -t` fails), rsyncs the app to `/var/www/LogansSub/current` on the `actuallyHostThemAll`
SSH host, runs `npm ci --omit=dev`, restarts `logans-sub.service`, and checks `/health`.
nginx (`/etc/nginx/sites-available/logans-sub.com`) terminates TLS with a certbot-managed
Let's Encrypt certificate and proxies to `127.0.0.1:4080`.

## License

Apache 2.0, see [LICENSE](LICENSE).
