/** Local-time Date for a YYYY-MM-DD string (avoids the UTC-midnight off-by-one). */
export const localDate = (ymd: string, addDays = 0) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d + addDays);
};

/** The first edition: December 4, 2026 is Vol. I, No. 1. */
const LAUNCH = new Date(2026, 11, 4);
/** Today's issue number (local day), counted from the first edition. */
export function issueNo(now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(1, Math.round((+today - +LAUNCH) / 864e5) + 1);
}
