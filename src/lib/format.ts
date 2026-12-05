/** Local-time Date for a YYYY-MM-DD string (avoids the UTC-midnight off-by-one). */
export const localDate = (ymd: string, addDays = 0) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d + addDays);
};

/** The first edition (Dec 3's views, out Dec 4) is Vol. I, No. 1. */
const FIRST_EDITION = '2026-12-03';
/** An edition's issue number, counted from the first: it changes when the edition does (3:15 AM Eastern), not at midnight. */
export function issueNo(editionDate: string) {
  return Math.max(1, Math.round((Date.parse(`${editionDate}T00:00:00Z`) - Date.parse(`${FIRST_EDITION}T00:00:00Z`)) / 864e5) + 1);
}
