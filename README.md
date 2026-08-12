# Angular Job Hunter

A full-stack job aggregation and application-tracking dashboard built with Angular + Node/Express.

## What it does

- Pulls remote developer jobs from the Remotive public feed.
- Can pull published jobs from configured Greenhouse job boards.
- Can pull published jobs from configured Lever sites.
- Scores each job against a configurable skill profile.
- Filters by search text, location, remote-only, listed salary, match score, and application status.
- Tracks New / Saved / Applied / Interview / Rejected status in browser localStorage.
- Sends the user to the official employer/ATS application URL instead of auto-submitting forms.

## Default matching profile

Angular, TypeScript, RxJS, Ionic, Frontend, JavaScript, REST API, Azure, HTML, CSS.

## Run locally

Requirements: Node.js 20.19+ (or another Angular 20-compatible Node release) and npm.

```bash
npm install
npm run dev
```

Open `http://localhost:4200`.

The Angular dev server proxies `/api` to `http://localhost:3000`.

## Add more companies

Open **Source settings** in the app.

### Greenhouse
If a company's careers URL looks like a Greenhouse board, enter its board token in the **Greenhouse board tokens** field. Separate multiple tokens with commas.

The backend requests the public Greenhouse Job Board API with `content=true`.

### Lever
If a company's careers page is hosted at `jobs.lever.co/<site>`, enter `<site>` in **Lever site names**. Separate multiple sites with commas.

## Notes on job sources

The project intentionally prefers public feeds and documented ATS endpoints instead of brittle page scraping. Some job boards restrict automated scraping or require partner access. Respect each source's terms, robots directives, attribution rules, and rate limits before adding custom adapters.

Remotive jobs should link back to Remotive and identify Remotive as the source. The UI does both.

## Production ideas

- PostgreSQL/Supabase for synchronized application tracking.
- Login/authentication.
- Scheduled server-side refresh and email notifications.
- AI-assisted resume-to-job scoring.
- Cover-letter draft generation.
- Chrome extension to save jobs from unsupported sites.
- CSV export for applications.
- Company watchlist and blacklist.
- Salary normalization to PHP/month.

## Project structure

```text
angular-job-hunter/
├─ server/                 Express + TypeScript aggregator API
│  └─ src/server.ts
└─ web/                    Angular standalone application
   └─ src/app/app.component.ts
```
