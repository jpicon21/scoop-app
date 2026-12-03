// Builds an edition now instead of waiting for the daily schedule.
// Usage: SCOOP_URL=https://scoop.<you>.workers.dev ADMIN_TOKEN=... npm run build-edition [-- 2026-12-02]
const base = process.env.SCOOP_URL, token = process.env.ADMIN_TOKEN, date = process.argv[2];
if (!base || !token) { console.error('Set SCOOP_URL and ADMIN_TOKEN'); process.exit(1); }
const r = await fetch(`${base}/api/admin/build${date ? `?date=${date}` : ''}`, { method: 'POST', headers: { authorization: `Bearer ${token}` } });
console.log(r.status, await r.text());
