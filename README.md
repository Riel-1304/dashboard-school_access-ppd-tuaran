# Dashboard Prestasi Sekolah - PPD Tuaran

Sekolah masukkan **kod sekolah** (cth. `XBA4303`) dan hanya data sekolah itu dipaparkan.
Admin PPD masukkan **kod admin** untuk mencari sekolah, melihat statistik keseluruhan dan menyediakan data baharu.
Tiada pangkalan data: data ialah satu fail, `api/_data/schools.json`.

## Struktur
- `public/index.html` - log masuk kod + dashboard sekolah (HTML/CSS/JS tanpa framework)
- `public/admin.js` - panel admin: senarai sekolah, statistik keseluruhan, kemas kini data
- `public/js/import-parser.js` - membaca fail Excel 2023 / 2024 / 2025 dan menggabungkannya dengan data semasa
- `public/vendor/xlsx.mini.min.js` - SheetJS (Apache-2.0), untuk membaca .xlsx di pelayar admin
- `api/school.js` - kod sekolah -> data sekolah itu sahaja. Kod admin -> peranan admin.
- `api/admin.js` - admin sahaja, baca sahaja: senarai sekolah dan data penuh
- `api/_data/schools.json` - data semua sekolah. Ia di dalam `api/`, jadi TIDAK boleh dimuat turun terus oleh pelayar.
- `scripts/build_data.py` - jana `schools.json` daripada 3 fail Excel (pilihan, untuk sandaran)

## Deploy
1. Push folder ini ke GitHub (guna repositori **peribadi / private**).
2. Vercel -> Add New Project -> pilih repo. Framework Preset: **Other**. Biar Build Command kosong.
3. Setiap `git push` atau commit di GitHub akan deploy semula secara automatik.

## Cara admin mengemas kini data (percuma, tiada pangkalan data)
1. Log masuk dengan kod admin -> **Kemas Kini Data**.
2. Pilih fail Excel (boleh beberapa fail). Pilih tahun jika tidak dikesan automatik. Fail dibaca di pelayar sahaja.
3. Klik **Sediakan schools.json**, kemudian **Muat turun schools.json**.
4. Di GitHub: buka repo -> folder `api/_data` -> **Add file -> Upload files** -> seret `schools.json` (ia menggantikan fail lama) -> **Commit changes**.
5. Vercel deploy semula secara automatik (kira-kira 1 minit). Versi lama kekal dalam sejarah GitHub (History) jika perlu dikembalikan.

Sekolah yang tiada dalam fail Excel tidak diubah. Tahun yang sama akan digantikan. Tahun baharu (cth. 2026) ditambah.

## Data yang dibaca daripada setiap fail Excel
Skor Standard 1, 2, 3.1, 3.2, 3.3, 4 dan 5 (5.1 - 5.4.2), A1 - A9 (Kekuatan Kami), Pengurusan Kami, Pencapaian Kami (sama dengan Standard 5),
Kemenjadian Murid, SKPK, Skor Pencerapan, taraf dan status pengesahan. Fail 2023 juga membawa penanda PRA SEKOLAH (ADA / TIADA).

## Format fail Excel yang disokong
Susunan lajur mesti sama seperti fail asal: format 2025 (`Taraf 2025`), format 2024 (`KM 2024 / KM 2023`) atau format 2023 (`Taraf pemuafakatan`).
Fail dengan susunan lain ditolak dengan mesej jelas.

## Kod admin
Lalai ialah `PPDX042`. Untuk menukarnya tanpa mengubah kod: Vercel -> Settings -> Environment Variables -> tambah `ADMIN_CODE` -> Redeploy.
Disyorkan kod yang lebih panjang dan sukar diteka. Selepas 10 percubaan gagal, alamat IP disekat 15 minit (usaha terbaik sahaja kerana
tiada storan: had dikira bagi setiap instans fungsi dan set semula apabila instans dimulakan semula).

## Ujian setempat
`npm i -g vercel` kemudian `vercel dev`
