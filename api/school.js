// Vercel serverless function: GET/POST /api/school
// Menerima kod sekolah, dan hanya memulangkan data sekolah itu sahaja
// + angka agregat PPD (purata, kedudukan, taburan taraf) tanpa mendedahkan sekolah lain.
const schools = require('./_data/schools.json');

const METRICS = [
  { key: 'std5', label: 'Skor Keseluruhan Standard 5' },
  { key: 'kmNow', label: 'Kemenjadian Murid' },
  { key: 'pengurusan', label: 'Skor Pengurusan (Standard 1 - 3.3)' },
  { key: 'pencerapan', label: 'Skor Pencerapan Akhir' },
  { key: 'skpk', label: 'Skor SKPK' },
  { key: 'skpm', label: 'Skor SKPM Kualiti@Sekolah' },
];
const ALL_KEYS = ['std5', 'kmPrev', 'kmNow', 'peningkatan', 'skpk', 'pengurusan', 'pencerapan', 'skpm'];
const TARAF_ORDER = ['CEMERLANG K1', 'CEMERLANG K2', 'BAIK K1', 'BAIK K2', 'BAIK K3', 'SEDERHANA'];

const valid = (v) => typeof v === 'number' && Number.isFinite(v);
const r2 = (n) => Math.round(n * 100) / 100;

function buildAggregates(school) {
  const stats = {};
  for (const key of ALL_KEYS) {
    const vals = schools.map((s) => s[key]).filter(valid);
    const mine = school[key];
    const avg = vals.length ? r2(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
    let rank = null, percentile = null, above = null, below = null;
    if (valid(mine)) {
      above = vals.filter((v) => v > mine).length;
      below = vals.filter((v) => v < mine).length;
      rank = 1 + above;
      percentile = vals.length > 1 ? Math.round((below / (vals.length - 1)) * 100) : 100;
    }
    stats[key] = { avg, rank, total: vals.length, percentile, above, below };
  }
  const taraf = TARAF_ORDER.map((t) => ({ taraf: t, count: schools.filter((s) => s.taraf === t).length }));
  return { totalSchools: schools.length, stats, taraf };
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
    return res.status(400).json({ error: 'Format kod sekolah tidak sah. Contoh: XBAxxxx.' });
  }
  const school = schools.find((s) => s.kod === kod);
  if (!school) {
    return res.status(404).json({ error: 'Kod sekolah tidak dijumpai dalam PPD Tuaran. Semak semula kod anda.' });
  }
  return res.status(200).json({
    school,
    metrics: METRICS,
    district: buildAggregates(school),
  });
};

function safeParse(s) {
  try { return JSON.parse(s); } catch { return {}; }
}
