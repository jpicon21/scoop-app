// Twitch for What's Hot: the nightly tally of the Worker's hourly snapshots (scripts/twitch.ts; the snapshot is in tests/worker).
import { describe, expect, it } from 'vitest';
import { MIN_SNAPS, parseTwitchNames, streamerItem, tallyTwitch, type TwitchSnap } from '../scripts/twitch';
import { HOT_HELP, hotListName, prepHot } from '../shared/game';

describe("the day's streamers", () => {
  const snap = (at: string, live: [string, string, number][]): TwitchSnap => ({ at, live });

  it('ranks channels by hours watched: viewers summed over the hours, scaled up for hours missed', () => {
    const day = Array.from({ length: 12 }, (_, h) => snap(`2026-12-03T${String(h).padStart(2, '0')}:15Z`, [
      ['xqc', 'xQc', 1000],
      ...(h < 3 ? [['kaicenat', h === 2 ? 'KaiCenat' : 'kaicenat', 20000] as [string, string, number]] : []),
    ]));
    const s = tallyTwitch(day);
    // 12 of 24 hours: each hour seen stands for two
    expect(s).toEqual([{ login: 'kaicenat', name: 'KaiCenat', v: 120000 }, { login: 'xqc', name: 'xQc', v: 24000 }]);
    expect(MIN_SNAPS).toBeLessThanOrEqual(24);
  });

  it("names a channel the way people do: Wikidata's name, else the display name, else the login", () => {
    const names = parseTwitchNames([
      { i: { value: 'http://www.wikidata.org/entity/Q1' }, id: { value: 'Zackrawrr' }, l: { value: 'Asmongold' }, as: { value: 'Zack\u001fZackrawrr\u001fThe Roach King' } },
      { i: { value: 'http://www.wikidata.org/entity/Q2' }, id: { value: 'kaicenat' }, l: { value: 'Kai Cenat' } },
    ]);
    expect(names.zackrawrr).toEqual({ q: 'Q1', names: ['Asmongold', 'Zack', 'Zackrawrr', 'The Roach King'] });
    expect(streamerItem({ login: 'zackrawrr', name: 'zackrawrr', v: 5 }, names.zackrawrr, ['Asmon']))
      .toEqual({ n: 'Asmongold', v: 5, a: ['zackrawrr', 'Zack', 'The Roach King', 'Asmon'] });
    expect(streamerItem({ login: 'kaicenat', name: 'KaiCenat', v: 9 }, names.kaicenat)).toEqual({ n: 'Kai Cenat', v: 9 }); // same name once spaces go
    expect(streamerItem({ login: 'xqc', name: 'xQc', v: 3 })).toEqual({ n: 'xQc', v: 3 });
    expect(streamerItem({ login: 'hanryang1125', name: '풍월량', v: 2 })).toEqual({ n: 'hanryang1125', v: 2 }); // a name in another script can't be typed into a match
  });

  it('matches what players type', () => {
    const list = prepHot({ twitch: [streamerItem({ login: 'zackrawrr', name: 'zackrawrr', v: 5 }, { names: ['Asmongold', 'Zack'] }), streamerItem({ login: 'kaicenat', name: 'KaiCenat', v: 9 })] }).twitch;
    const keys = Object.fromEntries(list.map((x) => [x.n, x.keys]));
    expect(keys.Asmongold).toEqual(expect.arrayContaining(['asmongold', 'zackrawrr', 'zack']));
    expect(keys.KaiCenat).toContain('kaicenat'); // "Kai Cenat" typed with a space
  });

  it('says how the question is ranked', () => {
    expect(HOT_HELP.twitch).toMatch(/hours people watched them yesterday/);
    expect(hotListName('twitch')).toBe("on yesterday's most-watched list");
  });
});
