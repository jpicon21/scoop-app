# Scoop

A daily news game. Two sections, one run each per day:

- **A. What's Hot**: name something from yesterday's most-read list in a category, 25 seconds per round.
- **B. Pulse**: higher or lower on yesterday's Wikipedia views.

Spike Watch (name the story behind a month-long views chart) was a third section until Dec 5, 2026. It was retired so the two that remain get more variety; its runs stay in the database (`runs.mode = 'spike'`) but count nowhere: not on the leaderboard, in totals, History, streaks or stats. Editions still carry an empty `spike: []`, so an app left open from before can load them.

Each answer is written up on the paper as a story and stamped with its points. A miss scores nothing, but the section carries on to the last question.

## How it runs

One Cloudflare Worker (`scoop`) serves both the API and the web app. Vite builds both through `@cloudflare/vite-plugin`.

| Piece | What it does |
| --- | --- |
| `src/` | The web app: React 19, TypeScript, Tailwind v4, TanStack Query (server state) and TanStack Router (file routes in `src/routes/`). Mobile first, installable as a home-screen app. |
| `src/routes/` | Pages: `/` (today's edition), `/leaderboard`, `/account` (byline, sign-in and history), `/friend/$code` (a friend link), `/privacy`. `/history` and `/settings` redirect to `/account`. |
| `src/game/` | Game logic. `Game.tsx` runs the edition, `HotGame` / `PulseGame` are the sections, `PlayScene` + `Paper` the play screen (with its pieces in `Hud.tsx` and `Dock.tsx`), `Filed` a finished section's review, and `pageTurn.tsx` the page curl. |
| `src/lib/hotCheck.ts` | Asks the Worker how a What's Hot guess is judged (deep editions), with a per-edition cache; and fetches a category's whole list for searching (`useHotList`). |
| `src/components/AdSlot.tsx`, `SideAds.tsx` | AdSense slots (off until configured; see "Ads"). |
| `public/` | Static files copied as-is (icon, manifest). |
| `worker/worker.ts` | API routes and the daily schedule. |
| `worker/build.ts` | Builds an edition from Wikimedia pageviews and Wikidata (the top-1000 list; the Worker's fallback). |
| `scripts/nightly.ts` | The nightly job (GitHub Actions): What's Hot lists from the full day of Wikipedia views, up to 8,000 answers per category. See "Nightly edition" below. |
| `scripts/news.ts` | What the news covered, for the nightly job's in-the-news questions: counts how many of the day's news articles named each person and organization (GDELT), and matches the names to Wikipedia items. |
| `scripts/trends.ts`, `scripts/sources.ts`, `scripts/anilist.ts` | Second sources: what's trending on AniList (anime and manga), Steam (games), Open Library (books) and ListenBrainz (music, albums) raises those answers' scores. Views stay the base. |
| `worker/twitch.ts`, `scripts/twitch.ts` | Twitch, for "Name a Twitch streamer": the Worker notes the top 1,000 live channels every hour, and the nightly job adds the day up by hours watched. |
| `scripts/claude-pass.ts` | The nightly job's Claude pass: sorts titles Wikidata couldn't place, and adds nicknames for top answers. `scripts/claude-check.ts` is a quick check of it. |
| `scripts/og-image.mts` | Draws the link preview cards (1200×630) in the site's fonts and colors: `public/og.png`, the site's (the masthead, a dateline bar, a one-line blurb and the two games), and `public/og-friend.png`, a friend link's. `index.html`'s `og:` tags point iMessage, Slack, X and others to it. Run it again after changing the design (`npx tsx scripts/og-image.mts`; it uses the installed Chrome, like the e2e tests). |
| `scripts/rescore.ts` | After a scoring change: replays every stored run with the current rules and updates the scores that differ (`npx tsx scripts/rescore.ts --remote` to see them, then `--apply`; run it once the new rules are deployed). Devices that already filed a run replay it when the server's score differs. |
| `worker/players.ts`, `worker/pin.ts`, `worker/google.ts` | Players and sign-in: sign-up, sessions, renames, Google sign-in and PINs (see "Signing in on other devices"). |
| `worker/hot.ts` | Judges What's Hot guesses on deep editions, sends a category's whole list for the app to search, and takes the nightly job's uploads. |
| `shared/game.ts`, `shared/types.ts` | Scoring and replay (run by the app while you play and by the Worker to score a filed run), and the edition and API types. |
| `worker/http.ts`, `worker/memo.ts` | Shared Worker helpers: JSON responses, the admin check, per-IP rate limits; and the in-memory cache for popular database reads. |
| `tests/`, `e2e/` | Unit tests (Vitest: scoring, replay, matching, the edition builder; `tests/worker/`: the cache, the rate limits and PINs; `tests/app/`: share text) and browser tests (Playwright: a new player files a section and makes the leaderboard on a fresh database; the practice paper when the edition can't load; a byline signed into with its PIN from a browser with nothing saved). |
| `.github/workflows/` | `checks.yml` on every pull request, `deploy.yml` on every push to main, `nightly.yml` for the daily edition. |
| D1 `scoop-db` | `editions` (one JSON per day), `hot_keys` (each What's Hot category's match keys, bucketed by first two letters; pruned after a few days), `players` (unique usernames, optional Google link and PIN), `sessions` (one per signed-in device), `runs` (scored runs), `friends` (who each player added). Schema lives in `migrations/`. |
| Schedule | **The day switches at exactly 3:15 AM Eastern** (12:15 AM Pacific), for everyone at once, however early the edition was built (`shared/day.ts`): the Worker serves, takes runs for and answers What's Hot checks on only the editions that are out (`releasedDate`), browsers never cache the newest past the switch, an open page fetches the new day then, and the footer shows the switch in the player's own time ("Resets 12:15 AM"). The edition must be built before then, **with full data**. GitHub Actions builds and publishes yesterday's edition (UTC) from the full day of views; Wikimedia's day file is out about 03:00 UTC, and the job is scheduled at 03:30, 04:10, 04:50 and 05:35 UTC (GitHub's schedule is best-effort; each run after the day is out stops at once). The Worker's cron, which Cloudflare runs every hour at :15, is the guarantee: from 03:15 UTC until 1:15 AM Eastern it starts the nightly job through GitHub's API whenever the day is missing and no run is going (`worker/nightly.ts`, needs the `NIGHTLY_DISPATCH_TOKEN` secret). At 2:15 AM Eastern, as a last resort, it builds the smaller top-1000 edition (again at 3:15 if that failed); a full run finishing after that replaces it only if nobody has played it yet. Every hour it also notes the channels live on Twitch. |

API:

- `GET /api/edition`: latest edition. `GET /api/edition/2026-12-02` for a specific day.
- `POST /api/players` `{username, pin?}`: sign up, optionally with a sign-in PIN. Returns `{id, username, email, pin, token}`; the app keeps the token in localStorage and sends it as `Authorization: Bearer <token>`. Only the token's SHA-256 is stored.
- `GET /api/players/available?u=name`: is a username free (unique ignoring case).
- `GET /api/me`, `PATCH /api/me` `{username}`: who am I, change username.
- `POST /api/auth/google` `{credential}`: optional Google sign-in (a Google ID token from the Sign in with Google button). Links the current guest to Google, or signs in to the player already linked to that Google account (merging this browser's guest runs into it), or answers `needs-username` for a brand-new Google account (then `POST /api/players` with `{username, credential}`).
- `POST /api/auth/pin` `{username, pin}`: sign in on this device with a byline and its PIN. Returns `{player, token, merged}`; a plain guest on this device is merged in, as with Google. Wrong PINs lock it (see "Signing in on other devices").
- `PUT /api/me/pin` `{pin}`, `DELETE /api/me/pin` (auth): set, change or remove my PIN.
- `GET /api/friends` (auth): my friends' usernames and my friend code. `GET /api/friends/invite/:code`: whose friend link a code is. `POST /api/friends` `{code}` (auth): open a friend link, which makes its owner and me friends both ways. `DELETE /api/friends/:username` (auth): remove a friend, both ways. See "Friends".
- `POST /api/auth/logout`: ends this device's session.
- `GET /api/runs?date=YYYY-MM-DD` (auth): my runs for a day with raw answers, so a new device can restore them.
- `GET /api/history` (auth): every day I've played, plus my daily streak (consecutive editions with at least one run).
- `GET /api/config`: public settings for the app: `{googleClientId, pins, ads, contact}` (`pins` is false until `PIN_PEPPER` is set; `ads` is null until AdSense is set up).
- `POST /api/runs` `{date, mode, answers}` (auth): files a run, one raw answer per question (`""` for a What's Hot timeout). The Worker replays the raw answers against the stored edition with `shared/game.ts` (the same code the app plays with) to get the longest streak, right count and points, so clients can't claim scores. First run per player per section per day counts. Only the two newest editions accept runs. The app keeps each run in a local outbox (`scoop:outbox`) until the Worker has it, and sends any still there on the next visit; runs played without a byline wait there until one is created or signed into (see "Playing without a byline"). A run the Worker turns away (400/401/404) leaves the outbox, while a network failure, 429 or 5xx stays for next time.
- `GET /api/leaderboard?board=edition|hot|pulse&sort=points|streak&who=all|friends[&date=YYYY-MM-DD]`: one day's board (default: the newest edition), top 100 plus your own row (when authed). Each row carries the player's two section scores and ranks.
- `POST /api/runs/anon` `{date, mode, answers, aid}` (no auth): a section filed without a byline, scored the same way and kept in `anon_runs` (migration `0010`) only for the day's stats, never the leaderboard. `aid` is a random id the browser makes per edition day (`scoop:aid`), one run per section per id. When that player later makes a byline, the outbox files the same runs to `POST /api/runs` with their `aid`, which deletes the anonymous copies so nobody is counted twice.
- `npx tsx scripts/stats.ts [--days 30] [--local]`: who played and how they did per day, read from D1: players (bylines and anonymous), how many played both sections, each section's average and the average total.
- `GET /api/stats/2026-12-02`: today's score distributions (20-point bins) per section and for the whole edition, for the overview curve. Counts everyone who played: bylines' runs and anonymous ones (each anonymous id's day as one player).
- `GET /api/hot/check?date=&cat=&q=`: how a What's Hot guess is judged on a deep edition: `{match: {n, v, rank, exact} | null}`.
- `GET /api/hot/list?date=&cat=`: a deep edition's whole category, for the app to search: the key buckets as stored, `[[[key, rank, name, views], ...], ...]` (`listFromBuckets` rebuilds the ranked list). 0.3 to 1.3 MB before compression (a few hundred KB over the wire); joined without parsing, cached in the Worker's memory, and cacheable for an hour.
- `POST /api/admin/build?date=YYYY-MM-DD` with `Authorization: Bearer <ADMIN_TOKEN>`: builds an edition now (the Worker's smaller version).
- `PUT /api/admin/hot/:date/:cat`, `PUT /api/admin/edition/:date`, `GET /api/admin/edition/:date/exists` (admin): the nightly job's uploads.
- `GET /ads.txt`: generated from `ADSENSE_CLIENT` (404 while it's empty).

Every `/api/` route except admin is rate limited per IP (`ratelimits` in `wrangler.jsonc`, checked in `worker/http.ts`): sign-ups, renames and sign-ins (Google, PIN) 30 a minute, other writes 60, reads 600. Over the limit is a 429 with `Retry-After: 60`. The limits are approximate (counted per Cloudflare location) and well above what one player does.

The Worker keeps the reads every player shares in memory for a short while (`worker/memo.ts`, per Worker instance): an edition 1 minute (newest) or 5 minutes (a given day), What's Hot answer buckets 10 minutes, the open editions and the newest date 1 minute, a leaderboard's top 100 and a day's stats 15 seconds. Your own leaderboard row is always read fresh. Concurrent misses share one D1 read, and an upload clears that edition's entries.

## Scoring

Every right answer is worth one of **10, 25, 35, 50 or 75**. 📣 **The Scoop** (75) is the best answer in each section: What's Hot's #1 in the category, Pulse's 8th right in a row and on. A wrong answer (or running out of time) scores 0 and the section carries on to its last question. Sections have no bonus of their own; every question right in both on the same day adds 🗞️ +150 (`PERFECT_BONUS`). Sections play in this order: **A 🔥 What's Hot, B 💓 Pulse**; each section's icon shows beside its name (`MODES` in `src/game/modes.ts`).

**What's Hot (8 questions): value by share of the category.** The category's #1 is 📣 **The Scoop**, worth 75. Everything else scores by how far up the category's list it is, as a percentage, so the tiers stay in proportion however long the list is: 🚨 top 0.1% = 50, 📡 top 1% = 35, 📺 top 20% = 25, 📻 anywhere else on the list = 10 (on an 8,000-entry list: #2–8, #9–80, #81–1,600, the rest). Any right answer is worth at least 10. The aim is 28 to 32 points a question, with 35 and 25 the usual answers: replaying Dec 3's real runs under these tiers gives 31 a question, with 25 the most common score, then 35 (each tier reaches at least one rank further than the last, so short lists have them all). Lists come from the full day of Wikipedia views: up to 8,000 entries in broad categories (actors, musicians, athletes, politicians, movies) and 4,500 in narrower ones. Unlimited guesses until the clock runs out; when it does, whatever is in the box is the answer (small typos count). No streaks: each answer stands alone. Best possible run: 8 × 75 = **600** (`HOT_MAX`).

**What's Hot categories rotate.** There are 35 categories (`shared/categories.ts`), plus 5 in the news and 3 seasonal ones, and each day asks 8 of them, so the section isn't the same thing every day (`pickCategories`, in the nightly job). People: actors, comedians, film and TV directors, TV hosts and journalists, YouTubers and streamers, models and reality stars, musicians, athletes (and, inside that, soccer, American football, basketball, baseball and combat sports), politicians, royals, business leaders, authors. Works: movies, TV shows, anime and manga, video games, songs, albums, books, fictional characters. Things: companies, apps and websites, cars, sports teams, countries, cities, animals. And **Twitch streamers**, the one not from Wikipedia: the channels live on Twitch yesterday, any language, ranked by hours watched (see "Nightly edition"); a day asks it or YouTubers and streamers, not both. Bands are part of music, and the five sports are part of athletes: a family, of which a day asks at most one. A day's 8, at most one per family, in this order:

1. **The season.** A seasonal category in its window, every other day: **Christmas** (movies, songs, carols, characters, traditions; Nov 25 to Dec 26), **horror** (October) and **romance** (Feb 1 to 14). An item joins one by its Wikidata types, genres or main subject (Christmas film, Christmas music, Christmas carol, horror film, romantic comedy, ...) and keeps its own category too: Home Alone is a movie and a Christmas one. It needs 800 entries, like any question.
2. **In the news.** 2 a day (`NEWS_PER_DAY`), the ones asked longest ago: a person in the news, a politician, an athlete or coach, a celebrity, a company or business leader. Their lists rank answers by how many of the day's English-language news stories named them (GDELT, see "Nightly edition"), ties by Wikipedia views, so a politician who was in 2,000 stories beats one who was in 20, however many people read about either. The politician, athlete and business ones keep out the categories with the same answers ranked by views (a day with "a politician in the news" doesn't also ask "Name a politician"), and "a person in the news" keeps out the politician, athlete and celebrity ones. Each needs 800 entries too; on Dec 3, about 11,000 people and 1,300 companies and business leaders were named in a story and found among the day's Wikipedia items.
3. **What's surging.** Up to 2 categories surging that day, biggest first, unless asked the day before. A category's heat is its top 10 answers' views; it surges at 1.6× its median over the days before (needs 5 days of history; the nightly cache keeps 28). A final, an awards night or a death does it: the day after the Super Bowl asks football. The report shows each category's heat.
4. **The rotation.** The rest are the categories asked longest ago (checked against the last 7 editions; ones never asked go first), ties in an order shuffled by the date, and only ones with at least 800 entries that day: fewer possible answers isn't much fun, and the tiers (shares of the list) get coarse (`MIN_LIST`).

**Fresh answers, day to day.** A category whose top 3 answers include one of the last 2 days' top 3 answers (in any category asked) waits (`repeatsOf`, `REPEAT_TOP`, `REPEAT_DAYS`): it's skipped in 1 to 3 and goes after the others in the rotation, so it's asked only when there aren't 8 others. On Dec 4 that would have held back 6 of the 8 (Jensen Huang, the #2 business leader on Dec 3, was #2 in the news; GTA VI, Pride and Prejudice, Shakira Caine and Paul McGrath were Dec 3 top answers too). The report marks the categories that repeat and the log lists the ones that waited.

Only those 8 lists are uploaded. A category comes back about every 4 days, and each sport about every 5 (they share a family); one under 800 that day sits out. With the nightly pool at 1,000,000 articles, every category clears 800 on a normal day (a Dec 3 sample put the smallest at about 1,400: comedians, anime, apps; Christmas at 1,300) except YouTubers and streamers, which hover around 700 and are asked when they reach it. The same table gives Pulse its topic tags and Claude its sorting instructions. Older editions keep their categories (the retired "tech" and "business" ones included).

**Each question says what counts.** Questions are short and the same shape ("Name a song"), with a line under them in play saying what counts and what doesn't ("The song itself, not who sings it. New or old.") and how it's ranked: the more people read about it yesterday, or for the in-the-news ones, the more news stories named them yesterday (`help` in the table, `HOT_HELP`). Outside the in-the-news categories, any answer people read about counts, new or old. A category keeps its old wordings (`was`), so reviews of runs asked under them still find their list (`categoryOfQuestion`).

**Typos (What's Hot).** Enter files only an exact answer: a name or one of its aliases, ignoring case, accents, spaces and punctuation. A small typo of an answer (1 letter off, or 2 for 9+ letters; `typoOf`) isn't filed:
- **"Did you mean":** when it's at least 80% right, the answer is filled into the box with `Did you mean "…"?` above it, and Enter files it. 80% right means 1 − letter edits ÷ the longer length, on the normalized text, measured against the name or alias it's a typo of (`likeness`, `suggests`, `SUGGEST_AT`). So one wrong letter is corrected on a name of 5+ letters ("Zendya", 86%) and two on 10+ ("Leonrdo DiCapro", 88%). Almost every typo the game recognizes qualifies; the exception is two wrong letters in a 9-letter name (78%).
- **Part of a longer name:** "Did you mean" too when what's typed is inside an answer's name or alias ("uk championship" or "uk champion" for "2026 UK Championship"; `partOf`). It needs 5+ letters, and from 8 letters it forgives typos inside the part as long as it's 80% right ("uk champoinship"; `editsWithin`). With several answers to choose from: the fewest typos, then the name it covers most of, then the best-ranked or most-read. It looks through the category's whole list (older editions ship it; deep editions fetch it from `/api/hot/list` as the question comes up, a few hundred KB once per category, and use the top 50 until it's in). Matching runs on the phone: a plain "includes" over the 10,000 to 30,000 keys of a big category takes a few milliseconds, and a typo-forgiving pass skips keys that can't be close (each typo spoils at most 2 of the guess's letter pairs) before counting edits. It only suggests: part of a name is never filed, and doesn't count when time runs out.
- **Otherwise:** a nudge ("looks misspelled") and the word stays for them to fix.
- **When time runs out:** any small typo in the box still counts.
- **On deep editions** the server judges the guess (`/api/hot/check`) and returns the key a typo matched (`k`). It isn't kept with a filed run. The server's typo check reads one bucket (the guess's first two letters), so a typo in the first two letters ("Qamayana") is found in the app's copy of the whole list instead.

**Pulse (10 questions): value by streak.** A yes/no game, so it tests staying power. Each right guess is worth its place in the current run of right guesses, and a wrong guess resets it:

| Right in a row | 1st | 2nd–3rd | 4th–5th | 6th–7th | 8th+ |
|---|---|---|---|---|---|
| Value | 📻 10 | 📺 25 | 📡 35 | 🚨 50 | 📣 75 |

10 for 10 is **455** (`ladderMax`). Pulse is the only section with streaks, so the leaderboard's Streak column and History's longest streak are Pulse streaks. Constants: `TIERS`, `ladderValue`, `PERFECT_BONUS` in `shared/game.ts`.

Each section opens on its intro (`src/game/Intro.tsx`): two or three lines of rules, a **See an example** button, and the Scoring legend. The example is a pop-up (`src/game/Example.tsx`) that walks one question through in three steps (the question, your answer, the score) with the play screen's own pieces, under an × to close it and over a pinned **Let's play**. It uses well-known topics with made-up numbers, so it gives nothing of today's edition away, and the points come from the real rules.

**The site is a newspaper on an editor's desk, and playing happens on the same desk** (`src/game/PlayScene.tsx` + `src/game/Paper.tsx`, run state in `src/game/run.ts`; no route change, so nothing loads between the two). "Let's play" slides the front page away and a blank paper slides in; each question is a fresh page with the question as its headline. The HUD has a leave button, progress on a sticky note and the score in a coffee cup (Pulse: the streak in the cup and a green ✓ or red ✗ per question on the note). The screen is sized to the visible viewport (it shrinks with the on-screen keyboard), the sheet scales to fit, and the answer controls float at the bottom in white on the desk (`Dock.tsx`: Pulse's Higher is black, Lower red, and neither changes color on hover). When you answer, your answer becomes the headline and a stamp slams down with the points and tier. In What's Hot a pencil first scribbles copy under it (as much as the answer is worth: a 50 fills the column, a 10 is a line or two; The Scoop gets its own stamp), and a miss snaps the pencil and stamps a 0. Pulse has no copy: the stamp lands straight over the page, with the streak on it (`Streak ×3`). **Next question** turns the page. A perfect section gets a celebration. After the last question the paper goes off and the front page comes back on that section's review. Leaving early (×) files what you had. Reduced motion skips the animations.

Sections: **What's Hot 8, Pulse 10** questions, 18 in all (`CAPS`). A run ends `clear` (all right), `miss` (all answered, some wrong) or `quit` (left early). Getting every question right in both sections on the same day adds the **🗞️ Front Page bonus (+150)**; it shows on the all-sections leaderboard and in History. Runs store both `streak` (Pulse's longest; 0 elsewhere) and `correct` (total right; migration `0004`).

A filed section's review (`src/game/Filed.tsx`) opens with your score for the section in red (its share button at the right), then two tabs; those stay put, and everything under them scrolls. **Chart**: where today's players landed, as a curve with you marked and your rank as "Top N%" (from `GET /api/stats/:date`; it shows once at least 2 players have filed), over a trend chart of your points per question. **Questions**: a card per question with your answer and every answer that would have counted, each with why it's worth what it is (What's Hot: every answer in the category, thousands on a deep edition, with its rank and value, yours marked where it ranks, and a small search box to find where any answer ranks; only the rows in view are drawn, so the whole list scrolls (`AnswerSearch`); Pulse: Higher/Lower with the real counts)). A card's list is drawn only while it's open. Under both, the section's **Levels** (its levels with their point ranges, yours in red) and **Scoring** keys (`LevelKey` and `ScoringKey`, both built on `KeyTable` in `src/components/Overview.tsx`). Both keys are always open, in small print (11.5px). The question cards run one after another in the scrolling part, through all of them to the keys (no box of their own to scroll inside). Without a byline, a line under the tabs links to creating one. The search box's type is under 16px, which would make iPhones zoom in on it, so `src/main.tsx` adds `maximum-scale=1` to the viewport on iOS only (iOS still lets people pinch to zoom). Above the section tabs, the day's tally (points, right answers, rank, sections played); before anything is played, a welcome.

**Newsroom titles.** A day's edition total earns a title on a fixed ladder of shares of a perfect day (`EDITION_PAR` = 600 + 455 + 150 = 1,205), rounded to 50: ☕ Intern 0, ✏️ Stringer 100, 🎙️ Reporter 300, 🌍 Correspondent 500, 📝 Columnist 650, 🖋️ Editor 850, 👑 Editor-in-Chief 1,000.

**Levels.** Each section has its own levels for that section's points on the day (`deskLadder`): the surname of a fictional newsperson and their job, the job in italics (credited on the privacy page, not in the game). Each section sets its own points for a full day (`LEVELS`): 📸 **Olsen** – *Intern*, 👠 **Bradshaw** – *Columnist*, 🐢 **O'Neil** – *Reporter*, 📺 **Burgundy** – *Anchor*, 🕷️ **Jameson** – *Editor-in-Chief*. A day with fewer Pulse pairs starts each level at the same share of that day's perfect score. On a full day:

| Section | 📸 *Intern* | 👠 *Columnist* | 🐢 *Reporter* | 📺 *Anchor* | 🕷️ *Editor-in-Chief* |
|---|---|---|---|---|---|
| What's Hot | 0–150 | 151–250 | 251–350 | 351–499 | 500–600 |
| Pulse | 0–50 | 51–150 | 151–250 | 251–349 | 350–455 |

Shown as a notched bar under each section tab (live as you play) with today's level and its job title under it, in the review's Levels key, and on the leaderboard.

Shares are spoiler-free (everyone plays the same edition): right answers, best streak, points, and one mark per question, `icon·points` when right (e.g. `🚨·50`) and ❌ when wrong. No questions or answers.

The leaderboard (Top Bylines) is today's only: you have to play today to be on it. It ranks by total points (ties broken by streak) or by longest Pulse streak, for both sections together or one at a time. Beside each name are the icons of the sections that player filed today (🔥 · 💓), with a soft shadow behind them (`.emoji-shadow`) so light ones stand out on the paper. Under each name, a bar whose full length is the top player's score or streak, filled in each section's color (What's Hot orange, Pulse pink; one section's color on its own board; Pulse pink by streak), and all green for a perfect edition. The Total square shows the same, like the sections' squares: the total (with any +150) and its rank among everyone who filed today, on every board (`LeaderRow.total`), then the title and how many right. On the all-sections board, under the bar, the player's newsroom title for the day's total (`RANKS`, e.g. ✏️ Stringer, up to 👑 Editor-in-Chief at 1,000). A perfect edition (every question right in both) also shows 🗞️ after their section icons, with a green glow (`.emoji-perfect`). The sort in use is in bold; Points and Streak are right-aligned in columns wide enough to keep a gap. The masthead's "Vol. I, No." counts editions from the first (Dec 3's), so it changes with the edition at 3:15 AM Eastern, not at midnight. Changing the formula changes past scores only for runs filed afterwards, since points are stored when a run is filed.

**Friends** (`worker/friends.ts`, `src/components/Friends.tsx`, `src/routes/friend.$code.tsx`, table `friends`, migration `0011`). Friends are made by link only. Every player has a friend link, `/friend/<code>` (`players.friend_code`, 16 random hex characters, made the first time they look at it), shown on the Account page with a Share button. When someone opens it signed in, the two are friends at once, both ways (a row each way): sending the link is one yes and opening it the other, so there's no request to accept, and knowing a username isn't enough to add anyone. Someone without a byline creates one on that page first and is then friends. Opening your own link just says to send it on. Shared in a message, the link's preview says who's asking: the Worker serves `/friend/<code>` with the page's `og:` tags rewritten (`friendPage`: "@name wants to be friends on The Daily Scoop", over the friend card `public/og-friend.png`), since preview bots don't run the app. Either side can remove the other on the Account page, which removes both ways. Up to 100 each. Friends are kept by player id, so a rename doesn't break them, and signing a guest into an account moves the guest's friends over. On Top Bylines, your day's squares are What's Hot and Pulse on top, Total bottom left and **Friends** bottom right: your rank among you and your friends who filed today, by the day's total (`LeaderboardResponse.friends`, on every board). Tapping it lists just that group (`who=friends`), sorted by points or streak like the main board; each row's rank is among the group, while the ranks inside an opened row stay among everyone. An opened row has no Friends square (the total runs across).

If the edition can't be loaded (none published yet, or the request still fails after three tries), the app shows a **practice paper**: the built-in Dec 2, 2026 sample (`src/lib/sample-edition.json`, its own lazy chunk), marked as practice with a notice and a "Try again" button, and its runs aren't filed. So it never shows a blank page. The same sample is the browser tests' edition.

## Deploy

Merging to main deploys the site (`.github/workflows/deploy.yml`): the same checks as a pull request, then any new database migrations, then a fresh build of the Worker and app. It needs two repository secrets:

- `CLOUDFLARE_API_TOKEN`: Cloudflare dashboard > My Profile > API Tokens > Create Token > "Edit Cloudflare Workers" template, add **Account > D1 > Edit**, and limit it to your account.
- `CLOUDFLARE_ACCOUNT_ID`: on the Workers & Pages overview page.

Without them the deploy job is skipped with a warning. Docs-only and nightly-script changes don't deploy.

Optional: `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET`, a Twitch app's (dev.twitch.tv > Console > Register Your Application). The deploy copies them into the Worker's secrets (`wrangler secret bulk`) for its hourly Twitch snapshot. Without them there are no snapshots and no Twitch question.

**Domain.** The site is `https://dailyscoop.app`, a domain in the same Cloudflare account. `routes` in `wrangler.jsonc` attach it and `www.dailyscoop.app` to the Worker as Custom Domains: deploying creates their DNS records and HTTPS certificates. The domain mustn't have its own DNS records or redirect rules for those two names, or the deploy can't attach them. `SITE_URL` is the address pages belong on: the Worker sends pages opened on `www.` or the old `scoop.imortle-inc.workers.dev` address there with a 301 (`canonicalRedirect` in `worker/http.ts`), while `/api/` answers on every address. To do that the Worker runs before every request except the hashed build files (`run_worker_first` in `wrangler.jsonc`).

First-time setup, or deploying by hand:

```bash
npm install
# 1. Put your email in wrangler.jsonc ("CONTACT"). Wikimedia asks API users for contact info.
# 2. Log in and deploy. Always deploy with `npm run deploy`: it builds first. A bare `npx wrangler deploy`
#    uploads whatever is already in dist/, which may be an old build.
npx wrangler login
npm run deploy
# 3. Create the tables (safe to re-run; only applies new files in migrations/)
npm run db:migrate
# 4. Signing in on other devices: the PIN key, and (optional) Google. See "Signing in on other devices" below.
openssl rand -hex 32 | npx wrangler secret put PIN_PEPPER
# 5. Set the admin token, then build the first edition
npx wrangler secret put ADMIN_TOKEN
SCOOP_URL=https://dailyscoop.app ADMIN_TOKEN=<token> npm run build-edition
```

After that the nightly job (below) publishes each day, with the Worker's cron as a fallback. Logs are in the Cloudflare dashboard under Workers > scoop > Logs.

## Nightly edition

`.github/workflows/nightly.yml` runs `npm run nightly -- --upload --wait 120` at 03:30 UTC:

1. Downloads yesterday's `pageview_complete` dump from Wikimedia (every Wikipedia article's views for the day, about 520 MB, published about 3 hours after midnight UTC; the job waits up to 120 minutes for it, and resumes a broken download).
2. Maps the 1,000,000 most-viewed English Wikipedia titles (down to about 17 views that day) to Wikidata items and sorts them into categories. Titles and items are cached between runs (GitHub Actions cache, `.cache/entities.json.gz`), so only new ones are looked up. When 20,000 or more titles are new (an empty cache, a bigger pool), they come from English Wikipedia's database dumps first (`scripts/wikidump.ts`: `page_props` gives each page's Wikidata item and `redirect` each redirect's target, about 680 MB together, published twice a month), matched by the page ids in the day's pageview dump: a few minutes for any number, instead of 125 titles a second through the API. Pages newer than the dumps go to the API. Titles that haven't been among the candidates for 60 days are forgotten (with items no title points to), so the cache stays about the same size; each item's category is re-checked after 120 to 150 days, spread so it's a slice a night. A night does at most 400,000 lookups of each kind (titles through the API, items, labels; `LOOKUPS_PER_NIGHT`, about 5 minutes of items at normal speed) and stops in time for the release, most-read first, and leaves the rest for the next nights: an empty cache, a bigger pool or a rules change fills over a few nights, and the lists are a bit short meanwhile. A normal night only looks up what's new. Bump `RULES_VERSION` in `scripts/nightly.ts` after changing the category rules (`shared/categories.ts`, `classify` in `worker/build.ts`), so every cached item is sorted again (over a few nights, most-read first).

   **Seasonal categories** (Christmas, horror, romance) come from one small query per tag (`SEASON_TAGS`: Christmas film, horror film, Halloween as a main subject...), by type, genre or main subject, people aside, refreshed weekly (`refreshSeasonTags`). They're not asked about in each item's query: on Dec 4 that made each query heavy enough for the query service to slow the job to 3 minutes per 10,000 items, from 8 seconds.

   **Time limit:** the edition goes live at 3:15 AM Eastern. Before then, the nightly's own publish stops lookups 40 minutes ahead of it and waits on the Claude batch until 12 minutes ahead, so the build and the upload always fit. What's left waits for the next night. Manual runs that don't publish, or run with force, have no limit.

   **How an item is sorted** (`classify`): anything but a person by its first Wikidata type ("instance of") that has a category. A person by occupation, but people often have several (actor and singer, politician and writer, director and actor), and Wikidata doesn't say which they're known for, so their English description decides: of the categories their occupations fit, the one it names first ("American actress and singer" is an actor, "American singer and actress" a musician; each category's `words`). Some occupations are weak (writer, model, presenter, investor, aristocrat): listed on lots of people known for something else, they only count when the description names them or nothing else fits. A description that names none of them ("German-born theoretical physicist", listed as a writer) means the person is known for something else, so they're left for Claude to sort. On a 50,000-item sample, 93% of people with an occupation in a category were placed by their description.
3. **In the news** (`scripts/news.ts`): the day's 96 files of GDELT's Global Knowledge Graph (one every 15 minutes, about 4 MB each, 400 MB a day; no key). Each lists the quarter hour's English-language news articles worldwide (about 115,000 a day) with the people and organizations each names. The job counts the articles naming each one (an article once, however often it names them), and matches the names to the day's Wikipedia items by label and alias (people only on names of 2+ words, so a lone "Jordan" doesn't land on the wrong one; a name two items share goes to the more-read; word breaks count, so "White House" isn't the band Whitehouse). The person, politician, athlete and celebrity lists take people only: a band is part of music, but not a person in the news. The counts rank the in-the-news categories. Under half the day's files, or GDELT down, and the day asks other categories. Plain User-Agent. The report shows the counts.
4. **Twitch** (`scripts/twitch.ts`): every hour, the Worker's cron (`worker/twitch.ts`) notes the 1,000 channels live on Twitch with the most viewers (Helix `streams`, 10 pages, with an app token kept in D1) into `twitch_snaps` (migration `0009`, kept 4 days). The nightly job reads the day's (`GET /api/admin/twitch/:date`, admin token) and adds each channel's viewers over the hours, which comes to about the hours people watched it (scaled up for hours missed; it needs 12 of the 24). A channel is named as Wikidata names its owner when Wikidata has its Twitch channel ID (P5797, about 5,400 channels: "Asmongold" for zackrawrr, "Hasan Piker" for hasanabi; fetched weekly), else by its display name, and every name matches (display name, login, Wikidata's aliases, Claude's nicknames). The report shows how many snapshots and channels the day had.
   **Second sources** (`scripts/trends.ts`, `scripts/sources.ts`). The rule for every extra source: it adds to Wikipedia's views and never replaces them. A source that knows a category better says what is trending there now, each trending thing is matched to one of the day's answers (by a Wikidata identifier, else, for sources with distinctive titles, by a title only one answer goes by), and the answer's score becomes views × raise: the most for the answer trending most, falling evenly to no raise at the 100th. So what a category's fans are on this week climbs its list, and nothing drops out. A category's heat still counts views alone, so a raise is never read as a surge. A source that can't be reached leaves its list ranked by views alone; `--no-sources` turns them all off. The report has a line per source: how many answers matched and the five raised most.

   | Category | Source | Matched by | Most |
   |---|---|---|---|
   | Anime and manga | AniList: the 300 anime and 200 manga trending now (`scripts/anilist.ts`). Seasons and the manga count for their series ("Black Clover Season 2" is Black Clover), and AniList's English and Japanese titles become accepted spellings ("Kusuriya no Hitorigoto"). | AniList IDs (P8729, P8731; a season's item counts for the series it is part of or based on), else title with the season dropped | ×2 |
   | Video games | Steam: the 100 games with the most people playing | Steam application ID (P1733) | ×2 |
   | Books | Open Library: the day's 100 trending books | Open Library ID (P648), else title | ×2 |
   | Singers and bands | ListenBrainz: the week's 100 most-listened artists | MusicBrainz artist ID (P434), else name | ×1.3 |
   | Albums | ListenBrainz: the week's 100 most-listened albums | MusicBrainz release group ID (P436) | ×1.3 |

   ListenBrainz raises less because its listeners are a narrower crowd than the game's players (one fandom can fill its chart). Adding a source is one entry in `SOURCES`: where to fetch, how to read it, and which Wikidata identifier links it.
5. **Claude pass** (`scripts/claude-pass.ts`), when the Anthropic variables are set: sends up to 1,500 of the most-read titles Wikidata couldn't place (people whose description doesn't match their occupations included) to Claude (Message Batches) for a category, and asks for nicknames ("MJ", "GoT", common misspellings) for the top 200 of each of the day's 8 categories. Answers are remembered in the cache, so each item is asked once. Wikidata's category always wins. The job waits up to 45 minutes for the batch (it usually takes a few); if it isn't done, the results are picked up the next night (and nothing new is sent while it's still running). A failure here never stops the edition.
6. Ranks each category, keeps up to 8,000 (broad) or 4,500 (narrow) entries, records each category's heat, picks the day's 8 (see "What's Hot categories rotate"), uploads their match keys, then the edition (Pulse and the day list come from `worker/build.ts`). The run's report goes to the job summary.

It never replaces an edition that's already published unless run with `--force`, except the Worker's smaller last-resort edition while nobody has played it. **A finished build is saved before it's uploaded** (`.cache/out/built-<date>.json` with the edition and its lists, kept in the Actions cache), so if the upload fails, a re-run just uploads it, in a minute; run with "rebuild" to build again instead. Manual runs (Actions > Nightly edition > Run workflow) take a date, force, lookups (fewer new lookups, for a re-run that has to finish fast), publish (off: build in full and save it, no time limit; then a run with force publishes the saved build), rebuild, and "Claude check" (only a quick check of the Claude pass, no edition). Run manual re-runs from main: the Claude sign-in only accepts main, and GitHub's cache is per branch, so a run from another branch doesn't see main's lookups. Run it locally without `--upload` to see the report and the files in `.cache/out/`.

Repository secrets: `SCOOP_URL`, `ADMIN_TOKEN` (same as the Worker's), `CONTACT` (an email or URL for the Wikimedia User-Agent).
Repository variables (Claude through identity federation, no API key): `ANTHROPIC_FEDERATION_RULE_ID`, `ANTHROPIC_ORGANIZATION_ID`, `ANTHROPIC_WORKSPACE_ID`, `ANTHROPIC_SERVICE_ACCOUNT_ID`; optional `CLAUDE_MODEL` (default `claude-opus-5-5`). Without them the Claude pass is skipped. The federation rule must accept the workflow's GitHub token (subject `repo:<owner>@<owner-id>/<repo>@<repo-id>:*`, ref `refs/heads/main`) for scheduled and manual runs.

## Playing without a byline

Everything is open without signing up: the front page, every section, reviews, the leaderboard. The first "Let's play" on a device without a byline asks once whether to create one first (`src/game/PlayWithoutByline.tsx`: "Create a byline" goes to Account, "Just play" starts). Runs played without one are sent only anonymously, for the day's averages and "Top N%" (`POST /api/runs/anon`); they wait in the outbox marked as nobody's, and the reviews link to creating a byline to keep the score. Creating a byline in Account (username, optional PIN), or signing in to one, files them to it, so they count on today's leaderboard. Sign-up and sign-in live only on the Account page (`src/components/Join.tsx`); there's no pop-up.

## Signing in on other devices

A player is a username plus a session token saved in the browser, so on its own an account lives in one browser on one site address: a new device, another browser, cleared data or a new domain starts from nothing, and the old byline is taken. Two ways to take it along, both optional for players:

**PIN.** A player can set a 6-digit PIN when picking a byline or later in Account, then sign in anywhere with byline + PIN (Account > "Already have a byline? Sign in"). PINs like 111111 or 123456 are refused. Only HMAC-SHA256 of the PIN is stored, keyed with the `PIN_PEPPER` Worker secret and salted with the player id (`worker/pin.ts`). Each wrong try is counted, and every 5th in a row locks the PIN for 15 minutes, doubling each time up to a day; a right PIN clears the count. The try is counted in the same statement that checks the lock, so guesses sent all at once can't get past it. Set the secret once (`openssl rand -hex 32 | npx wrangler secret put PIN_PEPPER`) and **never change it**: every PIN stops working if it does. Without it, PINs don't show. Locally, put any `PIN_PEPPER` in `.dev.vars`; the browser tests in CI get a random one.

**Google.** Lets players keep their runs and daily streak across devices with one tap.

1. In Google Cloud Console, create a project, then Google Auth Platform > Branding: app name, support email. Audience: External, and **Publish app** (while it's in Testing only listed test users can sign in; the basic scopes need no review).
2. Clients > Create client > **Web application**. Under **Authorized JavaScript origins** add `https://dailyscoop.app` and `http://localhost:5173` for dev. No redirect URIs are needed (the button uses a popup).
3. Put the client ID in `wrangler.jsonc` as `GOOGLE_CLIENT_ID` (it's public, not a secret) and deploy. With it empty, the Google button simply doesn't show.

The Worker verifies each Google ID token itself (RS256 signature against Google's published keys, plus issuer, audience and expiry) in `worker/google.ts`. `GOOGLE_JWKS_URL` exists only so local tests can sign tokens with their own key; never set it in production.

## Develop

```bash
npm run db:local     # create/upgrade the tables in the local D1 (re-run after adding a migration)
npm run dev          # Vite dev server with HMR; the Worker API and local D1 run inside it
npm run check        # typecheck the app, the Worker, the scripts and the tests
npm test             # unit tests (Vitest, tests/)
npm run test:e2e     # browser tests (Playwright, e2e/): builds, serves with a fresh local D1 holding the sample edition, plays in Chrome
npm run build        # typecheck + production build into dist/
```

Pull requests run `npm run check`, `npm test` and `npm run test:e2e` (`.github/workflows/checks.yml`); a failed browser test uploads its trace. The browser test uses the installed Google Chrome, so there's no browser download.

The "Reset (testing)" link in the footer, for replaying today, shows in dev, or in production with `?dev` in the URL. In dev, empty ad slots show as dashed placeholders.

## Notes

- **Subrequests:** a build makes about 40 outside requests, under the free plan's 50 per run.
- **Rate limits:** Wikimedia throttles bursts, so the Worker's builder runs requests one at a time and retries on 429 and 5xx; the nightly job paces itself under Wikimedia's per-minute limits and honours Retry-After. Players never call Wikimedia; they only read the cached edition from D1. The Worker's own API limits are under "API" above.
- **Filtering:** non-article pages, lists, violent events (by title and by Wikidata type) and adult content (by title, and by Wikidata occupation or type, e.g. pornographic film actor) are left out.
- **Fonts** (Playfair Display, Newsreader, Libre Franklin, Caveat) are served from the site itself (`@fontsource`, imported in `src/main.tsx`): no Google Fonts request, and only the weights in use.
- **Twitch:** the Worker uses Twitch's API (Helix) under the Twitch Developer Agreement, with its own app token; players never call Twitch.
- **Second sources:** all are asked a handful of times a night, without a key, with no contact details, and players never call them. **AniList** (https://anilist.co) is free for projects earning under its commercial limit (about $150 a month when this was added, December 2026); above that it needs a commercial licence. **Steam**'s Web API is under the Steam Web API Terms of Use. **Open Library** (https://openlibrary.org) is the Internet Archive's open catalogue. **ListenBrainz** (https://listenbrainz.org) data is public domain (CC0); MetaBrainz asks commercial users of its services to support it.
- **News counts** come from the GDELT Project (https://www.gdeltproject.org), free for any use with a citation.
- **Categories** come from Wikidata ("instance of", "occupation" and the English description), with Claude sorting what that can't place. The nightly job asks a category only with 800+ entries that day; the Worker's fallback builder (top-1000 list) needs 6.

## Ads

Ads are Google AdSense banners: a 320×50 on the front page right under the masthead (above the edition bar or welcome, so it's always on screen without scrolling to it, and takes little room), another at the top of the leaderboard (above its title), plus on desktop a tall, narrow banner on each side of the paper
(160×600, or 120×600 on narrower screens). Nothing shows while a question is live: the front page's banner is taken off while a section is played (the play screen would cover it), and comes back with a fresh ad after.
They're off until AdSense is set up:

1. Apply at adsense.google.com with `dailyscoop.app` (AdSense won't approve a `*.workers.dev` address). Done: the publisher id is `ca-pub-3484197262840045`, in `ADSENSE_CLIENT` and in the `google-adsense-account` meta tag in `index.html` (how AdSense checks the site is yours). With no ad unit ids yet, no ads show; `/ads.txt` is already served.
2. In AdSense, create three display ad units: two fixed 320×50 (front, board) and one for the side rails (160×600 vertical banner, or responsive).
3. Fill `ADSENSE_CLIENT` (`ca-pub-…`), `ADSENSE_SLOT_FRONT`, `ADSENSE_SLOT_BOARD` and `ADSENSE_SLOT_RAIL` in `wrangler.jsonc`, then deploy.
   The Worker then serves `/ads.txt` from the publisher id.
4. In AdSense, Privacy & messaging: turn on the consent message for the EEA, UK and Switzerland. Google's ad script shows it; no code needed.

The privacy policy is at `/privacy` (linked from the page footer and Account).
