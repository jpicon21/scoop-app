// Google Trends and Bluesky for the nightly job (scripts/social.ts): reading the RSS feed, matching searches to
// Wikipedia articles, and picking the headlines that go to Claude for a spike's hints.
import { describe, expect, it } from 'vitest';
import { headlinesFor, parseTrendsRss, sameTopic, trafficOf, type SearchTrend } from '../scripts/social';

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:ht="https://trends.google.com/trending/rss" version="2.0"><channel>
  <title>Daily Search Trends</title>
  <item>
    <title>palworld 1.1 update</title>
    <ht:approx_traffic>200+</ht:approx_traffic>
    <ht:news_item><ht:news_item_title>Palworld&#39;s 1.1 update adds raids &amp; more</ht:news_item_title><ht:news_item_snippet/></ht:news_item>
  </item>
  <item>
    <title>beyond the spider verse</title>
    <ht:approx_traffic>50K+</ht:approx_traffic>
    <ht:news_item><ht:news_item_title>New trailer drops for the next Spider-Verse film</ht:news_item_title></ht:news_item>
    <ht:news_item><ht:news_item_title>Release date confirmed</ht:news_item_title></ht:news_item>
  </item>
  <item><title>gasparilla bowl</title><ht:approx_traffic>1M+</ht:approx_traffic></item>
</channel></rss>`;

describe('Google Trends RSS', () => {
  it('reads each search with its traffic and headlines, most searched first', () => {
    expect(parseTrendsRss(RSS)).toEqual([
      { q: 'gasparilla bowl', traffic: 1e6, news: [] },
      { q: 'beyond the spider verse', traffic: 50e3, news: ['New trailer drops for the next Spider-Verse film', 'Release date confirmed'] },
      { q: 'palworld 1.1 update', traffic: 200, news: ["Palworld's 1.1 update adds raids & more"] },
    ]);
    expect(parseTrendsRss('<rss><channel><title>Daily Search Trends</title></channel></rss>')).toEqual([]);
  });
  it('reads traffic', () => expect(['200+', '2K+', '1.5M+', '10,000+', ''].map(trafficOf)).toEqual([200, 2000, 1.5e6, 10000, 0]));
});

describe('matching a search to its article', () => {
  it('needs every word of one in the other', () => {
    expect(sameTopic('palworld 1.1 update', 'Palworld')).toBe(true);
    expect(sameTopic('beyond the spider verse', 'Spider-Man:_Beyond_the_Spider-Verse')).toBe(true);
    expect(sameTopic('gasparilla bowl', 'Gasparilla Bowl')).toBe(true);
    expect(sameTopic('the bear', 'The_Bear_(TV_series)')).toBe(true);
    expect(sameTopic('Beyoncé tour', 'Beyonce')).toBe(true);
    expect(sameTopic('bills vs rams', '2026_Buffalo_Bills_season')).toBe(false);
    expect(sameTopic('ai powered cyber espionage china', 'Cyberwarfare_by_China')).toBe(false);
    expect(sameTopic('it', 'It_(2017_film)')).toBe(false); // too short to trust
  });
});

describe('headlines for a spike', () => {
  const google = new Map<string, SearchTrend>([['Avengers:_Doomsday', { q: 'avengers doomsday', traffic: 500e3, news: ['Doomsday trailer leaks', 'Cast list revealed', 'Box office tracking', 'A fourth'] }]]);
  const bluesky = ['Avengers: Doomsday surprise characters reported', 'Hanukkah begins', 'Doomsday clock moves'];
  it("takes Google's news for its article, then Bluesky trends that name it", () => {
    expect(headlinesFor('Avengers: Doomsday', 'Avengers:_Doomsday', google, bluesky)).toEqual(['Doomsday trailer leaks', 'Cast list revealed', 'Box office tracking', 'Avengers: Doomsday surprise characters reported']);
    expect(headlinesFor('Hanukkah', 'Hanukkah', google, bluesky)).toEqual(['Hanukkah begins']);
    expect(headlinesFor('Taylor Swift', 'Taylor_Swift', google, bluesky)).toEqual([]);
  });
});
