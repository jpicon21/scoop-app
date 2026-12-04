// The game as a new player, against a fresh database with the built-in sample published as the edition
// (e2e/server.sh): sign up, answer a What's Hot question, leave, read the review, see the run on the
// leaderboard, open the privacy page. When the edition can't be loaded, a practice paper that says so. And a
// byline with a PIN, signed into again from a browser that has nothing saved.
// Any uncaught error on the page fails a test.
import { expect, test, type Page } from '@playwright/test';
import sample from '../src/lib/sample-edition.json' with { type: 'json' };
import { HOT_QUESTIONS, hotStart } from '../shared/game';
import type { Edition } from '../shared/types';

const { hot, order } = hotStart(sample as unknown as Edition);
const cat = order[0], top = hot[cat][0];

// One at a time: the tests share a database, and the review reads how many others have filed.
test.describe.configure({ mode: 'serial' });

/** Fails the test on any uncaught page error; accepts "Leave now?". */
function watch(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('dialog', (d) => d.accept());
  return errors;
}

/** Picks a fresh byline (with a PIN, if given) in the first-visit dialog. Returns the byline. */
async function signUp(page: Page, pin?: string) {
  const name = `e2e_${Date.now().toString(36)}${test.info().project.name[0]}`;
  await page.getByPlaceholder('e.g. front_page_fan').fill(name);
  if (pin) await page.getByLabel('PIN (optional)').fill(pin);
  await page.getByRole('button', { name: 'Start reading' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  return name;
}

test('a new player files a section, reads the review and makes the leaderboard', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/');
  await signUp(page);

  // Front page before anything is played.
  await expect(page.getByText('Welcome to The Daily Scoop.')).toBeVisible();
  await expect(page.getByText('Vol. I, No.')).toBeVisible();
  await expect(page.getByText('practice paper')).toHaveCount(0);
  await expect(page.locator('.ad-slot')).toHaveCount(0); // ads are off until AdSense is set up

  // What's Hot: name the category's #1.
  await page.getByRole('button', { name: "Let's play →" }).click();
  await expect(page.getByText(HOT_QUESTIONS[cat]).first()).toBeVisible();
  await page.getByLabel('Your answer').fill(top.n);
  await page.getByLabel('Your answer').press('Enter');
  await expect(page.getByText(`${top.n} is #1 in`)).toBeVisible();

  // Leave early: the section is filed with that one answer, and sent to the server.
  const filed = page.waitForResponse((r) => r.url().endsWith('/api/runs') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Leave and file this section' }).click();
  expect((await filed).status()).toBe(201);

  // The review. With nobody else on the board the rank chart waits; once others have filed, it draws.
  await expect(page.getByText(/Ranks show once a few more editors have filed\.|Rank of \d+ players/)).toBeVisible();
  await expect(page.getByText("Today's edition:")).toBeVisible();
  await page.getByRole('tab', { name: 'questions' }).click();
  await expect(page.getByText(top.n).first()).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('scoop:outbox'))).toBeNull(); // nothing left unsent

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
  await signUp(page);
  await expect(page.getByText("couldn't be loaded, so this is a practice paper")).toBeVisible({ timeout: 20_000 });
  expect(errors).toEqual([]);
});

test('a byline with a PIN can be signed into from another device', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/');
  const name = await signUp(page, '258036');
  await page.goto('/account');
  await expect(page.getByText('PIN set.')).toBeVisible();

  // Another device: nothing saved in this browser.
  await page.evaluate(() => localStorage.clear());
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in with your byline and PIN' }).click();
  await page.getByPlaceholder('e.g. front_page_fan').fill(name);
  const pin = page.getByLabel('PIN', { exact: true }), signIn = page.getByRole('button', { name: 'Sign in', exact: true });
  await pin.fill('258037');
  await signIn.click();
  await expect(page.getByText("That byline and PIN don't match.")).toBeVisible();
  await pin.fill('258036');
  await signIn.click();
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.goto('/account');
  await expect(page.getByPlaceholder('e.g. front_page_fan')).toHaveValue(name);
  await expect(page.getByText('PIN set.')).toBeVisible();
  expect(errors).toEqual([]);
});
