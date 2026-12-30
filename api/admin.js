// Vercel serverless function: POST /api/admin  (hanya admin PPD)
// action: verify | list | export | save
// Keselamatan 2-langkah: memerlukan kod admin (X042) + kata laluan admin,
// atau token sesi HMAC yang sah selepas pengesahan.
const store = require('./_lib/store');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Kaedah tidak dibenarkan.' });
  }
  const body = typeof req.body === 'string' ? safeParse(req.body) : req.body || {};

  const ip = store.clientIp(req);
  if (await store.isLocked(ip)) {
    return res.status(429).json({ error: 'Terlalu banyak percubaan yang gagal. Cuba lagi selepas 15 minit.' });
  }

  // Semak token sesi atau gabungan kod + kata laluan
  const hasValidToken = Boolean(body.token && store.verifyAdminToken(body.token));
  const hasValidCreds = Boolean(store.isAdminCode(body.code) && store.isAdminPassword(body.password));

  if (body.action === 'verify') {
    if (!store.isAdminCode(body.code)) {
      await store.recordFail(ip);
      return res.status(403).json({ error: 'Kod admin tidak sah.' });
    }
    if (!store.isAdminPassword(body.password)) {
      await store.recordFail(ip);
      return res.status(403).json({ error: 'Kata laluan admin tidak tepat. Sila cuba lagi.' });
    }
    return res.status(200).json({
      ok: true,
      token: store.createAdminToken(),
      storage: store.hasSupabase() ? 'supabase' : 'file',
    });
  }

  if (!hasValidToken && !hasValidCreds) {
    await store.recordFail(ip);
    return res.status(403).json({ error: 'Sesi admin tidak sah atau telah tamat. Sila log masuk semula.' });
  }

  if (body.action === 'save') {
    if (!Array.isArray(body.schools) || !body.schools.length) {
      return res.status(400).json({ error: 'Data sekolah tidak sah atau kosong.' });
    }
    try {
      const result = await store.saveDataset(body.schools);
      return res.status(200).json({ ok: true, result, storage: 'supabase' });
    } catch (err) {
      return res.status(400).json({ error: err.message || 'Gagal menyimpan data ke Supabase.' });
    }
  }

  let ds;
  try {
    ds = await store.getDataset();
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Gagal memuatkan data.' });
  }

  switch (body.action) {
    case 'list': {
      const counts = {};
      for (const s of ds.schools) for (const y of Object.keys(s.years || {})) counts[y] = (counts[y] || 0) + 1;
      const schools = ds.schools.map((s) => {
        const ys = Object.keys(s.years || {}).sort();
        const ly = ys[ys.length - 1];
        const tarafByYear = {};
        for (const y of ys) tarafByYear[y] = s.years[y] ? (s.years[y].taraf || null) : null;
        return {
          kod: s.kod,
          nama: s.nama,
          jenis: s.jenis,
          peringkat: s.peringkat,
          latestYear: ly || null,
          taraf: ly ? s.years[ly].taraf : null,
          tarafByYear,
        };
      });
      return res.status(200).json({
        schools,
        meta: { counts, years: store.years(ds.schools), storage: ds.source || 'file' },
      });
    }
    case 'export':
      return res.status(200).json({ schools: ds.schools, storage: ds.source || 'file' });
    default:
      return res.status(400).json({ error: 'Tindakan tidak dikenali.' });
  }
};

function safeParse(s) { try { return JSON.parse(s); } catch { return {}; } }
