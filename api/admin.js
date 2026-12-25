// Vercel serverless function: POST /api/admin  (hanya admin)
// action: list | export  (baca sahaja; kemas kini data dibuat melalui GitHub)
const store = require('./_lib/store');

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

  const ds = await store.getDataset();
  switch (body.action) {
    case 'list': {
      const counts = {};
      for (const s of ds.schools) for (const y of Object.keys(s.years)) counts[y] = (counts[y] || 0) + 1;
      const schools = ds.schools.map((s) => {
        const ys = Object.keys(s.years).sort();
        const ly = ys[ys.length - 1];
        return { kod: s.kod, nama: s.nama, jenis: s.jenis, peringkat: s.peringkat, latestYear: ly || null, taraf: ly ? s.years[ly].taraf : null };
      });
      return res.status(200).json({ schools, meta: { counts, years: store.years(ds.schools) } });
    }
    case 'export':
      return res.status(200).json({ schools: ds.schools });
    default:
      return res.status(400).json({ error: 'Tindakan tidak dikenali.' });
  }
};

function safeParse(s) { try { return JSON.parse(s); } catch { return {}; } }
