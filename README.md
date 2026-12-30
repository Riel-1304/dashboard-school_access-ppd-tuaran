# Dashboard Prestasi Sekolah - PPD Tuaran

Sekolah masukkan **kod sekolah** (cth. `XBA4303`) dan hanya data sekolah itu dipaparkan.
Admin PPD masukkan **kod admin** (`X042`) diikuti **kata laluan admin** untuk mencari sekolah, melihat statistik keseluruhan dan mengemas kini data.

## Storan Data
Dashboard ini menyokong **dua mod secara automatik**:
1. **Supabase (disyorkan, pelan percuma):** Jika `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` ditetapkan di Vercel, dashboard membaca dan menyimpan terus ke pangkalan data Supabase. Admin boleh kemas kini fail Excel dan klik **Simpan ke Supabase** tanpa perlu upload fail ke GitHub!
2. **Fail JSON (lalai/sandaran):** Jika pemboleh ubah Supabase belum ditetapkan, dashboard secara automatik guna fail `api/_data/schools.json`.

## Struktur
- `public/index.html` - antaramuka log masuk 2 tab (**Sekolah** & **Admin PPD**) + dashboard sekolah (HTML/CSS/JS tanpa framework)
- `public/admin.js` - panel admin: senarai sekolah, statistik keseluruhan, kemas kini data (terus ke Supabase atau muat turun JSON)
- `public/js/import-parser.js` - membaca fail Excel 2023 / 2024 / 2025 dan menggabungkannya dengan data semasa
- `public/vendor/xlsx.mini.min.js` - SheetJS (Apache-2.0), untuk membaca .xlsx di pelayar admin
- `api/school.js` - kod sekolah -> data sekolah itu sahaja. Kod admin -> `{ role: 'admin', requirePassword: true }` (jika ditaip pada tab Sekolah, pengguna dialihkan terus ke tab Admin).
- `api/admin.js` - pengesahan kata laluan admin (`verify`), token sesi HMAC, senarai sekolah (`list`), eksport (`export`) dan simpan terus ke Supabase (`save`).
- `api/_lib/store.js` - sambungan Supabase / jatuh balik `schools.json`, semakan kod & kata laluan admin, token sesi HMAC.
- `api/_data/schools.json` - data semua sekolah (digunakan jika Supabase belum disambung & sebagai data awal migrasi).
- `supabase/schema.sql` - skema jadual PostgreSQL untuk dijalankan di Supabase SQL Editor.
- `scripts/migrate_to_supabase.mjs` - skrip sekali jalan untuk memindahkan `schools.json` ke Supabase.
- `scripts/build_data.py` - jana `schools.json` daripada 3 fail Excel (pilihan, untuk sandaran).

## Log Masuk Admin PPD (Tab Admin PPD)
1. Pilih tab **Admin PPD** pada skrin log masuk.
2. Masukkan kod admin: **`X042`** (boleh ditukar melalui env var `ADMIN_CODE`).
3. Masukkan kata laluan admin: **`adminx042`** (boleh ditukar melalui env var `ADMIN_PASSWORD`).
4. Selepas disahkan, pelayan mengeluarkan token sesi bertandatangan (sah 8 jam). Kata laluan **tidak** disimpan di pelayar.

Selepas 10 percubaan gagal, alamat IP disekat 15 minit (usaha terbaik dalam ingatan fungsi serverless).

## Panduan Ringkas Supabase (Percuma)
1. Daftar akaun percuma di https://supabase.com dan cipta projek baharu (pilih rantau **Singapore / Southeast Asia** untuk laju di Malaysia).
2. Buka **SQL Editor** -> **New query**, tampal kandungan fail `supabase/schema.sql`, dan klik **Run**.
3. Pergi ke **Project Settings** -> **API** dan salin:
   - **Project URL** (`SUPABASE_URL`)
   - **service_role** secret key (`SUPABASE_SERVICE_ROLE_KEY` — **jangan** guna di frontend atau commit ke GitHub!)
4. Muat naik data sedia ada ke Supabase dari terminal:
   ```bash
   SUPABASE_URL="https://xxxx.supabase.co" \
   SUPABASE_SERVICE_ROLE_KEY="eyJ..." \
   node scripts/migrate_to_supabase.mjs
   ```
5. Di **Vercel -> Project Settings -> Environment Variables**, tambah:
   - `ADMIN_CODE` = `X042`
   - `ADMIN_PASSWORD` = `adminx042` (disyorkan tukar kepada kata laluan lebih kuat selepas ujian)
   - `ADMIN_SESSION_SECRET` = teks rawak panjang
   - `SUPABASE_URL` = Project URL anda
   - `SUPABASE_SERVICE_ROLE_KEY` = service_role key anda
6. Redeploy projek di Vercel. Buka **Admin -> Kemas Kini Data** — anda akan nampak lencana **Storan aktif: Supabase** dan butang **Simpan ke Supabase**!

## Deploy di Vercel
1. Push folder ini ke GitHub (guna repositori **peribadi / private**).
2. Vercel -> Add New Project -> pilih repo. Framework Preset: **Other**. Biar Build Command kosong.
3. Setiap `git push` atau commit di GitHub akan deploy semula secara automatik.

## Ujian setempat
`npm i -g vercel` kemudian `vercel dev`
