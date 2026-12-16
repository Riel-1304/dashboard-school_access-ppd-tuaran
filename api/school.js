// Vercel serverless function: GET/POST /api/school
// Terima kod sekolah dan hanya pulangkan data sekolah itu (2023-2025).
// Tiada data sekolah lain, purata PPD atau kedudukan dihantar ke pelayar.
const schools = require('./_data/schools.json');

const YEARS = ['2023', '2024', '2025'];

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
    if (school.years[y]) years[y] = { data: school.years[y] };
  }
  return res.status(200).json({
    school: { kod: school.kod, nama: school.nama, peringkat: school.peringkat, jenis: school.jenis },
    years,
    latest: YEARS[YEARS.length - 1],
  });
};

function safeParse(s) {
  try { return JSON.parse(s); } catch { return {}; }
}
