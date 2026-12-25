// Data dan kawalan akses. Tiada pangkalan data: data ialah api/_data/schools.json
// (dikemas kini oleh admin melalui GitHub, lihat halaman Kemas Kini Data).
const crypto = require('crypto');
const bundled = require('../_data/schools.json');

const MAX_FAILS = 10;
const LOCK_MS = 15 * 60 * 1000;

const years = (schools) => [...new Set(schools.flatMap((s) => Object.keys(s.years || {})))].sort();
async function getDataset() { return { schools: bundled }; }

/* ---------- kod admin ---------- */
const adminCode = () => String(process.env.ADMIN_CODE || 'PPDX042').trim().toUpperCase();
function isAdminCode(code) {
  const a = Buffer.from(String(code || '').trim().toUpperCase());
  const b = Buffer.from(adminCode());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/* ---------- had percubaan gagal (per IP, dalam ingatan) ----------
 * Usaha terbaik sahaja: ia dikira bagi setiap instans fungsi Vercel dan akan
 * set semula apabila instans dimulakan semula. Kod admin yang panjang tetap
 * perlu untuk perlindungan sebenar. */
const fails = new Map();
const clientIp = (req) => String((req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip'])) || 'unknown').split(',')[0].trim();
async function isLocked(ip) {
  const e = fails.get(ip);
  if (!e) return false;
  if (Date.now() - e.first > LOCK_MS) { fails.delete(ip); return false; }
  return e.n >= MAX_FAILS;
}
async function recordFail(ip) {
  const now = Date.now();
  if (fails.size > 2000) for (const [k, v] of fails) if (now - v.first > LOCK_MS) fails.delete(k);
  const e = fails.get(ip);
  if (!e || now - e.first > LOCK_MS) fails.set(ip, { n: 1, first: now });
  else e.n++;
}

module.exports = { getDataset, isAdminCode, clientIp, isLocked, recordFail, years };
