# Dashboard Prestasi Sekolah - PPD Tuaran

Sekolah masukkan **kod sekolah** (cth. `XBA4303`) dan hanya data sekolah itu dipaparkan.

## Struktur
- `public/index.html` - halaman log masuk kod + dashboard (HTML/CSS/JS tanpa library)
- `public/assets/logo-ppd-tuaran.png` - logo + tulisan KEMENTERIAN PENDIDIKAN / PPD TUARAN
- `api/school.js` - fungsi Vercel; terima kod, pulangkan data sekolah itu + purata/kedudukan PPD
- `api/_data/schools.json` - data 85 sekolah (daripada PPD_TUARAN.xlsx). Ia di dalam `api/`, jadi TIDAK boleh dimuat turun terus oleh pelayar.

## Deploy
1. Push folder ini ke GitHub.
2. Vercel -> Add New Project -> pilih repo. Framework Preset: **Other**. Biar Build Command kosong (`vercel.json` sudah tetapkan `public` sebagai output).
3. Deploy. Setiap `git push` akan deploy semula secara automatik.

## Ujian setempat
`npm i -g vercel` kemudian `vercel dev`

## Kemas kini data
Tukar `api/_data/schools.json` (atau jana semula daripada Excel), commit, push.
