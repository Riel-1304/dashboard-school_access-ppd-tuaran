// Vercel serverless function: GET/POST /api/school
// Terima kod sekolah dan hanya pulangkan data sekolah itu (2023-2025)
// + angka agregat PPD (purata, kedudukan, peratusan) tanpa mendedahkan sekolah lain.
const schools = require('./_data/schools.json');

const YEARS = ['2023', '2024', '2025'];
const KEYS = ['std5', 'km', 'peningkatan', 'skpk', 'pengurusan', 'pencerapan', 'kekuatan', 'pengurusanKami'];

const valid = (v) => typeof v === 'number' && Number.isFinite(v);
const r2 = (n) => Math.round(n * 100) / 100;

// Dikira sekali sahaja semasa fungsi dimulakan: nilai setiap kunci bagi setiap tahun.
const pool = {};
for (const y of YEARS) {
  pool[y] = {};
  for (const k of KEYS) {
    pool[y][k] = schools.map((s) => s.years[y] && s.years[y][k]).filter(valid);
  }
}

function statsFor(year, data) {
  const stats = {};
  for (const k of KEYS) {
    const vals = pool[year][k];
    const mine = data[k];
    const avg = vals.length ? r2(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
    let rank = null, percentile = null;
    if (valid(mine)) {
      const above = vals.filter((v) => v > mine).length;
      const below = vals.filter((v) => v < mine).length;
      rank = 1 + above;
      percentile = vals.length > 1 ? Math.round((below / (vals.length - 1)) * 100) : 100;
    }
    stats[k] = { avg, rank, total: vals.length, percentile };
  }
  return stats;
}

module.exports = (req, res) => {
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

  kod = String(kod || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!/^[A-Z0-9]{5,12}$/.test(kod)) {
    return res.status(400).json({ error: 'Format kod sekolah tidak sah. Contoh: XBA4303.' });
  }
  const school = schools.find((s) => s.kod === kod);
  if (!school) {
    return res.status(404).json({ error: 'Kod sekolah tidak dijumpai dalam PPD Tuaran. Semak semula kod anda.' });
  }

  const years = {};
  for (const y of YEARS) {
    const data = school.years[y];
    if (data) years[y] = { data, stats: statsFor(y, data), totalSchools: pool[y].std5.length };
  }
  return res.status(200).json({
    school: { kod: school.kod, nama: school.nama, peringkat: school.peringkat, jenis: school.jenis },
    years,
    latest: YEARS[YEARS.length - 1],
    totalSchools: schools.length,
  });
};

function safeParse(s) {
  try { return JSON.parse(s); } catch { return {}; }
}
