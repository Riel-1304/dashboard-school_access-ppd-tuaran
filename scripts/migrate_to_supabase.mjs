/**
 * Muat naik api/_data/schools.json ke Supabase (tanpa perlu npm install).
 *
 * Cara guna:
 *   SUPABASE_URL="https://xxxx.supabase.co" \
 *   SUPABASE_SERVICE_ROLE_KEY="eyJ..." \
 *   node scripts/migrate_to_supabase.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataPath = path.join(__dirname, '..', 'api', '_data', 'schools.json');

const url = String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

if (!url || !key) {
  console.error('Ralat: Sila tetapkan SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY dahulu.');
  process.exit(1);
}

async function upsert(table, conflictCols, rows) {
  const chunkSize = 200;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const res = await fetch(`${url}/rest/v1/${table}?on_conflict=${conflictCols}`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify(chunk),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Gagal menulis ke ${table} (${res.status}): ${txt}`);
    }
  }
}

async function main() {
  const schools = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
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

  console.log(`Memuat naik ${schoolRows.length} sekolah dan ${yearRows.length} rekod tahunan ke Supabase...`);
  await upsert('schools', 'kod', schoolRows);
  await upsert('school_years', 'school_kod,year', yearRows);
  console.log('Selesai! Semua data berjaya disimpan ke Supabase.');
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
