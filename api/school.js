// Vercel serverless function: GET/POST /api/school
// Terima kod sekolah dan hanya pulangkan data sekolah itu.
// Jika kod ialah kod admin, pulangkan {role:'admin'} (tiada data sekolah).
// Tiada data sekolah lain, purata PPD atau kedudukan dihantar ke pelayar.
const store = require('./_lib/store');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  let kod = '';
  if (req.method === 'POST') {
    const body = typeof req.body === 'string' ? safeParse(req.body) : req.body || {};
    kod = body.kod;
  } else if (req.method === 'GET') {
    kod = req.query && req.query.kod;
  } else {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Kaedah tidak dibenarkan.' });
  }

  const ip = store.clientIp(req);
  if (await store.isLocked(ip)) {
    return res.status(429).json({ error: 'Terlalu banyak percubaan yang gagal. Cuba lagi selepas 15 minit.' });
  }

  kod = String(kod || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!/^[A-Z0-9]{5,12}$/.test(kod)) {
    return res.status(400).json({ error: 'Format kod sekolah tidak sah. Contoh: XBA4303.' });
  }
  if (store.isAdminCode(kod)) {
    return res.status(200).json({ role: 'admin' });
  }

  const ds = await store.getDataset();
  const school = ds.schools.find((s) => s.kod === kod);
  if (!school) {
    await store.recordFail(ip);
    return res.status(404).json({ error: 'Kod sekolah tidak dijumpai dalam PPD Tuaran. Semak semula kod anda.' });
  }

  const yrs = Object.keys(school.years).sort();
  const years = {};
  for (const y of yrs) years[y] = { data: school.years[y] };
  return res.status(200).json({
    role: 'school',
    school: { kod: school.kod, nama: school.nama, peringkat: school.peringkat, jenis: school.jenis, prasekolah: school.prasekolah || null },
    years,
    allYears: store.years(ds.schools),
    latest: yrs[yrs.length - 1],
  });
};

function safeParse(s) {
  try { return JSON.parse(s); } catch { return {}; }
}
