// Draws the link preview cards (1200x630) that iMessage, Slack, X and others show under a shared link: the masthead
// in the site's own fonts and colors, a dateline bar and a one-line blurb. public/og.png is the site's; public/
// og-friend.png is a friend link's (/friend/<code>; worker/friends.ts puts the sender's name in the preview's title).
// Run it again after changing the design:  npx tsx scripts/og-image.mts
import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const font = (pkg: string, file: string) => new URL(`../node_modules/@fontsource/${pkg}/files/${file}`, import.meta.url).href;
const out = (name: string) => fileURLToPath(new URL(`../public/${name}`, import.meta.url));

const card = (bar: string, blurb: string, points: string[]) => `<!DOCTYPE html><html><head><style>
@font-face { font-family: Playfair; font-weight: 900; src: url(${font('playfair-display', 'playfair-display-latin-900-normal.woff2')}); }
@font-face { font-family: Franklin; font-weight: 400; src: url(${font('libre-franklin', 'libre-franklin-latin-400-normal.woff2')}); }
@font-face { font-family: Franklin; font-weight: 600; src: url(${font('libre-franklin', 'libre-franklin-latin-600-normal.woff2')}); }
@font-face { font-family: Newsreader; font-style: italic; src: url(${new URL('../node_modules/@fontsource-variable/newsreader/files/newsreader-latin-opsz-italic.woff2', import.meta.url).href}); }
* { margin: 0; box-sizing: border-box; }
html, body { width: 1200px; height: 630px; }
body { background: #e9e4d8; display: grid; place-items: center; color: #1c1a16; }
.sheet { width: 1120px; height: 550px; background: #f4f0e6; box-shadow: 0 2px 0 #cdc6b6, 0 18px 40px rgb(28 26 22 / .14);
  padding: 0 64px; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.the { font: 600 26px/1 Franklin, sans-serif; letter-spacing: .55em; margin-right: -.55em; text-transform: uppercase; }
.name { font: 900 168px/.95 Playfair, serif; letter-spacing: -.015em; margin-top: 8px; }
.name b { color: #c8141c; }
.bar { width: 100%; margin-top: 26px; border-top: 4px solid #1c1a16; border-bottom: 1px solid #1c1a16; padding: 12px 2px 10px;
  display: flex; justify-content: space-between; font: 600 19px/1 Franklin, sans-serif; letter-spacing: .2em; text-transform: uppercase; }
.bar span:nth-child(2) { color: #c8141c; }
.blurb { margin-top: 34px; font: italic 44px/1.15 Newsreader, serif; text-align: center; }
.games { margin-top: 34px; display: flex; gap: 46px; font: 600 24px/1 Franklin, sans-serif; letter-spacing: .04em; }
.games span::before { content: ''; display: inline-block; width: 11px; height: 11px; background: #c8141c; margin-right: 12px; vertical-align: 3px; }
</style></head><body><div class="sheet">
  <div class="the">The</div>
  <div class="name">Daily Scoop<b>.</b></div>
  <div class="bar"><span>Vol. I</span><span>${bar}</span><span>dailyscoop.app</span></div>
  <p class="blurb">${blurb}</p>
  <div class="games">${points.map((x) => `<span>${x}</span>`).join('')}</div>
</div></body></html>`;

const browser = await chromium.launch({ channel: 'chrome' }); // the installed Chrome, as the e2e tests use
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const [file, html] of [
  ['og.png', card('The daily news game', 'Two games a day from what the world read yesterday.', ["What's Hot", 'Pulse'])],
  ['og-friend.png', card('A friend invitation', 'Be my friend on The Daily Scoop.', ['Play the same edition', 'See who ranks higher'])],
]) {
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate('document.fonts.ready'); // the fonts are in before the screenshot
  await page.screenshot({ path: out(file) });
  console.log(`wrote ${out(file)}`);
}
await browser.close();
