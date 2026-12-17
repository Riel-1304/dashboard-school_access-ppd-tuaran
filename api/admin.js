// Vercel serverless function: POST /api/admin  (hanya admin)
// action: list | import | export | restore
const store = require('./_lib/store');

const NUM_KEYS = ['std5', 'km', 'skpk', 'pengurusan', 'pencerapan', 'kekuatan', 'pengurusanKami'];
const TXT_KEYS = ['taraf', 'tarafSekolah'];
const MAX_UPLOADS = 6, MAX_ROWS = 600;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clipText = (v, n) => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, n) : null);

function sanitizeRow(r, i) {
  if (!r || typeof r !== 'object') throw new Error(`Baris ${i + 1} tidak sah.`);
  const kod = String(r.kod || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{5,12}$/.test(kod)) throw new Error(`Kod sekolah tidak sah pada baris ${i + 1}: "${kod}".`);
  const d = r.data && typeof r.data === 'object' ? r.data : {};
  const data = {};
  for (const k of NUM_KEYS) {
    const v = d[k];
    if (v === null || v === undefined) { data[k] = null; continue; }
    if (!isNum(v) || v < 0 || v > 100.5) throw new Error(`Nilai ${k} tidak sah untuk ${kod} (${v}). Skor mesti antara 0 dan 100.`);
    data[k] = Math.round(v * 100) / 100;
  }
  const p = d.peningkatan;
  if (p === null || p === undefined) data.peningkatan = null;
  else if (!isNum(p) || p < -100 || p > 1000) throw new Error(`Nilai peningkatan tidak sah untuk ${kod} (${p}).`);
  else data.peningkatan = Math.round(p * 100) / 100;
  for (const k of TXT_KEYS) data[k] = clipText(d[k], 40);
  data.pengesahan = d.pengesahan === 'YA' || d.pengesahan === 'TIDAK' ? d.pengesahan : null;
  return { kod, nama: clipText(r.nama, 200), peringkat: clipText(r.peringkat, 30), jenis: clipText(r.jenis, 40), data };
}

const deriveJenis = (n) => {
  const t = String(n || '').toUpperCase();
  if (t.startsWith('SEKOLAH MENENGAH KEBANGSAAN')) return 'SMK';
  if (t.startsWith('SEKOLAH JENIS KEBANGSAAN (CINA)')) return 'SJK(C)';
  if (t.startsWith('SEKOLAH JENIS KEBANGSAAN (TAMIL)')) return 'SJK(T)';
  if (t.startsWith('SEKOLAH KEBANGSAAN')) return 'SK';
  return 'Lain-lain';
};
const derivePeringkat = (j) => (j === 'SMK' ? 'MENENGAH' : 'RENDAH');

function merge(schools, uploads) {
  const map = new Map(schools.map((s) => [s.kod, JSON.parse(JSON.stringify(s))]));
  const summary = [];
  for (const up of uploads) {
    let updated = 0, added = 0;
    for (const r of up.rows) {
      let s = map.get(r.kod);
      if (!s) {
        const jenis = r.jenis || deriveJenis(r.nama);
        s = { kod: r.kod, nama: r.nama || r.kod, peringkat: r.peringkat || derivePeringkat(jenis), jenis, years: {} };
        map.set(r.kod, s); added++;
      } else {
        const latest = Object.keys(s.years).sort().pop() || '0';
        if (up.year >= latest) { // kemas kini maklumat sekolah hanya daripada fail tahun terkini
          if (r.nama) s.nama = r.nama;
          if (r.jenis) s.jenis = r.jenis;
          if (r.peringkat) s.peringkat = r.peringkat;
        }
      }
      s.years[up.year] = r.data; updated++;
    }
    summary.push({ year: up.year, updated, added });
  }
  return { schools: [...map.values()], summary };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Kaedah tidak dibenarkan.' }); }
  const body = typeof req.body === 'string' ? safeParse(req.body) : req.body || {};

  const ip = store.clientIp(req);
  if (await store.isLocked(ip)) return res.status(429).json({ error: 'Terlalu banyak percubaan yang gagal. Cuba lagi selepas 15 minit.' });
  if (!store.isAdminCode(body.code)) {
    await store.recordFail(ip);
    return res.status(403).json({ error: 'Kod admin tidak sah.' });
  }

  try {
    switch (body.action) {
      case 'list': {
        const ds = await store.getDataset(true);
        const counts = {};
        for (const s of ds.schools) for (const y of Object.keys(s.years)) counts[y] = (counts[y] || 0) + 1;
        const schools = ds.schools.map((s) => {
          const ys = Object.keys(s.years).sort();
          const ly = ys[ys.length - 1];
          return { kod: s.kod, nama: s.nama, jenis: s.jenis, peringkat: s.peringkat, latestYear: ly || null, taraf: ly ? s.years[ly].taraf : null };
        });
        return res.status(200).json({
          schools,
          meta: { counts, years: store.years(ds.schools), updatedAt: ds.updatedAt, source: ds.source, storage: store.storageConfigured(), canRestore: await store.hasPrevious() },
        });
      }
      case 'export': {
        const ds = await store.getDataset(true);
        return res.status(200).json({ schools: ds.schools, updatedAt: ds.updatedAt });
      }
      case 'import': {
        if (!store.storageConfigured()) {
          return res.status(503).json({ error: 'Storan belum disediakan. Sambungkan Upstash Redis di Vercel (lihat panduan di halaman Muat Naik Data) sebelum menyimpan data.' });
        }
        const ups = Array.isArray(body.uploads) ? body.uploads : [];
        if (!ups.length || ups.length > MAX_UPLOADS) throw new Error('Senarai fail tidak sah.');
        const seenYears = new Set();
        const uploads = ups.map((u, i) => {
          const year = String(u && u.year || '');
          if (!/^20\d\d$/.test(year)) throw new Error(`Tahun fail ${i + 1} tidak sah.`);
          if (seenYears.has(year)) throw new Error(`Tahun ${year} dipilih lebih daripada sekali.`);
          seenYears.add(year);
          if (!Array.isArray(u.rows) || !u.rows.length || u.rows.length > MAX_ROWS) throw new Error(`Data fail ${year} tidak sah.`);
          return { year, rows: u.rows.map(sanitizeRow) };
        });
        const ds = await store.getDataset(true);
        const { schools, summary } = merge(ds.schools, uploads);
        const updatedAt = await store.saveDataset(schools);
        return res.status(200).json({ ok: true, summary, updatedAt });
      }
      case 'restore': {
        if (!store.storageConfigured()) return res.status(503).json({ error: 'Storan belum disediakan.' });
        const at = await store.restorePrevious();
        if (!at) return res.status(404).json({ error: 'Tiada versi sebelumnya untuk dipulihkan.' });
        return res.status(200).json({ ok: true, updatedAt: at });
      }
      default:
        return res.status(400).json({ error: 'Tindakan tidak dikenali.' });
    }
  } catch (e) {
    const user = /tidak sah|Nilai|Kod sekolah|Tahun|Data fail|Senarai fail/.test(e.message);
    if (!user) console.error('admin error:', e.message);
    return res.status(user ? 400 : 500).json({ error: user ? e.message : 'Ralat pelayan. Cuba lagi sebentar.' });
  }
};

function safeParse(s) { try { return JSON.parse(s); } catch { return {}; } }
