// The game against a fresh database with the built-in sample published as the edition (e2e/server.sh).
//  - A visitor opens a section's example, plays without a byline (asked once whether to make one first), reads the review
//    (searching a question's every answer), answers a Pulse question (stamped straight away, the streak in the coffee),
//    then creates a byline in Account: the runs they played are filed to it and they're on the leaderboard.
//  - When the edition can't be loaded, a practice paper that says so.
//  - A byline with a PIN, signed into again from a browser that has nothing saved.
//  - A new byline's friend link, opened by the first byline and by a newcomer, makes them friends both ways, and
//    they show on Top Bylines' Friends board.
// Any uncaught error on the page fails a test.
import { expect, test, type Page } from '@playwright/test';
import sample from '../src/lib/sample-edition.json' with { type: 'json' };
import { HOT_QUESTIONS, hotStart } from '../shared/game';
import { norm } from '../shared/format';
import type { Edition } from '../shared/types';

const { hot, order } = hotStart(sample as unknown as Edition);
const cat = order[0], top = hot[cat][0];
/** A longer answer in the same category, for "Did you mean" (one letter off a 10+ letter name is 90% right; 80% is enough). */
const long = hot[cat].find((e) => norm(e.n).length >= 10)!;

// One at a time: the tests share a database, and the review reads how many others have filed.
test.describe.configure({ mode: 'serial' });

/** Fails the test on any uncaught page error; accepts "Leave now?". */
function watch(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('dialog', (d) => d.accept());
  return errors;
}

/** The byline the first test files its runs under, for the friends test (per project: phone, desktop). */
const played: Record<string, string> = {};
/** That byline's saved sign-in (its browser storage), to look at its Account page again. */
const playedStore: Record<string, Record<string, string>> = {};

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
  await expect(page.getByText('Choose a game and go for the high score!')).toBeVisible();
  await expect(page.getByText('Vol. I, No.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('practice paper')).toHaveCount(0);
  await expect(page.locator('.ad-slot')).toHaveCount(0); // ads are off until AdSense is set up

  // The ⓘ beside the rules headline opens that game's scoring.
  await page.getByRole('button', { name: 'How scoring works' }).click();
  await expect(page.getByRole('heading', { name: 'Scoring', exact: true })).toBeVisible();
  await expect(page.getByText('Every question right today')).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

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
  // On a touch screen the answer box waits for a tap, so the keyboard doesn't jump up with the question.
  const sheet = page.locator('.desk-sheet'), box = page.getByLabel('Your answer');
  if (test.info().project.name === 'phone') await expect(box).not.toBeFocused();
  // With the on-screen keyboard up the answer box rides above it, and the paper zooms out so the question stays clear of the controls.
  // measured once the paper has stopped moving (it's still settling for a moment after the question appears)
  let before = (await sheet.boundingBox())!;
  await expect.poll(async () => {
    const b = (await sheet.boundingBox())!, still = Math.abs(b.y - before.y) < 0.5 && Math.abs(b.height - before.height) < 0.5;
    before = b;
    return still;
  }, { intervals: [150] }).toBe(true);
  const full = page.viewportSize()!.height, kb = 300;
  await page.evaluate((h) => { const vv = (globalThis as any).visualViewport; Object.defineProperty(vv, 'height', { configurable: true, get: () => h }); vv.dispatchEvent(new Event('resize')); }, full - kb);
  await expect.poll(async () => { const b = (await box.boundingBox())!; return b.y + b.height; }).toBeLessThanOrEqual(full - kb);
  const bottom = async (sel: string) => { const b = (await page.locator(sel).first().boundingBox())!; return b.y + b.height; };
  await expect.poll(async () => (await bottom('.desk-sheet .paper-type')) - (await page.locator('.dock').boundingBox())!.y).toBeLessThanOrEqual(0);
  expect((await sheet.boundingBox())!.height).toBeLessThanOrEqual(before.height + 1);
  await page.screenshot({ path: test.info().outputPath('keyboard.png') });
  await page.evaluate(() => { const vv = (globalThis as any).visualViewport; delete vv.height; vv.dispatchEvent(new Event('resize')); });
  await expect.poll(async () => { const b = (await box.boundingBox())!; return b.y + b.height; }).toBeGreaterThan(full - kb);
  await expect.poll(async () => Math.abs((await sheet.boundingBox())!.height - before.height)).toBeLessThan(2);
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
  // The question is the page's headline; under the paper only the streak and the two buttons, which don't move on answering.
  await expect(page.getByRole('heading', { name: /^Did .+ get more views\?$/ })).toBeVisible();
  await expect(page.getByText('No streak yet')).toBeVisible();
  const dockTop = async () => (await page.locator('.dock').boundingBox())!.y;
  const asked = await dockTop();
  const paperTop = async () => (await page.locator('.desk-sheet').boundingBox())!.y, pinned = await paperTop();
  await page.getByRole('button', { name: '▲ Higher' }).click();
  await expect(page.getByRole('img', { name: /^(10 points, Streak ×1|No points)$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next question →' })).toBeVisible();
  expect(Math.abs((await dockTop()) - asked)).toBeLessThan(1);
  // the page keeps its question (the stamp and the numbers say how it went), so the paper doesn't move
  await expect(page.getByRole('heading', { name: /^Did .+ get more views\?$/ })).toBeVisible();
  expect(Math.abs((await paperTop()) - pinned)).toBeLessThan(1);
  await expect(page.getByRole('img', { name: /^Streak: [01] in a row$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next question →' })).toBeVisible();
  await page.getByRole('button', { name: 'Leave and file this section' }).click();
  // Both sections filed: the edition bar shares them at once, and Spike Watch is gone.
  await expect(page.getByText("Today's Edition:", { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: "Share today's edition" })).toBeEnabled();
  // the share video: made behind a progress bar, then shown, and can be shared or saved
  await page.getByRole('button', { name: "Share today's edition" }).click();
  await page.getByRole('dialog', { name: "Share today's edition" }).getByRole('button', { name: /Video/ }).click();
  const video = page.getByRole('dialog', { name: 'Share video' });
  await expect(video.getByRole('status')).toContainText('Printing your edition');
  await expect(video.getByRole('button', { name: 'Share video' })).toBeEnabled({ timeout: 40_000 });
  const made = await video.locator('video').evaluate((v: any) => new Promise<{ w: number; d: number }>((r) => { const done = () => r({ w: v.videoWidth, d: v.duration }); if (v.readyState >= 1) done(); else v.onloadedmetadata = done; }));
  expect(made.w).toBe(1080);
  // Most of the video at least: 7.7 s made frame by frame; a real-time recording on a machine with no graphics card
  // starts late (about 5.9 s on GitHub's runner), and some browsers report its length as Infinity.
  expect(made.d).toBeGreaterThan(4);
  await video.getByRole('button', { name: 'Close' }).click();
  await expect(video).toBeHidden();
  await expect(page.getByRole('tab', { name: /Spike Watch/ })).toHaveCount(0);

  // Create a byline: the runs played so far are filed to it.
  await page.goto('/account');
  await expect.poll(() => anon.map((a) => a.status)).toEqual([201, 201]);
  const filed = page.waitForResponse((r) => r.url().endsWith('/api/runs') && r.request().method() === 'POST');
  played[test.info().project.name] = await createByline(page);
  expect((await filed).status()).toBe(201);
  playedStore[test.info().project.name] = await page.evaluate(() => ({ ...localStorage }));
  // ...under the day's anonymous id, which moves them from the anonymous count to the byline (no double count)
  expect((await filed).request().postDataJSON().aid).toBe(anon[0].aid);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('scoop:outbox'))).toBeNull(); // nothing left unsent
  expect(posts).toEqual([201, 201]); // the server took both

  await page.goto('/leaderboard');
  await expect(page.getByRole('heading', { name: 'Top Bylines' })).toBeVisible();
  await expect(page.getByText(/You're #\d+ of \d+/)).toBeVisible();

  await page.goto('/privacy');
  await expect(page.getByRole('heading', { name: 'Privacy' })).toBeVisible();

  // The pages a newcomer (or a reviewer) looks for: About (in the menu) and Contact (in the footer), each with its own title
  await page.goto('/about');
  await expect(page.getByRole('heading', { name: 'About The Daily Scoop' })).toBeVisible();
  await expect(page).toHaveTitle(/^About The Daily Scoop/);
  await page.goto('/');
  await page.locator('footer').getByRole('link', { name: 'Contact' }).click();
  await expect(page.getByRole('heading', { name: 'Contact', exact: true })).toBeVisible();
  // ...and served with their own title and description, for readers that don't run the app
  const about = await (await page.request.get('/about')).text();
  expect(about).toContain('<title>About The Daily Scoop');
  expect(about).toContain('rel="canonical"');
  const robots = await (await page.request.get('/robots.txt')).text();
  expect(robots).toContain('Sitemap:');
  expect(robots).not.toContain('Disallow: /api'); // a crawler renders the page, and the page needs the API
  expect(await (await page.request.get('/sitemap.xml')).text()).toContain('/about</loc>');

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

test('a friend link makes two bylines friends, and they share a Friends board', async ({ page }) => {
  const errors = watch(page);
  const friend = played[test.info().project.name];
  const store = () => page.evaluate(() => ({ ...localStorage }));
  const signInAs = async (s: Record<string, string>, to: string) => {
    await page.evaluate((x) => { localStorage.clear(); for (const [k, v] of Object.entries(x)) localStorage.setItem(k, v); }, s);
    await page.goto(to);
  };
  const friendsList = page.getByRole('list', { name: 'Your friends' });

  await page.goto('/account');
  await expect(page.getByRole('heading', { name: 'Friends' })).toHaveCount(0); // no friend link without a byline
  const name = await createByline(page);
  await expect(page.getByText('No friends yet.')).toBeVisible();
  const link = new URL(await page.getByLabel('Your friend link').inputValue()).pathname;
  expect(link).toMatch(/^\/friend\/[0-9a-f]{16}$/);
  const mine = await store();
  // Shared in a message, the link's preview says who's asking (the page's og tags, set by the Worker).
  const html = await (await page.request.get(link)).text();
  expect(html).toContain(`<meta property="og:title" content="@${name} wants to be friends on The Daily Scoop">`);
  expect(html).toContain('/og-friend.png');
  expect(await (await page.request.get('/account')).text()).toContain('<meta property="og:title" content="The Daily Scoop">');

  // Your own link, and one that isn't anyone's.
  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'This is your own friend link' })).toBeVisible();
  await page.goto('/friend/0000000000000000');
  await expect(page.getByText("This friend link isn't valid.")).toBeVisible();

  // The byline that played today opens it: friends at once, both ways, nothing to accept.
  await signInAs(playedStore[test.info().project.name], link);
  await expect(page.getByRole('heading', { name: `You and @${name} are now friends` })).toBeVisible();
  await page.goto('/account');
  await expect(friendsList.getByText(`@${name}`)).toBeVisible();

  // Someone new opens it: they create a byline there, and are friends.
  await page.evaluate(() => localStorage.clear());
  await page.goto(link);
  await expect(page.getByRole('heading', { name: `@${name} wants to be friends` })).toBeVisible();
  const newcomer = byline() + 'n';
  await page.getByPlaceholder('e.g. front_page_fan').fill(newcomer);
  await expect(page.getByText('Available.')).toBeVisible();
  await page.getByRole('button', { name: 'Create byline' }).click();
  await expect(page.getByRole('heading', { name: `You and @${name} are now friends` })).toBeVisible();

  // Back as the link's owner: both are on the list, and Top Bylines' Friends square opens the board of just you
  // and your friends (only the one who filed today is on it).
  await signInAs(mine, '/account');
  await expect(friendsList.getByRole('listitem')).toHaveCount(2);
  await expect(friendsList.getByText(`@${friend}`)).toBeVisible();
  await page.goto('/leaderboard');
  const tab = page.getByRole('tab', { name: /Friends/ });
  await expect(tab).toContainText('2 friends · not filed'); // you haven't played today
  // The ⓘ beside it says where friends are added.
  await page.getByRole('button', { name: 'How to add friends' }).click();
  await expect(page.getByRole('note')).toContainText('Add friends on your Account page');
  await page.getByRole('button', { name: 'How to add friends' }).click();
  await expect(page.getByRole('note')).toHaveCount(0);
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByRole('listitem').filter({ hasText: friend })).toHaveCount(1);

  // Removing a friend ends it both ways.
  await page.goto('/account');
  await page.getByRole('button', { name: `Remove ${friend}` }).click();
  await expect(friendsList.getByRole('listitem')).toHaveCount(1);
  await signInAs(playedStore[test.info().project.name], '/account');
  await expect(page.getByText('No friends yet.')).toBeVisible();
  expect(errors).toEqual([]);
});
