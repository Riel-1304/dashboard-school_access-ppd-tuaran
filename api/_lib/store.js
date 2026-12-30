// Data dan kawalan akses.
// Menyokong Supabase (jika SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY ditetapkan)
// dan akan jatuh balik secara automatik ke api/_data/schools.json jika belum disambung.
const crypto = require('crypto');
const bundled = require('../_data/schools.json');

const MAX_FAILS = 10;
const LOCK_MS = 15 * 60 * 1000;
const TOKEN_TTL_MS = 8 * 60 * 60 * 1000; // 8 jam

const years = (schools) => [...new Set(schools.flatMap((s) => Object.keys(s.years || {})))].sort();

/* ---------- Supabase (pilihan, aktif automatik apabila env vars ditetapkan) ---------- */
const supabaseUrl = () => String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const supabaseKey = () => String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const hasSupabase = () => Boolean(supabaseUrl() && supabaseKey());

async function supabaseFetch(path, options = {}) {
  const url = `${supabaseUrl()}/rest/v1/${path}`;
  const key = supabaseKey();
  const res = await fetch(url, {
    ...options,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Ralat Supabase (${res.status}): ${text || res.statusText}`);
  }
  if (res.status === 204 || (options.headers && String(options.headers.Prefer || '').includes('return=minimal'))) {
    return null;
  }
  return res.json();
}

async function getDataset() {
  if (!hasSupabase()) {
    return { schools: bundled, source: 'file' };
  }
  const [schoolRows, yearRows] = await Promise.all([
    supabaseFetch('schools?select=kod,nama,peringkat,jenis,prasekolah&order=kod.asc&limit=5000'),
    supabaseFetch('school_years?select=school_kod,year,data&order=year.asc&limit=50000'),
  ]);
  const map = new Map();
  for (const r of schoolRows) {
    const rec = {
      kod: r.kod,
      nama: r.nama,
      peringkat: r.peringkat || null,
      jenis: r.jenis || null,
      years: {},
    };
    if (r.prasekolah) rec.prasekolah = r.prasekolah;
    map.set(r.kod, rec);
  }
  for (const yr of yearRows) {
    const rec = map.get(yr.school_kod);
    if (rec) rec.years[String(yr.year)] = yr.data;
  }
  return { schools: [...map.values()], source: 'supabase' };
}

async function saveDataset(schools) {
  if (!hasSupabase()) {
    throw new Error('Supabase belum disambungkan. Tetapkan SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di Vercel.');
  }
  const schoolRows = schools.map((s) => ({
    kod: s.kod,
    nama: s.nama,
    peringkat: s.peringkat || null,
    jenis: s.jenis || null,
    prasekolah: s.prasekolah || null,
  }));
  const yearRows = [];
  for (const s of schools) {
    for (const [y, data] of Object.entries(s.years || {})) {
      yearRows.push({
        school_kod: s.kod,
        year: Number(y),
        data,
      });
    }
  }
  // Hantar secara kelompok supaya selamat untuk saiz payload
  const chunkSize = 200;
  for (let i = 0; i < schoolRows.length; i += chunkSize) {
    await supabaseFetch('schools?on_conflict=kod', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(schoolRows.slice(i, i + chunkSize)),
    });
  }
  for (let i = 0; i < yearRows.length; i += chunkSize) {
    await supabaseFetch('school_years?on_conflict=school_kod,year', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(yearRows.slice(i, i + chunkSize)),
    });
  }
  return { schools: schoolRows.length, yearRecords: yearRows.length };
}

/* ---------- kod & kata laluan admin ---------- */
const adminCode = () => String(process.env.ADMIN_CODE || 'X042').trim().toUpperCase();
const adminPassword = () => String(process.env.ADMIN_PASSWORD || 'adminx042');
const sessionSecret = () =>
  String(process.env.ADMIN_SESSION_SECRET || '').trim() ||
  crypto.createHash('sha256').update(`${adminCode()}:${adminPassword()}:ppdt-tuaran-v1`).digest('hex');

function safeEqual(input, expected) {
  const a = Buffer.from(String(input || ''), 'utf8');
  const b = Buffer.from(String(expected || ''), 'utf8');
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}

function isAdminCode(code) {
  return safeEqual(String(code || '').trim().toUpperCase(), adminCode());
}

function isAdminPassword(password) {
  return safeEqual(String(password || ''), adminPassword());
}

/* ---------- token sesi admin (HMAC-SHA256 tanpa storan) ---------- */
function createAdminToken() {
  const now = Date.now();
  const payload = Buffer.from(JSON.stringify({ role: 'admin', iat: now, exp: now + TOKEN_TTL_MS })).toString('base64url');
  const sig = crypto.createHmac('sha256', sessionSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', sessionSecret()).update(payload).digest('base64url');
  if (!safeEqual(sig, expectedSig)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data && data.role === 'admin' && typeof data.exp === 'number' && data.exp > Date.now();
  } catch {
    return false;
  }
}

/* ---------- had percubaan gagal (per IP, dalam ingatan) ----------
 * Usaha terbaik sahaja: ia dikira bagi setiap instans fungsi Vercel dan akan
 * set semula apabila instans dimulakan semula. */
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

module.exports = {
  getDataset,
  saveDataset,
  hasSupabase,
  isAdminCode,
  isAdminPassword,
  createAdminToken,
  verifyAdminToken,
  clientIp,
  isLocked,
  recordFail,
  years,
};
