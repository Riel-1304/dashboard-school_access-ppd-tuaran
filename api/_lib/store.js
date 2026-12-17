// Storan data + kawalan akses.
// Data asal ada dalam api/_data/schools.json (baca sahaja). Apabila Upstash Redis
// disambungkan (env UPSTASH_REDIS_REST_URL/TOKEN atau KV_REST_API_URL/TOKEN),
// data yang dimuat naik admin disimpan di sana dan digunakan menggantikan data asal.
const crypto = require('crypto');
const bundled = require('../_data/schools.json');

const KEY = 'ppdt:data';
const PREV = 'ppdt:prev';
const MAX_FAILS = 10;
const LOCK_SECONDS = 900;

function conf() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}
const storageConfigured = () => !!conf();

async function cmd(args) {
  const c = conf();
  const res = await fetch(c.url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  let j = {};
  try { j = await res.json(); } catch (e) { /* ignore */ }
  if (!res.ok || j.error) throw new Error(j.error || `Redis ${res.status}`);
  return j.result;
}

const years = (schools) => [...new Set(schools.flatMap((s) => Object.keys(s.years || {})))].sort();

// strict=true: jika Redis dikonfigurasi tetapi gagal, lontar ralat (untuk operasi admin).
async function getDataset(strict) {
  if (!conf()) return { schools: bundled, updatedAt: null, source: 'bundled' };
  try {
    const raw = await cmd(['GET', KEY]);
    if (raw) {
      const d = JSON.parse(raw);
      if (Array.isArray(d.schools)) return { schools: d.schools, updatedAt: d.updatedAt || null, source: 'redis' };
    }
    return { schools: bundled, updatedAt: null, source: 'bundled' };
  } catch (e) {
    console.error('getDataset gagal:', e.message);
    if (strict) throw e;
    return { schools: bundled, updatedAt: null, source: 'bundled' };
  }
}

async function saveDataset(schools) {
  const cur = await getDataset(true);
  await cmd(['SET', PREV, JSON.stringify({ schools: cur.schools, updatedAt: cur.updatedAt })]);
  const updatedAt = new Date().toISOString();
  await cmd(['SET', KEY, JSON.stringify({ schools, updatedAt })]);
  return updatedAt;
}

async function hasPrevious() {
  if (!conf()) return false;
  try { return (await cmd(['EXISTS', PREV])) === 1; } catch (e) { return false; }
}

async function restorePrevious() {
  const prevRaw = await cmd(['GET', PREV]);
  if (!prevRaw) return null;
  const prev = JSON.parse(prevRaw);
  const cur = await getDataset(true);
  await cmd(['SET', PREV, JSON.stringify({ schools: cur.schools, updatedAt: cur.updatedAt })]);
  const updatedAt = new Date().toISOString();
  await cmd(['SET', KEY, JSON.stringify({ schools: prev.schools, updatedAt })]);
  return updatedAt;
}

/* ---------- kod admin ---------- */
const adminCode = () => String(process.env.ADMIN_CODE || 'PPDX042').trim().toUpperCase();
function isAdminCode(code) {
  const a = Buffer.from(String(code || '').trim().toUpperCase());
  const b = Buffer.from(adminCode());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/* ---------- had percubaan gagal (per IP) ---------- */
const clientIp = (req) => String((req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip'])) || 'unknown').split(',')[0].trim();
async function isLocked(ip) {
  if (!conf()) return false;
  try { return Number(await cmd(['GET', `ppdt:fail:${ip}`]) || 0) >= MAX_FAILS; } catch (e) { return false; }
}
async function recordFail(ip) {
  if (!conf()) return;
  try {
    const k = `ppdt:fail:${ip}`;
    const n = await cmd(['INCR', k]);
    if (n === 1) await cmd(['EXPIRE', k, LOCK_SECONDS]);
  } catch (e) { /* abaikan */ }
}

module.exports = { getDataset, saveDataset, restorePrevious, hasPrevious, storageConfigured, isAdminCode, clientIp, isLocked, recordFail, years };
