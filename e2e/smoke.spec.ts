// The game against a fresh database with the built-in sample published as the edition (e2e/server.sh).
//  - A visitor opens a section's example, plays without a byline (asked once whether to make one first), reads the review
//    (searching a question's every answer), answers a
//    Pulse question (stamped straight away, the streak in the coffee), names two Spike stories after a hint each (free at
//    0 points, 2 points off after that; one named from part of it with "Did you mean"),
//    then creates a byline in Account: the runs they played are filed to it and they're on the leaderboard.
//  - When the edition can't be loaded, a practice paper that says so.
//  - A byline with a PIN, signed into again from a browser that has nothing saved.
// Any uncaught error on the page fails a test.
import { expect, test, type Page } from '@playwright/test';
import sample from '../src/lib/sample-edition.json' with { type: 'json' };
import { HINT_COST, HOT_QUESTIONS, SPIKE_EXACT, dayTopics, hotStart, partOf, spikeHints, spikeOptions, spikeStart } from '../shared/game';
import { norm } from '../shared/format';
import type { Edition } from '../shared/types';

const { hot, order } = hotStart(sample as unknown as Edition);
const cat = order[0], top = hot[cat][0];
/** A longer answer in the same category, for "Did you mean" (one letter off a 10+ letter name is 90% right; 80% is enough). */
const long = hot[cat].find((e) => norm(e.n).length >= 10)!;
/** Spike Watch's first two stories, and a word of the second's name that "Did you mean" turns into all of it. */
const [spike, spike2] = spikeStart(sample as unknown as Edition);
const part = spike2.n.split(' ').find((w) => norm(w).length >= 5 && partOf(dayTopics(sample as unknown as Edition), w)?.it.n === spike2.n)!;

// One at a time: the tests share a database, and the review reads how many others have filed.
test.describe.configure({ mode: 'serial' });

/** Fails the test on any uncaught page error; accepts "Leave now?". */
function watch(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('dialog', (d) => d.accept());
  return errors;
}

const byline = () => `e2e_${Date.now().toString(36)}${test.info().project.name[0]}`;

/** Creates a byline (with a PIN, if given) on the Account page, which must be open. Returns it. */
async function createByline(page: Page, pin?: string) {
  const name = byline();
  await page.getByPlaceholder('e.g. front_page_fan').fill(name);
  if (pin) await page.getByLabel('PIN (optional)').fill(pin);
  await expect(page.getByText('Available.')).toBeVisible();
  await page.getByRole('button', { name: 'Create byline' }).click();
  await expect(page.getByRole('button', { name: 'Save username' })).toBeVisible();
  return name;
}

test('a visitor plays without a byline, then creates one and makes the leaderboard', async ({ page }) => {
  const errors = watch(page);
  const posts: number[] = [];
  page.on('response', (r) => { if (r.url().endsWith('/api/runs') && r.request().method() === 'POST') posts.push(r.status()); });
  // Without a byline each section is also sent anonymously, for the day's averages and "Top N%".
  const anon: { status: number; aid: string }[] = [];
  page.on('response', (r) => { if (r.url().endsWith('/api/runs/anon')) anon.push({ status: r.status(), aid: r.request().postDataJSON().aid }); });
  await page.goto('/');

  // The whole front page, no sign-up first.
  await expect(page.getByText('Welcome to The Daily Scoop.')).toBeVisible();
  await expect(page.getByText('Vol. I, No.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('practice paper')).toHaveCount(0);
  await expect(page.locator('.ad-slot')).toHaveCount(0); // ads are off until AdSense is set up

  // "See an example" walks one question through in a pop-up.
  await page.getByRole('button', { name: 'See an example' }).click();
  await expect(page.getByRole('heading', { name: 'How one question works' })).toBeVisible();
  await expect(page.getByText('The Godfather is #3 in movies')).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // The first "Let's play" asks once about a byline; just play.
  await page.getByRole('button', { name: "Let's play →" }).click();
  await expect(page.getByRole('heading', { name: 'Save your runs?' })).toBeVisible();
  await page.getByRole('button', { name: 'Just play' }).click();

  // What's Hot: name the category's #1, then leave: the section is filed with that one answer.
  await expect(page.getByText(HOT_QUESTIONS[cat]).first()).toBeVisible();
  // A name one letter short is filled in for you, with "Did you mean" above the box.
  await page.getByLabel('Your answer').fill(long.n.slice(0, -1));
  await page.getByLabel('Your answer').press('Enter');
  await expect(page.getByText(`Did you mean "${long.n}"?`)).toBeVisible();
  await expect(page.getByLabel('Your answer')).toHaveValue(long.n);
  await page.getByLabel('Your answer').fill(top.n);
  await page.getByLabel('Your answer').press('Enter');
  await expect(page.getByText(/^#1 in /).first()).toBeVisible(); // your answer's place, on the page
  await expect(page.getByText(`${top.n} is #1 in`)).toHaveCount(0); // no blurb about what was popular
  await page.getByRole('button', { name: 'Leave and file this section' }).click();

  // The review, kept in this browser only: nothing sent yet.
  await expect(page.getByText(/Ranks show once a few more editors have filed\.|Rank of \d+ players/)).toBeVisible();
  await expect(page.getByText('to keep your score and get on Top Bylines.')).toBeVisible();
  await expect(page.getByLabel(/^Your score: \d+ points$/)).toBeVisible(); // the score, in red over the tabs
  await expect(page.getByRole('heading', { name: 'Levels' })).toBeVisible(); // the desk titles and their ranges
  await expect(page.getByText(/ · you$/)).toBeVisible(); // your level marked
  await expect(page.getByRole('heading', { name: 'Scoring' })).toBeVisible(); // both keys always open
  await expect(page.getByText('Every question right today')).toBeVisible();
  await page.getByRole('tab', { name: 'questions' }).click();
  await expect(page.getByText(top.n).first()).toBeVisible();
  // Every answer in the category, searchable: find where one ranks.
  await page.locator('details summary').first().click();
  const search = page.locator('details[open]').getByLabel('Search the answers');
  await expect(search).toHaveAttribute('placeholder', `Search all ${hot[cat].length} answers`);
  await search.fill(long.n.slice(1, -1));
  await expect(page.locator('details[open] li').filter({ hasText: long.n }).filter({ hasText: `#${hot[cat].indexOf(long) + 1}` })).toBeVisible();
  await page.locator('details summary').first().click();
  expect(posts).toEqual([]);

  // Asked only once: the next section starts straight away.
  await page.getByRole('tab', { name: /Pulse/ }).click();
  await page.getByRole('button', { name: "Let's play →" }).click();
  await expect(page.getByRole('heading', { name: 'Save your runs?' })).toHaveCount(0);
  // Pulse: the stamp lands straight away (no pencil) and the coffee shows the streak.
  await page.getByRole('button', { name: '▲ Higher' }).click();
  await expect(page.getByRole('img', { name: /^(10 points, Streak ×1|No points)$/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /^Streak: [01] in a row$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next question →' })).toBeVisible();
  await page.getByRole('button', { name: 'Leave and file this section' }).click();
  // Two sections filed: the edition bar shares them both at once.
  await expect(page.getByText("Today's edition", { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: "Share today's edition" })).toBeEnabled();

  // Spike Watch: a hint at 0 points is free (the score never goes below 0), and the exact story stamps 75.
  await page.getByRole('tab', { name: /Spike Watch/ }).click();
  await page.getByRole('button', { name: "Let's play →" }).click();
  await page.getByRole('button', { name: /Give Hint/ }).click();
  await expect(page.getByText(spikeHints(spike)[0])).toBeVisible();
  await expect(page.getByRole('img', { name: 'Score: 0 points' })).toBeVisible();
  await page.getByPlaceholder('Name the story').fill(spike.n);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('img', { name: `${SPIKE_EXACT} points, Exact story` })).toBeVisible();
  await expect(page.getByRole('img', { name: `Score: ${SPIKE_EXACT} points` })).toBeVisible();
  // The next hint costs 2; part of the name gets "Did you mean" with the whole name filled in.
  await page.getByRole('button', { name: 'Next question →' }).click();
  await page.getByRole('button', { name: /Give Hint/ }).click();
  await expect(page.getByRole('img', { name: `Score: ${SPIKE_EXACT - HINT_COST} points` })).toBeVisible();
  await page.getByPlaceholder('Name the story').fill(part);
  await page.keyboard.press('Enter');
  await expect(page.getByText(`Did you mean "${spike2.n}"?`)).toBeVisible();
  await expect(page.getByPlaceholder('Name the story')).toHaveValue(spike2.n);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('img', { name: `Score: ${2 * SPIKE_EXACT - HINT_COST} points` })).toBeVisible();
  await page.getByRole('button', { name: 'Leave and file this section' }).click();
  await expect(page.getByText(`after 💡 2 hints (−${HINT_COST})`)).toBeVisible();
  // Its review: every story within 150 ranks of the real one, most points first (the real story, marked, on top), searchable.
  await page.getByRole('tab', { name: 'questions' }).click();
  await page.locator('details summary').first().click();
  const near = spikeOptions(sample as unknown as Edition, spike);
  await expect(page.locator('details[open]').getByLabel('Search the answers')).toHaveAttribute('placeholder', `Search all ${near.length} answers`);
  await expect(page.locator('details[open] li').filter({ hasText: spike.n }).filter({ hasText: 'answer' })).toBeVisible();
  await expect(page.locator('details[open] li').first()).toContainText(spike.n);
  const other = near.find((o) => o.n !== spike.n && o.pts && norm(o.n).length >= 6)!;
  await page.locator('details[open]').getByLabel('Search the answers').fill(other.n);
  await expect(page.locator('details[open] li').filter({ hasText: other.n }).filter({ hasText: `${other.note} · ${other.pts}` })).toBeVisible();

  // Create a byline: the runs played so far are filed to it.
  await page.goto('/account');
  await expect.poll(() => anon.map((a) => a.status)).toEqual([201, 201, 201]);
  const filed = page.waitForResponse((r) => r.url().endsWith('/api/runs') && r.request().method() === 'POST');
  await createByline(page);
  expect((await filed).status()).toBe(201);
  // ...under the day's anonymous id, which moves them from the anonymous count to the byline (no double count)
  expect((await filed).request().postDataJSON().aid).toBe(anon[0].aid);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('scoop:outbox'))).toBeNull(); // nothing left unsent
  expect(posts).toEqual([201, 201, 201]); // the server took all three, the Spike run with its hint

  await page.goto('/leaderboard');
  await expect(page.getByRole('heading', { name: 'Top Bylines' })).toBeVisible();
  await expect(page.getByText(/You're #\d+ of \d+/)).toBeVisible();

  await page.goto('/privacy');
  await expect(page.getByRole('heading', { name: 'Privacy' })).toBeVisible();

  expect(errors).toEqual([]);
});

test("when the edition can't be loaded, it's a practice paper", async ({ page }) => {
  const errors = watch(page);
  await page.route('**/api/edition', (r) => r.abort());
  await page.goto('/');
  await expect(page.getByText("couldn't be loaded, so this is a practice paper")).toBeVisible({ timeout: 20_000 });
  expect(errors).toEqual([]);
});

test('a byline with a PIN can be signed into from another device', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/account');
  const name = await createByline(page, '258036');
  await expect(page.getByText('PIN set.')).toBeVisible();

  // Another device: nothing saved in this browser.
  await page.evaluate(() => localStorage.clear());
  await page.goto('/account');
  await page.getByRole('button', { name: 'Already have a byline? Sign in' }).click();
  await page.getByPlaceholder('e.g. front_page_fan').fill(name);
  const pin = page.getByLabel('PIN', { exact: true }), signIn = page.getByRole('button', { name: 'Sign in', exact: true });
  await pin.fill('258037');
  await signIn.click();
  await expect(page.getByText("That byline and PIN don't match.")).toBeVisible();
  await pin.fill('258036');
  await signIn.click();

  await expect(page.getByPlaceholder('e.g. front_page_fan')).toHaveValue(name);
  await expect(page.getByText('PIN set.')).toBeVisible();
  expect(errors).toEqual([]);
});
