# Scoop

A daily news game. Three sections, one run each per day:

- **A. What's Hot**: name something from yesterday's most-read list in a category, 25 seconds per round.
- **B. Pulse**: higher or lower on yesterday's Wikipedia views.
- **C. Spike Detective**: match a month-long views chart to the topic that caused it.

Every right answer turns a page. One miss ends that section's run.

## How it runs

One Cloudflare Worker (`scoop`) serves both the API and the web app. Vite builds both through `@cloudflare/vite-plugin`.

| Piece | What it does |
| --- | --- |
| `src/` | The web app: React 19, TypeScript, Tailwind v4, TanStack Query (server state) and TanStack Router (file routes in `src/routes/`). Mobile first, installable as a home-screen app. |
| `src/game/` | Game logic. `Game.tsx` runs the edition, `HotGame` / `PulseGame` / `SpikeGame` are the sections, and `pageTurn.tsx` does the page curl. |
| `public/` | Static files copied as-is (icon, manifest). |
| `worker/worker.ts` | API routes and the daily schedule. |
| `worker/build.ts` | Builds an edition from Wikimedia pageviews and Wikidata. |
| `shared/types.ts` | Edition and API types, used by both the app and the Worker. |
| D1 `scoop-db` | `editions` (one JSON per day), `players` (unique usernames), `runs` (scored runs). Schema lives in `migrations/`. `plays` is the old anonymous results table, no longer written. |
| Cron | 05:15 UTC builds yesterday's edition (12:15am ET). 08:15 UTC retries only if it's missing. |

API:

- `GET /api/edition`: latest edition. `GET /api/edition/2026-12-02` for a specific day.
- `POST /api/players` `{username}`: sign up. Returns `{id, username, token}`; the app keeps the token in localStorage and sends it as `Authorization: Bearer <token>`. Only the token's SHA-256 is stored.
- `GET /api/players/available?u=name`: is a username free (unique ignoring case).
- `GET /api/me`, `PATCH /api/me` `{username}`: who am I, change username.
- `POST /api/auth/google` `{credential}`: optional Google sign-in (a Google ID token from the Sign in with Google button). Links the current guest to Google, or signs in to the player already linked to that Google account (merging this browser's guest runs into it), or answers `needs-username` for a brand-new Google account (then `POST /api/players` with `{username, credential}`).
- `POST /api/auth/logout`: ends this device's session.
- `GET /api/runs?date=YYYY-MM-DD` (auth): my runs for a day with raw answers, so a new device can restore them.
- `GET /api/history` (auth): every day I've played, plus my daily streak (consecutive editions with at least one run).
- `GET /api/config`: public settings for the app (the Google client ID).
- `POST /api/runs` `{date, mode, answers, end}` (auth): files a run. The Worker replays the raw answers against the stored edition with `shared/game.ts` (the same code the app plays with) to get the streak and points, so clients can't claim scores. First run per player per section per day counts. Only the two newest editions accept runs.
- `GET /api/leaderboard?scope=day|all&board=edition|hot|pulse|spike&sort=points|streak`: top 100 plus your own row (when authed).
- `GET /api/stats/2026-12-02`: how many players reached each streak, per mode.
- `POST /api/admin/build?date=YYYY-MM-DD` with `Authorization: Bearer <ADMIN_TOKEN>`: builds an edition now.

## Scoring

Each right answer is worth 10 to 50 points depending on how hard it was, computed from the edition's own data (see the top of `shared/game.ts`):

- **What's Hot:** obscurity. Where the answer's views fall between the category's most- and least-read entries, on a log scale.
- **Pulse:** closeness. The ratio of the two view counts; near-ties are worth the most.
- **Spike Detective:** decoys. How close the nearest wrong option's peak is to the real one.

Each point value falls into a news tier, shown in the game, the leaderboard legend and shares:
🚨 Breaking 42–50 · 📡 Exclusive 34–41 · 📺 Headline 26–33 · 📻 Bulletin 18–25 · 📰 Brief 10–17.

Shares are spoiler-free (everyone plays the same edition): streak, points, and one ✅ + tier icon + points per right answer, ❌ for the miss. No questions or answers.

The leaderboard ranks by total points (ties broken by streak) or by longest streak (a single run of right answers in a row). Changing the formula changes past scores only for runs filed afterwards, since points are stored when a run is filed.

If the API has no edition yet, the app loads a built-in Dec 2, 2026 sample (`src/lib/sample-edition.json`, its own lazy chunk), so it never shows a blank page.

## Deploy

```bash
npm install
# 1. Put your email in wrangler.jsonc ("CONTACT"). Wikimedia asks API users for contact info.
# 2. Log in and deploy (builds first)
npx wrangler login
npm run deploy
# 3. Create the tables (safe to re-run; only applies new files in migrations/)
npm run db:migrate
# 4. (Optional) Google sign-in: see "Google sign-in" below
# 5. Set the admin token, then build the first edition
npx wrangler secret put ADMIN_TOKEN
SCOOP_URL=https://scoop.<your-subdomain>.workers.dev ADMIN_TOKEN=<token> npm run build-edition
```

After that the cron keeps it fresh daily. Logs are in the Cloudflare dashboard under Workers > scoop > Logs.

## Google sign-in (optional)

Players can always play as a guest. Google sign-in lets them keep their runs and daily streak across devices.

1. In Google Cloud Console > APIs & Services > Credentials, create an **OAuth client ID** of type **Web application**.
2. Under **Authorized JavaScript origins** add your site (e.g. `https://scoop.<your-subdomain>.workers.dev`) and `http://localhost:5173` for dev. No redirect URIs are needed (the button uses a popup).
3. Put the client ID in `wrangler.jsonc` as `GOOGLE_CLIENT_ID` (it's public, not a secret) and deploy. With it empty, the Google button simply doesn't show.

The Worker verifies each Google ID token itself (RS256 signature against Google's published keys, plus issuer, audience and expiry) in `worker/google.ts`. `GOOGLE_JWKS_URL` exists only so local tests can sign tokens with their own key; never set it in production.

## Develop

```bash
npm run db:local     # create/upgrade the tables in the local D1 (re-run after adding a migration)
npm run dev          # Vite dev server with HMR; the Worker API and local D1 run inside it
npm run check        # typecheck app, worker and config
npm run build        # typecheck + production build into dist/
npx esbuild worker/build.ts --bundle --format=esm --outfile=/tmp/build.mjs && node scripts/test-build.mjs   # offline builder test
```

The "Reset today" link for replaying shows in dev, or in production with `?dev` in the URL.

The pre-React single-file version is kept in `legacy/index.html` for reference. Delete it once you no longer need it.

## Notes

- **Subrequests:** a build makes about 40 outside requests, under the free plan's 50 per run.
- **Rate limits:** Wikimedia throttles bursts, so the builder runs requests one at a time and retries once on 429. Players never call Wikimedia; they only read the cached edition from D1.
- **Filtering:** adult pages, non-article pages, lists, and violent events (by title and by Wikidata type) are left out.
- **Categories** come from Wikidata ("instance of" and "occupation"). A category needs at least 6 entries that day to appear in What's Hot.
