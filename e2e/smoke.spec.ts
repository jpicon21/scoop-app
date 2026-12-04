// One pass through the game as a new player, on a fresh database (so the app plays the built-in sample
// edition and nobody else has filed): sign up, answer a What's Hot question, leave, read the review, then
// the leaderboard and privacy pages. Any uncaught error on the page fails the test.
import { expect, test } from '@playwright/test';
import sample from '../src/lib/sample-edition.json' with { type: 'json' };
import { HOT_QUESTIONS, hotStart } from '../shared/game';
import type { Edition } from '../shared/types';

const { hot, order } = hotStart(sample as unknown as Edition);
const cat = order[0], top = hot[cat][0];

test('a new player files a section and reads the review', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('dialog', (d) => d.accept()); // "Leave now?"

  await page.goto('/');

  // Pick a byline.
  const name = `e2e_${Date.now().toString(36)}${test.info().project.name[0]}`;
  await page.getByPlaceholder('e.g. front_page_fan').fill(name);
  await page.getByRole('button', { name: 'Start reading' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();

  // Front page before anything is played.
  await expect(page.getByText('Welcome to The Daily Scoop.')).toBeVisible();
  await expect(page.getByText('Vol. I, No.')).toBeVisible();
  await expect(page.locator('.ad-slot')).toHaveCount(0); // ads are off until AdSense is set up

  // What's Hot: name the category's #1.
  await page.getByRole('button', { name: "Let's play →" }).click();
  await expect(page.getByText(HOT_QUESTIONS[cat]).first()).toBeVisible();
  await page.getByLabel('Your answer').fill(top.n);
  await page.getByLabel('Your answer').press('Enter');
  await expect(page.getByText(`${top.n} is #1 in`)).toBeVisible();

  // Leave early: the section is filed with that one answer.
  await page.getByRole('button', { name: 'Leave and file this section' }).click();

  // The review, with nobody else on the board yet (the rank chart waits for more players).
  await expect(page.getByText('Ranks show once a few more editors have filed.')).toBeVisible();
  await expect(page.getByText("Today's edition:")).toBeVisible();
  await page.getByRole('tab', { name: 'questions' }).click();
  await expect(page.getByText(top.n).first()).toBeVisible();

  await page.goto('/leaderboard');
  await expect(page.getByRole('heading', { name: 'Top Bylines' })).toBeVisible();

  await page.goto('/privacy');
  await expect(page.getByRole('heading', { name: 'Privacy' })).toBeVisible();

  expect(errors).toEqual([]);
});
