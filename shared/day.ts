// When a day's edition goes live: 3:30 AM US Eastern (daylight saving included) on the day after the one its views
// are from, for everyone at once. The edition for Dec 4's views opens at 3:30 AM Eastern on Dec 5 (12:30 AM
// Pacific), even if it was built hours earlier. The Worker serves only editions that are out (`releasedDate`); the
// footer shows the next switch in the player's own time.

const ET = 'America/New_York';
export const RELEASE_ET = { h: 3, m: 30 };

const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** Eastern wall-clock parts of an instant. */
function etParts(ms: number) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: ET, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(ms).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, h: Number(p.hour) % 24, m: Number(p.minute) };
}
/** Minutes Eastern time is ahead of UTC at an instant (-300 in winter, -240 in summer). */
function etOffset(ms: number) {
  const { date, h, m } = etParts(ms);
  return (Date.parse(`${date}T00:00:00Z`) + (h * 60 + m) * 60e3 - Math.floor(ms / 60e3) * 60e3) / 60e3;
}
/** The instant of an Eastern wall-clock time. */
function etInstant(date: string, h: number, m: number) {
  const guess = Date.parse(`${date}T00:00:00Z`) + (h * 60 + m) * 60e3;
  const first = guess - etOffset(guess) * 60e3;
  return guess - etOffset(first) * 60e3;
}

/** When the edition for `date`'s views goes live (ms). */
export const releaseAt = (date: string) => etInstant(addDays(date, 1), RELEASE_ET.h, RELEASE_ET.m);

/** The newest edition date that's live at `now`: yesterday's (Eastern) from 3:30 AM, the day before until then. */
export function releasedDate(now = Date.now()) {
  const { date, h, m } = etParts(now);
  return addDays(date, h * 60 + m >= RELEASE_ET.h * 60 + RELEASE_ET.m ? -1 : -2);
}

/**
 * Whether the day that's live at `now` has no edition, given the newest one's date: the night's build never
 * published it (the app says so instead of offering the day before's games again).
 */
export const dayMissing = (newest: string, now = Date.now()) => newest < releasedDate(now);

/** The next switch to a new day after `now` (ms). */
export const nextRelease = (now = Date.now()) => releaseAt(addDays(releasedDate(now), 1));
