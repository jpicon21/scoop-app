/** Local-time Date for a YYYY-MM-DD string (avoids the UTC-midnight off-by-one). */
export const localDate = (ymd: string, addDays = 0) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d + addDays);
};
