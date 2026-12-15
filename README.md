# DMonitoring.pro

DMonitoring is a monitoring platform for websites, servers, cloud services, and messenger or social accounts.

## Features

- Website and server uptime monitoring
- HTTP, HTTPS, ping, and SSL/domain status tracking
- Account availability and activity monitoring
- Email and messaging alerts
- Historical analytics and reports
- API integrations
- Global and internal monitoring

## Copilot canvas

The repository includes a project-scoped Copilot canvas at
`.github/extensions/dmonitoring-overview/`. It provides a visual guide to the
monitor-check workflow and implementation. The canvas is documentation-only; it
does not connect to the production database or show live monitor status. It
requires a Copilot runtime that supports extension canvases.

## Website and server monitors

Signed-in users can add up to 10 monitors on the free plan. Enter an HTTP/HTTPS
URL for a website check, or an IP address/hostname for a TCP port check (port
443 by default). Checks run once a minute when deployed on Vercel. The scheduled
route can also be called by an external scheduler:

The Free, Pro, and Business plans allow 10, 50, and 200 monitors respectively.
Administrators can assign a plan to each account from the administration page.

When running locally (outside Vercel), the `vercel.json` schedule is not active.
Run `npm run monitor:cron` once per minute using cron, launchd, or another scheduler
while the Next.js application is running. The command calls the protected local
`/api/cron/check-monitors` endpoint using `CRON_SECRET`. Set
`MONITOR_CRON_BASE_URL` if the app listens on a different URL.
Changing to a plan with a lower limit does not remove existing monitors, but
prevents adding more until usage is below the new limit.

A valid hostname can be added even while its DNS is unavailable, so the monitor
can report DNS outages. Network checks still reject private or local addresses.

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://your-domain.example/api/cron/check-monitors
```

Set `CRON_SECRET` to protect the scheduled endpoint. Email alerts are sent to
the account email via Resend; configure `RESEND_API_KEY` and `EMAIL_FROM`.
Telegram alerts can be enabled per monitor by entering a Telegram chat ID and
configuring `TELEGRAM_BOT_TOKEN` for the bot. Alerts are sent when a target
goes down and when it recovers.

## Local Development

1. Copy the environment template:

```bash
cp .env.example .env
```

2. Start PostgreSQL:

```bash
docker run -d --name dmonitoring-postgres \
  -e POSTGRES_DB=dmonitoring \
  -e POSTGRES_USER=dmonitoring \
  -e POSTGRES_PASSWORD=dmonitoring \
  -p 5432:5432 postgres:16-alpine
```

3. Install dependencies, create the database, and seed the first administrator:

```bash
npm install
npx prisma migrate dev
npm run db:seed
npm run dev
```

Open `http://localhost:3000`.

The seed credentials are controlled by `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `ADMIN_NAME` in `.env`.

## Scripts

- `npm run dev` - start the development server
- `npm run build` - create the production build
- `npm run lint` - run ESLint
- `npm run db:migrate` - create/apply a development migration
- `npm run db:seed` - seed the initial administrator

## Telegram notifications

The application sends a Telegram message when a monitor changes to DOWN or recovers.
A user connects one private Telegram chat from **Profile settings → Connect Telegram**;
the one-time deep link expires after 10 minutes.

Configure `TELEGRAM_BOT_TOKEN` in the application's `.env` file using the token
issued by BotFather. Apply database changes with `npx prisma migrate deploy`
and regenerate the client with `npx prisma generate`.

Run the Telegram polling worker in a separate, persistent process:

```bash
npm run telegram:bot
```

Keep this worker running alongside the Next.js application. Only one polling worker
should run for a bot token at a time. The worker uses Telegram long polling and
removes any configured webhook when it starts. In production, run it as a separate
long-lived service/container; do not rely on a serverless function for polling.

Available bot commands: `/start` (connect), `/status` (monitor summary),
`/help`, and `/stop` (disconnect).
