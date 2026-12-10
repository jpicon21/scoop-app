// The day's views from Wikimedia's 24 hourly files, for a night when the day file (pageview_complete) is late.
//
// The hourly files (dumps.wikimedia.org/other/pageviews) are out about two hours after each hour ends, and count the
// same thing as the day file's "user" edition (mobile app views under `en.m`): checked against Dec 8, 2026. What they lack is page ids, so a stitched day's new titles
// are looked up through the API instead of the database dumps (scripts/nightly.ts lookupPages).
import { spawnSync } from 'node:child_process';
import { renameSync } from 'node:fs';

/**
 * The 24 hourly files of a day (`compact`: 20261209). A file is named for the end of its hour (…-010000 holds
 * 00:00 to 01:00), so the day runs from its 01:00 file to the next day's 00:00 file.
 */
export function hourlyUrls(compact: string) {
  const day = Date.UTC(Number(compact.slice(0, 4)), Number(compact.slice(4, 6)) - 1, Number(compact.slice(6, 8)));
  return Array.from({ length: 24 }, (_, h) => {
    const t = new Date(day + (h + 1) * 3600e3).toISOString(); // 2026-12-09T01:00:00.000Z
    const ymd = t.slice(0, 10).replace(/-/g, '');
    return `https://dumps.wikimedia.org/other/pageviews/${t.slice(0, 4)}/${t.slice(0, 7)}/pageviews-${ymd}-${t.slice(11, 13)}0000.gz`;
  });
}

/**
 * Hourly rows are "domain title views bytes", English Wikipedia being `en` (desktop) and `en.m` (mobile). This keeps
 * those, totals each title over the files, and prints day-file rows ("en.wikipedia title null all views -", sorted by
 * title) for the nightly job's reader. `sort` does the totalling on disk: a day is some 100 million rows.
 */
export const STITCH = String.raw`gzip -dc "$@" | awk 'NF == 4 && ($1 == "en" || $1 == "en.m") { print $2, $3 }' | LC_ALL=C sort -t ' ' -k 1,1 -S 1G | awk '$1 != t { if (n) print "en.wikipedia", t, "null all", s, "-"; t = $1; s = 0; n = 1 } { s += $2 } END { if (n) print "en.wikipedia", t, "null all", s, "-" }'`;

/** Writes `out` (bzip2, the day file's format) from the hourly files already on disk. */
export function stitchHourly(files: string[], out: string) {
  const zip = spawnSync('lbzip2', ['--version']).error ? 'bzip2' : 'lbzip2';
  const r = spawnSync('bash', ['-o', 'pipefail', '-c', `${STITCH} | ${zip} > "$OUT"`, 'stitch', ...files], { stdio: 'inherit', env: { ...process.env, OUT: `${out}.part` } });
  if (r.status !== 0) throw new Error(`stitching the hourly files failed (exit ${r.status})`);
  renameSync(`${out}.part`, out);
}
