# Dashboard Prestasi Sekolah - PPD Tuaran

Sekolah masukkan **kod sekolah** (cth. `XBA4303`) dan hanya data sekolah itu dipaparkan.
Admin PPD masukkan **kod admin** untuk mencari sekolah dan memuat naik fail Excel.

## Struktur
- `public/index.html` - log masuk kod + dashboard sekolah (HTML/CSS/JS tanpa framework)
- `public/admin.js` - panel admin: senarai sekolah (carian + tapisan), statistik keseluruhan dan muat naik Excel
- `public/js/import-parser.js` - menukar fail Excel 2023 / 2024 / 2025 kepada data seragam
- `public/vendor/xlsx.mini.min.js` - SheetJS (Apache-2.0), digunakan untuk membaca .xlsx di pelayar admin
- `api/school.js` - fungsi Vercel: kod sekolah -> data sekolah itu sahaja. Kod admin -> peranan admin.
- `api/admin.js` - fungsi Vercel (admin sahaja): senarai, import, sandaran, pulihkan
- `api/_lib/store.js` - storan data dan had percubaan gagal
- `api/_data/schools.json` - data asal (2023-2025). Dalam `api/`, jadi TIDAK boleh dimuat turun terus.
- `scripts/build_data.py` - jana semula `schools.json` daripada 3 fail Excel (pilihan)

## Deploy
1. Push folder ini ke GitHub (guna repositori **peribadi / private**).
2. Vercel -> Add New Project -> pilih repo. Framework Preset: **Other**. Biar Build Command kosong.
3. Deploy. Setiap `git push` akan deploy semula secara automatik.

## Hidupkan muat naik admin (perlu dibuat sekali)
Fungsi Vercel tidak boleh menulis fail, jadi data yang dimuat naik disimpan dalam Upstash Redis (percuma):
1. Vercel -> projek -> **Storage** -> **Create Database** -> pilih **Upstash for Redis** -> **Connect to Project**.
2. **Redeploy** projek.
3. Log masuk dengan kod admin -> **Muat Naik Data**.

Sebelum langkah ini, dashboard sekolah tetap berfungsi menggunakan data asal; hanya penyimpanan muat naik yang belum aktif.

## Kod admin
Lalai ialah `PPDX042`. Untuk menukarnya tanpa mengubah kod: Vercel -> Settings -> Environment Variables -> tambah `ADMIN_CODE` -> Redeploy.
Disyorkan guna kod yang lebih panjang dan sukar diteka. Selepas 10 percubaan gagal, sesuatu alamat IP disekat selama 15 minit (perlu Redis aktif).

## Format fail Excel yang disokong
Susunan lajur mesti sama seperti fail asal: format 2025 (`Taraf 2025`), format 2024 (`KM 2024 / KM 2023`) atau format 2023 (`Taraf pemuafakatan`).
Tahun dikesan automatik bagi format 2025 dan 2024; bagi format 2023 admin pilih tahun. Fail untuk tahun baharu (cth. 2026) menggunakan format 2025 akan ditambah sebagai tahun baharu.
Sekolah yang tiada dalam fail tidak diubah. Setiap muat naik menyimpan versi sebelumnya; gunakan **Pulihkan versi sebelumnya** jika perlu.

## Ujian setempat
`npm i -g vercel` kemudian `vercel dev`
