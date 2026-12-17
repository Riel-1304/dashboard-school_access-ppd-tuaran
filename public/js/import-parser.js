/* Pengimport Excel PPD Tuaran.
 * Menukar baris Excel (tatasusunan 2D) kepada data sekolah yang seragam.
 * Mengenali 3 format fail: 2025, 2024 dan 2023 (lihat PROFILES).
 * Digunakan di pelayar (admin) dan boleh diuji dalam Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PPDImport = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CODE_RE = /^[A-Z]{3}\d{3,4}$/;
  const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
  const r2 = (v) => Math.round(v * 100) / 100;
  // Skor 0-100. Sesetengah lajur 2024 disimpan sebagai pecahan (0.88 = 88).
  const score = (v, zeroMissing) => {
    v = num(v);
    if (v === null || (zeroMissing && v === 0)) return null;
    return Math.abs(v) <= 1 ? r2(v * 100) : r2(v);
  };
  const plain = (v) => { v = num(v); return v === null ? null : r2(v); };
  const text = (v) => {
    if (v === null || v === undefined) return null;
    const t = String(v).replace(/\s+/g, ' ').trim().toUpperCase();
    if (t === '' || t === '-') return null;
    return t === 'PTS' ? 'PERLU TINDAKAN SEGERA' : t;
  };
  const yesNo = (v) => { const t = text(v); return t === 'YA' || t === 'TIDAK' ? t : null; };

  /* Setiap profil: lajur bermula dari 1 (A=1). checks = syarat pengenalan format. */
  const PROFILES = [
    {
      id: '2024', label: 'Format 2024 (KM 2024 / KM 2023)',
      checks: [[4, /KOD/], [28, /STANDARD 5/], [29, /^KM\s*20\d\d/], [38, /TARAF\s*20\d\d/]],
      yearFrom: [29, /^KM\s*(20\d\d)/],
      cols: { kod: 4, nama: 5, peringkat: 6, jenis: 7 },
      f: (c) => ({
        std5: plain(c(28)), km: plain(c(29)),
        peningkatan: num(c(31)) === null ? null : r2(c(31) * 100),
        skpk: score(c(32), true), pengurusan: score(c(33)), pencerapan: score(c(34)),
        kekuatan: score(c(35)), pengurusanKami: score(c(36)),
        taraf: text(c(38)), tarafSekolah: text(c(39)), pengesahan: yesNo(c(40)),
      }),
    },
    {
      id: '2025', label: 'Format 2025 (Taraf 2025)',
      checks: [[4, /KOD/], [28, /STANDARD 5/], [30, /KEMENJADIAN MURID/], [38, /TARAF\s*20\d\d/]],
      yearFrom: [38, /TARAF\s*(20\d\d)/],
      cols: { kod: 4, nama: 5, peringkat: 6, jenis: 7 },
      f: (c) => ({
        std5: plain(c(28)), km: plain(c(30)), peningkatan: plain(c(31)),
        skpk: score(c(32), true), pengurusan: score(c(33)), pencerapan: score(c(34)),
        kekuatan: score(c(35)), pengurusanKami: score(c(36)),
        taraf: text(c(38)), tarafSekolah: text(c(39)), pengesahan: yesNo(c(40)),
      }),
    },
    {
      id: '2023', label: 'Format 2023 (Taraf pemuafakatan)',
      checks: [[2, /^KOD/], [3, /NAMA/], [25, /STANDARD 5/], [37, /TARAF SEKOLAH BERDASARKAN/]],
      yearFrom: null,
      cols: { kod: 2, nama: 3, peringkat: null, jenis: null },
      f: (c) => ({
        std5: plain(c(25)), km: plain(c(26)), peningkatan: null,
        skpk: score(c(30), true), pengurusan: score(c(31)), pencerapan: null,
        kekuatan: score(c(32)), pengurusanKami: score(c(33)),
        taraf: text(c(37)), tarafSekolah: text(c(36)), pengesahan: null,
      }),
    },
  ];

  const norm = (v) => (v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim().toUpperCase());

  function findDataStart(rows, kodColGuesses) {
    for (let i = 0; i < Math.min(rows.length, 15); i++) {
      for (const c of kodColGuesses) {
        if (CODE_RE.test(norm(rows[i] && rows[i][c - 1]))) return i;
      }
    }
    return -1;
  }

  function detect(rows, start) {
    const header = (col) => {
      let s = '';
      for (let i = 0; i < start; i++) s += ' ' + norm(rows[i] && rows[i][col - 1]);
      return s.trim().replace(/\s+/g, ' ');
    };
    for (const p of PROFILES) {
      if (p.checks.every(([col, re]) => re.test(header(col)))) return { p, header };
    }
    return null;
  }

  /* rows: tatasusunan 2D (baris pertama = baris 1 Excel). */
  function parse(rows) {
    const out = { ok: false, error: null, profile: null, profileId: null, year: null, rows: [], warnings: [] };
    if (!Array.isArray(rows) || !rows.length) { out.error = 'Fail kosong atau tidak dapat dibaca.'; return out; }
    const start = findDataStart(rows, [4, 2]);
    if (start < 1) { out.error = 'Tidak jumpa baris data sekolah (kod seperti XBA4303). Pastikan lembaran pertama ialah senarai sekolah.'; return out; }
    const d = detect(rows, start);
    if (!d) { out.error = 'Format fail tidak dikenali. Fail mesti mengikut salah satu format 2023, 2024 atau 2025 (susunan lajur sama seperti fail asal).'; return out; }
    const { p, header } = d;
    out.profile = p.label; out.profileId = p.id;
    if (p.yearFrom) { const m = header(p.yearFrom[0]).match(p.yearFrom[1]); if (m) out.year = m[1]; }

    const seen = new Set();
    let blank = 0;
    for (let i = start; i < rows.length; i++) {
      const row = rows[i] || [];
      const c = (n) => row[n - 1];
      const kod = norm(c(p.cols.kod));
      if (!kod) continue;
      if (!CODE_RE.test(kod)) { out.warnings.push(`Baris ${i + 1} diabaikan (kod "${kod}" tidak sah).`); continue; }
      if (seen.has(kod)) { out.warnings.push(`Kod ${kod} berulang pada baris ${i + 1}; baris terakhir digunakan.`); }
      seen.add(kod);
      const data = p.f(c);
      const hasNum = ['std5', 'km', 'skpk', 'pengurusan', 'kekuatan', 'pengurusanKami'].some((k) => data[k] !== null);
      if (!hasNum && !data.taraf) { blank++; continue; }
      const nama = String(c(p.cols.nama) ?? '').replace(/\s+/g, ' ').trim();
      out.rows = out.rows.filter((r) => r.kod !== kod);
      out.rows.push({
        kod, nama,
        peringkat: p.cols.peringkat ? (text(c(p.cols.peringkat)) || null) : null,
        jenis: p.cols.jenis ? (String(c(p.cols.jenis) ?? '').trim() || null) : null,
        data,
      });
    }
    if (blank) out.warnings.push(`${blank} sekolah tiada sebarang skor dalam fail dan diabaikan.`);
    if (!out.rows.length) { out.error = 'Tiada data sekolah yang sah ditemui dalam fail.'; return out; }
    out.ok = true;
    return out;
  }

  return { parse, PROFILES };
});
