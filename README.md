# Dashboard Prestasi Sekolah - PPD Tuaran

Sekolah masukkan **kod sekolah** (cth. `XBA4303`) dan hanya data sekolah itu dipaparkan.

## Struktur
- `public/index.html` - halaman log masuk kod + dashboard (HTML/CSS/JS tanpa library)
- `public/assets/logo-ppd-tuaran.png` - logo + tulisan KEMENTERIAN PENDIDIKAN / PPD TUARAN
- `api/school.js` - fungsi Vercel; terima kod, pulangkan data sekolah itu sahaja (2023-2025); tiada purata PPD atau kedudukan dihantar
- `api/_data/schools.json` - data 85 sekolah bagi 2023, 2024 dan 2025. Ia di dalam `api/`, jadi TIDAK boleh dimuat turun terus oleh pelayar.
- `scripts/build_data.py` - jana semula `schools.json` daripada 3 fail Excel

## Deploy
1. Push folder ini ke GitHub.
2. Vercel -> Add New Project -> pilih repo. Framework Preset: **Other**. Biar Build Command kosong (`vercel.json` sudah tetapkan `public` sebagai output).
3. Deploy. Setiap `git push` akan deploy semula secara automatik.

## Ujian setempat
`npm i -g vercel` kemudian `vercel dev`

## Kemas kini data
`python3 scripts/build_data.py FAIL_2025.xlsx FAIL_2024.xlsx FAIL_2023.xlsx` (perlu `pip install openpyxl`), kemudian commit dan push.
