// Offline test of the edition builder with a fake Wikimedia/Wikidata.
// Run: npx esbuild worker/build.ts --bundle --format=esm --outfile=/tmp/build.mjs && node scripts/test-build.mjs
import { buildEdition } from '/tmp/build.mjs';

const TOP = [
  ['Main_Page', 3842467], ['Warren_Buffett', 1903088], ['Michael_Caine', 1542466], ['Special:Search', 728407],
  ['Avengers:_Doomsday', 61164], ['XNXX', 24743], ['Deaths_in_2026', 170921], ['Shooting_of_Someone', 50000],
  ['Taylor_Swift', 12087], ['The_Beach_Boys', 19417], ['Grand_Theft_Auto_VI', 67849], ['Chuck_Schumer', 43294],
  ['Haloti_Ngata', 83190], ['Slow_Horses', 13099], ['Cat', 14056],
];
const ENT = {
  Warren_Buffett: ['Q47213', 'Warren Buffett', ['Q5'], ['Q43845'], ['Oracle of Omaha']],
  Michael_Caine: ['Q123', 'Michael Caine', ['Q5'], ['Q33999'], []],
  'Avengers:_Doomsday': ['Q200', 'Avengers: Doomsday', ['Q11424'], [], ['Avengers 5']],
  Taylor_Swift: ['Q26876', 'Taylor Swift', ['Q5'], ['Q177220'], ['Tay Tay']],
  The_Beach_Boys: ['Q300', 'The Beach Boys', ['Q215380'], [], []],
  Grand_Theft_Auto_VI: ['Q400', 'Grand Theft Auto VI', ['Q7889'], [], ['GTA 6']],
  Chuck_Schumer: ['Q500', 'Chuck Schumer', ['Q5'], ['Q82955'], []],
  Haloti_Ngata: ['Q600', 'Haloti Ngata', ['Q5'], ['Q19204627'], []],
  Slow_Horses: ['Q700', 'Slow Horses', ['Q5398426'], [], []],
  Cat: ['Q146', 'cat', ['Q16521'], [], []],
};
const byQ = Object.fromEntries(Object.entries(ENT).map(([t, [q, l, p31, p106, al]]) => [q, { t, l, p31, p106, al }]));
const claim = (ids) => ids.map((id) => ({ mainsnak: { datavalue: { value: { id } } } }));
let calls = [];
globalThis.fetch = async (url) => {
  url = String(url); calls.push(url);
  const ok = (j) => new Response(JSON.stringify(j), { status: 200 });
  if (url.includes('/top/')) return ok({ items: [{ articles: TOP.map(([article, views]) => ({ article, views })) }] });
  if (url.includes('/per-article/')) {
    const t = decodeURIComponent(url.split('/user/')[1].split('/')[0]);
    const d = Array.from({ length: 31 }, (_, i) => (t === 'Cat' ? 1000 : i > 26 ? 50000 : 500));
    return ok({ items: d.map((views) => ({ views })) });
  }
  if (url.includes('en.wikipedia.org/w/api.php')) {
    const titles = decodeURIComponent(new URL(url).searchParams.get('titles')).split('|');
    return ok({ query: { pages: titles.map((title) => { const e = ENT[title.replace(/ /g, '_')]; return e ? { title, pageprops: { wikibase_item: e[0] } } : { title }; }) } });
  }
  if (url.includes('wikidata.org')) {
    const ids = new URL(url).searchParams.get('ids').split('|');
    return ok({ entities: Object.fromEntries(ids.map((q) => { const e = byQ[q]; return [q, { labels: { en: { value: e.l } }, aliases: { en: e.al.map((value) => ({ value })) }, claims: { P31: claim(e.p31), P106: claim(e.p106) } }]; })) });
  }
  return new Response('nope', { status: 404 });
};

const { edition, calls: n } = await buildEdition(new Date('2026-12-02T00:00:00Z'), 'test');
const fail = (m) => { console.error('FAIL:', m); process.exit(1); };
const names = edition.pulse.map((p) => p.n);
if (names.some((x) => /Main Page|XNXX|Deaths in|Search|Shooting/.test(x))) fail('filtered titles leaked: ' + names);
if (!edition.hot.biz && Object.keys(edition.hot).length) console.log('note: categories under 6 items are dropped (expected with tiny fixture)');
if (edition.top.n !== 'Warren Buffett') fail('top should be Warren Buffett, got ' + edition.top.n);
if (edition.spike.some((s) => s.s === 'Cat')) fail('flat series should not be a spike');
if (!edition.spike.length) fail('expected spikes');
console.log('pulse:', names.join(', '));
console.log('spike:', edition.spike.map((s) => s.n).join(', '));
console.log('hot categories kept:', Object.keys(edition.hot));
console.log('subrequests:', n, '| dates', edition.date, edition.spikeStart);
console.log('PASS');
