# Scoop

A daily news game. Three sections, one run each per day:

- **A. What's Hot**: name something from yesterday's most-read list in a category, 25 seconds per round.
- **B. Pulse**: higher or lower on yesterday's Wikipedia views.
- **C. Spike Detective**: match a month-long views chart to the topic that caused it.

Every right answer turns a page. A miss scores nothing and resets your streak, but the section carries on to the last question.

## How it runs

One Cloudflare Worker (`scoop`) serves both the API and the web app. Vite builds both through `@cloudflare/vite-plugin`.

| Piece | What it does |
| --- | --- |
| `src/` | The web app: React 19, TypeScript, Tailwind v4, TanStack Query (server state) and TanStack Router (file routes in `src/routes/`). Mobile first, installable as a home-screen app. |
| `src/game/` | Game logic. `Game.tsx` runs the edition, `HotGame` / `PulseGame` / `SpikeGame` are the sections, and `pageTurn.tsx` does the page curl. |
| `public/` | Static files copied as-is (icon, manifest). |
| `worker/worker.ts` | API routes and the daily schedule. |
| `worker/build.ts` | Builds an edition from Wikimedia pageviews and Wikidata (the top-1000 list; the Worker's fallback). |
| `scripts/nightly.ts` | The nightly job (GitHub Actions): What's Hot lists from the full day of Wikipedia views, up to 8,000 answers per category. See "Nightly edition" below. |
| `worker/hot.ts` | Judges What's Hot guesses on deep editions (the lists stay on the server) and takes the nightly job's uploads. |
| `shared/types.ts` | Edition and API types, used by both the app and the Worker. |
| D1 `scoop-db` | `editions` (one JSON per day), `hot_keys` (each What's Hot category's match keys, bucketed by first two letters; pruned after a few days), `players` (unique usernames), `runs` (scored runs). Schema lives in `migrations/`. `plays` is the old anonymous results table, no longer written. |
| Schedule | GitHub Actions builds and publishes yesterday's edition around 03:30-04:30 UTC. The Worker's cron (06:15 and 09:15 UTC) builds the smaller top-1000 edition only if the day is still missing. |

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
- `POST /api/runs` `{date, mode, answers}` (auth): files a run, one raw answer per question (`""` for a What's Hot timeout). The Worker replays the raw answers against the stored edition with `shared/game.ts` (the same code the app plays with) to get the longest streak, right count and points, so clients can't claim scores. First run per player per section per day counts. Only the two newest editions accept runs.
- `GET /api/leaderboard?scope=day|all&board=edition|hot|pulse|spike&sort=points|streak`: top 100 plus your own row (when authed).
- `GET /api/stats/2026-12-02`: today's score distributions (20-point bins) per section and for the whole edition, for the overview curve.
- `GET /api/hot/check?date=&cat=&q=`: how a What's Hot guess is judged on a deep edition: `{match: {n, v, rank, exact} | null}`.
- `POST /api/admin/build?date=YYYY-MM-DD` with `Authorization: Bearer <ADMIN_TOKEN>`: builds an edition now (the Worker's smaller version).
- `PUT /api/admin/hot/:date/:cat`, `PUT /api/admin/edition/:date`, `GET /api/admin/edition/:date/exists` (admin): the nightly job's uploads.

## Scoring

Every right answer is worth one of **5, 10, 25, 35 or 50**. A wrong answer (or running out of time) scores 0 and the section carries on to its last question. A perfect section (every question right) adds +2. Sections play in this order: **A What's Hot, B Spike Detective, C Pulse.**

**What's Hot (8 questions): value by share of the category.** The category's #1 is 🔥 **The Scoop**, worth 75. Everything else scores by how far up the category's list it is, as a percentage, so the tiers stay in proportion however long the list is: 🚨 top 0.1% = 50, 📡 top 1% = 35, 📺 top 5% = 25, 📻 top 20% = 10, 📰 anywhere else = 5 (each tier reaches at least one rank further than the last, so short lists have them all). Lists come from the full day of Wikipedia views: up to 8,000 entries in broad categories (actors, musicians, athletes, politicians, movies) and 4,500 in narrower ones (TV, tech, business). Unlimited guesses until the clock runs out; when it does, whatever is in the box is the answer (small typos count). No streaks: each answer stands alone. Best possible run: 8 × 75 + 2 = **602** (`HOT_MAX`).

**Spike Detective (8 questions): name the story, scored by how close you are.** It plays like What's Hot: you see a month of daily views for a mystery story from the day's top list and type the story you think made it (30 seconds). Your answer is matched against every story on the day's list (What's Hot entries with aliases, Pulse topics, spikes) and scored by how near it ranks to the real one: 🚨 the exact story = 50, 📡 within 3 ranks = 35, 📺 within 10 = 25, 📻 within 25 = 10, 📰 within 50 = 5. Further off, not on the list, or out of time scores 0. No streaks, and no repeating an answer. Spike stories are drawn from the day's top 100 (shuffled so their ranks spread out), so the real story and every answer have ranks on the same list. Best: 402.

**Pulse (12 questions): value by streak.** A yes/no game, so it tests staying power. Each right guess is worth its place in the current run of right guesses, and a wrong guess resets it:

| Right in a row | 1st–2nd | 3rd | 4th | 5th–7th | 8th+ |
|---|---|---|---|---|---|
| Value | 📰 5 | 📻 10 | 📺 25 | 📡 35 | 🚨 50 |

12 for 12 is 400 + 2 = **402**, exactly What's Hot's and Spike's best. Pulse is the only section with streaks, so the leaderboard's Streak column and History's longest streak are Pulse streaks. Constants: `TIERS`, `ladderValue`, `spikeScore`, `PERFECT_SECTION` in `shared/game.ts`.

**The site is a newspaper on an editor's desk, and playing happens on the same desk** (scene in `src/game/PlayScene.tsx` + `src/game/Paper.tsx`, run state in `src/game/run.ts`; no route change, so nothing loads between the two). "Let's play" slides the Scoop front page off to the left while a blank paper slides in from the right; the first question prints as its headline. The HUD has the page you're on, the questions on a sticky note (✓ / ✗ per answer) and the score in a cup of coffee. The screen is sized to the visible viewport (it shrinks with the on-screen keyboard), the sheet scales to fit, and the answer controls are docked at the bottom; on wide screens the content stays phone-width-ish (max 720px) on a bigger desk. Each section's paper has `PAPER_PAGES` = 16 pages and the section's best possible score (no bonus) fills all of them, so a page holds 25 points on a full day: 🚨 50 writes two pages, 📺 25 one, 📰 5 a fifth of one. After an answer a pencil writes the story (your answer as its headline) down the page's columns; when a page fills, the sheet turns and it carries on as "continued". A miss snaps the pencil's point and writes nothing. The player taps **Next question** when the writing's done, and the next question typesets onto the page they landed on. Only a perfect section reaches the back page ("Sent to press"). After the last question the paper slides off left and the front page slides back in on that section's overview. Leaving early (×) files what they had. Reduced motion skips the animations.

Sections: **What's Hot 8, Spike Detective 8, Pulse 12** questions, 28 in all (Spike is shorter on a day with fewer clear spikes; the builder checks top stories until it has 8 or reaches the 50-subrequest free-plan limit). A run ends `clear` (all right), `miss` (all answered, some wrong) or `quit` (left early). Getting every question right in all three sections on the same day adds the **🗞️ Front Page bonus (+150)**; it shows on the all-sections leaderboard and in History. Runs store both `streak` (Pulse's longest; 0 elsewhere) and `correct` (total right; migration `0004`).

The end-of-run overview reads like a ratings report: a ticker strip (points, right answers out of the questions, best streak, and "Top X%" rank from `GET /api/stats/:date`), then a trend chart of points per question left to right. Each answer is plotted at its value with its tier icon (a miss is ✕ at zero); tapping one opens the question under the chart with your answer and the possible answers (each with why it was worth what it was, e.g. "#6 on today's list", "7 in a row" or "#8 vs #1 today"; What's Hot also lists the category's top five answers with their rank and value; Pulse: Higher/Lower with the real count; Spike: the real story and your answer with their ranks). A "How points work" legend lists each value with what earns it in that section, plus the streak bonus.

**Newsroom titles.** A day's edition total earns a title on a fixed ladder of shares of the max possible (`EDITION_PAR` = 1,250, a best-case day: about 290 from What's Hot with the top answer in each category, 402 from naming every spike exactly, 402 from 12-for-12 Pulse, plus the 150 bonus), rounded to 50: ☕ Intern 0, ✏️ Stringer 150, 🎙️ Reporter 300, 🌍 Correspondent 500, 📝 Columnist 700, 🖋️ Editor 900, 👑 Editor-in-Chief 1,050.

**Desk titles.** Each section is a desk with its own ladder for that section's points on the day (What's Hot = Trends desk, Spike Detective = Investigations, Pulse = Data): ☕ Intern 0, 🎙️ Reporter 60, 📝 Senior Reporter 140, 🖋️ Deputy Editor 220, 👑 *Desk* Editor 300 (e.g. Investigations Editor). Shown as a notched bar under each section tab and on the filed section. It shows under the section tabs (live as you play), in the edition share, in history, and on the all-sections leaderboard (from each player's best day in scope).

Shares are spoiler-free (everyone plays the same edition): right answers, best streak, points, and one mark per question, `icon·points` when right (e.g. `🚨·50`) and ❌ when wrong. No questions or answers.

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

After that the nightly job (below) publishes each day, with the Worker's cron as a fallback. Logs are in the Cloudflare dashboard under Workers > scoop > Logs.

## Nightly edition

`.github/workflows/nightly.yml` runs `npm run nightly -- --upload` at 03:30 UTC:

1. Downloads yesterday's `pageview_complete` dump from Wikimedia (every English Wikipedia article's views, about 520 MB, published about 3 hours after midnight UTC; the job waits for it).
2. Maps the 250,000 most-viewed titles to Wikidata items and sorts them into categories. Titles and items are cached between runs (GitHub Actions cache), so only new ones are looked up. The first run takes about 40 minutes at Wikimedia's 200 requests/minute limit; later runs a few minutes.
3. Ranks each category, keeps up to 8,000 (broad) or 4,500 (narrow) entries, uploads each category's match keys, then the edition (Pulse, Spike and the day list still come from `worker/build.ts`).

It never replaces an edition that's already published unless run with `--force` (Actions > Nightly edition > Run workflow). Run it locally without `--upload` to see the report and the files in `.cache/out/`.

Repository secrets: `SCOOP_URL`, `ADMIN_TOKEN` (same as the Worker's), `CONTACT` (an email or URL for the Wikimedia User-Agent).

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

## Ads

Ads are Google AdSense banners (320×100) on the results screen and the leaderboard, plus on desktop one ad on each side of the paper
(300×600 on wide screens, 160×600 on narrower ones). Nothing shows while a question is live.
They're off until AdSense is set up:

1. Put the site on its own domain (AdSense won't approve `*.workers.dev`) and apply at adsense.google.com.
2. In AdSense, create three display ad units: two fixed 320×100 (results, board) and one responsive for the side rails.
3. Fill `ADSENSE_CLIENT` (`ca-pub-…`), `ADSENSE_SLOT_RESULTS`, `ADSENSE_SLOT_BOARD` and `ADSENSE_SLOT_RAIL` in `wrangler.jsonc`, then deploy.
   The Worker then serves `/ads.txt` from the publisher id.
4. In AdSense, Privacy & messaging: turn on the consent message for the EEA, UK and Switzerland. Google's ad script shows it; no code needed.

The privacy policy is at `/privacy` (linked from the page footer and Account).
