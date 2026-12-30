/* Panel admin: senarai sekolah (carian + tapisan) dan muat naik Excel.
 * Dimuatkan selepas skrip utama; menggunakan jambatan window.PPDT. */
(function () {
  'use strict';
  const P = window.PPDT;
  const { $, $$, esc, isNum } = P;
  const A = {};

  const S = { schools: [], meta: null, q: '', tahun: '', jenis: '', per: '', taraf: '', sel: -1, items: [], files: [], saving: false };

  const JENIS_DESC = { 'SK': 'Sekolah Kebangsaan', 'SMK': 'Sekolah Menengah Kebangsaan', 'SJK(C)': 'Sekolah Jenis Kebangsaan (Cina)', 'SJK(T)': 'Sekolah Jenis Kebangsaan (Tamil)' };
  const TARAF_ORDER = ['CEMERLANG K1', 'CEMERLANG K2', 'CEMERLANG', 'BAIK K1', 'BAIK K2', 'BAIK K3', 'BAIK', 'SEDERHANA', 'PERLU TINDAKAN SEGERA'];
  const TARAF_COLOR = { 'CEMERLANG K1': '#7c3aed', 'CEMERLANG K2': '#16a34a', 'CEMERLANG': '#16a34a', 'BAIK K1': '#2563eb', 'BAIK K2': '#0d9488', 'BAIK K3': '#ca8a04', 'BAIK': '#6366f1', 'SEDERHANA': '#ea580c', 'PERLU TINDAKAN SEGERA': '#dc2626' };
  const nice = (t) => (t ? String(t).toLowerCase().replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toUpperCase()) : '–');
  const fmtDate = (iso) => { try { return new Date(iso).toLocaleString('ms-MY', { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return iso; } };
  const SEARCH_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

  /* ---------- API ---------- */
  async function call(action, extra) {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ token: P.state.adminToken, action }, extra || {})),
    });
    let body = {};
    try { body = await res.json(); } catch (e) { /* abaikan */ }
    if (!res.ok) throw new Error(body.error || 'Ralat sambungan. Cuba lagi sebentar.');
    return body;
  }
  async function refresh() {
    const r = await call('list');
    S.schools = r.schools; S.meta = r.meta;
  }
  const topbar = (title, sub, extra) => `
    <header class="topbar">
      <div class="title"><h1>${title} <small>${sub}</small></h1></div>
      <div class="top-actions">${extra || ''}${P.THEME_BTN}</div>
    </header>`;

  /* ---------- carian & tapisan ---------- */
  const words = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const hay = (s) => (s._w || (s._w = words(`${s.jenis} ${s.nama} ${s.kod} ${s.peringkat}`)));
  const tokens = () => words(S.q);
  function matchTokens(s, toks) {
    const w = hay(s), kod = s.kod.toLowerCase();
    return toks.every((t) => w.some((x) => x.startsWith(t)) || (t.length >= 3 && kod.includes(t)));
  }
  function activeYear() {
    const years = (S.meta && S.meta.years) || [];
    if (S.tahun && years.includes(S.tahun)) return S.tahun;
    return years[years.length - 1] || '';
  }
  function hasYearData(s, y) {
    if (!y) return true;
    if (s.tarafByYear) return Object.prototype.hasOwnProperty.call(s.tarafByYear, y);
    if (S.all) {
      const full = S.all.find((x) => x.kod === s.kod);
      return Boolean(full && full.years && full.years[y]);
    }
    return true;
  }
  function tarafForYear(s, y) {
    if (y && s.tarafByYear) return Object.prototype.hasOwnProperty.call(s.tarafByYear, y) ? s.tarafByYear[y] : null;
    if (y && S.all) {
      const full = S.all.find((x) => x.kod === s.kod);
      if (full && full.years && full.years[y]) return full.years[y].taraf || null;
      return null;
    }
    return s.taraf || null;
  }
  function filtered() {
    const toks = tokens(), y = activeYear();
    const list = S.schools.filter((s) =>
      hasYearData(s, y) &&
      (!S.jenis || s.jenis === S.jenis) &&
      (!S.per || s.peringkat === S.per) &&
      (!S.taraf || tarafForYear(s, y) === S.taraf) &&
      (!toks.length || matchTokens(s, toks)));
    const first = toks[0];
    const rank = (s) => (first && words(s.jenis)[0] === first ? 0 : 1);
    return list.sort((a, b) => rank(a) - rank(b) || a.nama.localeCompare(b.nama));
  }
  function highlight(text, toks) {
    const re = /[A-Za-z0-9]+/g; let out = '', last = 0, m;
    while ((m = re.exec(text))) {
      const w = m[0].toLowerCase(), t = toks.find((x) => w.startsWith(x));
      out += esc(text.slice(last, m.index));
      out += t ? `<mark>${esc(text.slice(m.index, m.index + t.length))}</mark>${esc(text.slice(m.index + t.length, m.index + m[0].length))}` : esc(m[0]);
      last = m.index + m[0].length;
    }
    return out + esc(text.slice(last));
  }

  /* ---------- senarai sekolah ---------- */
  function renderList() {
    const m = S.meta, years = (m && m.years) || [], ly = activeYear();
    S.tahun = ly;
    const uniq = (k) => [...new Set(S.schools.map((s) => s[k]).filter(Boolean))].sort();
    const tarafs = [...new Set(S.schools.map((s) => tarafForYear(s, ly)).filter(Boolean))].sort((a, b) => (TARAF_ORDER.indexOf(a) + 99) % 99 - (TARAF_ORDER.indexOf(b) + 99) % 99);
    if (S.taraf && !tarafs.includes(S.taraf)) S.taraf = '';
    const opts = (arr, cur, all, fmtFn) => `<option value="">${all}</option>` + arr.map((v) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(fmtFn ? fmtFn(v) : v)}</option>`).join('');
    const yearOpts = [...years].reverse().map((v) => `<option value="${esc(v)}" ${v === ly ? 'selected' : ''}>${esc(v)}</option>`).join('');
    $('#adminHome').innerHTML = `
      ${topbar('Panel Admin', 'Cari dan buka dashboard mana-mana sekolah', `<div class="pill"><span>Jumlah sekolah</span><b>${S.schools.length}</b></div>`)}
      <p class="adm-msg hidden" id="admMsg" role="alert"></p>
      <section class="card adm-filter">
        <div class="adm-search">
          ${SEARCH_ICON}
          <input id="admQ" type="text" role="combobox" aria-expanded="false" aria-controls="admSug" aria-autocomplete="list" autocomplete="off" spellcheck="false" value="${esc(S.q)}" placeholder="Cari nama atau kod sekolah, cth. SK, SMK atau SJK" aria-label="Cari sekolah">
          <ul class="sug hidden" id="admSug" role="listbox"></ul>
        </div>
        <div class="adm-filters">
          <label class="fsel"><span>Tahun</span><select id="fTahun">${yearOpts}</select></label>
          <label class="fsel"><span>Jenis</span><select id="fJenis">${opts(uniq('jenis'), S.jenis, 'Semua jenis')}</select></label>
          <label class="fsel"><span>Peringkat</span><select id="fPer">${opts(uniq('peringkat'), S.per, 'Semua peringkat', nice)}</select></label>
          <label class="fsel"><span>Taraf ${esc(ly || '')}</span><select id="fTaraf">${opts(tarafs, S.taraf, 'Semua taraf', nice)}</select></label>
          <button type="button" class="btn-ghost small" id="fReset">Set semula</button>
        </div>
      </section>
      <section class="card" style="margin-top:14px">
        <div class="card-h"><div><h2>Senarai Sekolah</h2><p class="note" id="admCount"></p></div></div>
        <div class="tbl-scroll"><table class="adm">
          <thead><tr><th scope="col">Kod</th><th scope="col">Nama Sekolah</th><th scope="col">Jenis</th><th scope="col">Peringkat</th><th scope="col">Taraf ${esc(ly || '')}</th><th scope="col"><span class="sr">Tindakan</span></th></tr></thead>
          <tbody id="admRows"></tbody>
        </table></div>
      </section>`;
    P.applyThemeUI();
    renderRows();
    bindList();
  }

  function renderRows() {
    const y = activeYear(), list = filtered(), total = S.schools.length;
    const years = (S.meta && S.meta.years) || [], latest = years[years.length - 1] || '';
    const active = S.q.trim() || S.jenis || S.per || S.taraf || (y && latest && y !== latest);
    $('#admCount').textContent = `Menunjukkan ${list.length} daripada ${total} sekolah${y ? ` (${y})` : ''}${active ? ' • tapisan aktif' : ''}`;
    const toks = tokens();
    $('#admRows').innerHTML = list.length ? list.map((s) => {
      const tf = tarafForYear(s, y);
      return `
      <tr class="clickable" data-kod="${esc(s.kod)}">
        <td class="l mono">${highlight(s.kod, toks)}</td>
        <td class="l">${highlight(s.nama, toks)}</td>
        <td>${highlight(s.jenis || '–', toks)}</td>
        <td>${esc(nice(s.peringkat))}</td>
        <td>${tf ? `<span class="tpill" style="background:${TARAF_COLOR[tf] || '#64748b'}">${esc(nice(tf))}</span>` : '<span class="dash">–</span>'}</td>
        <td class="r"><button type="button" class="btn-open" data-open="${esc(s.kod)}">Buka</button></td>
      </tr>`;
    }).join('') : '<tr><td colspan="6" class="dash" style="padding:28px">Tiada sekolah sepadan dengan carian atau tapisan ini.</td></tr>';
  }

  function msg(text, ok) {
    const el = $('#admMsg'); if (!el) return;
    el.textContent = text || ''; el.className = 'adm-msg' + (text ? (ok ? ' ok' : ' err') : ' hidden');
  }
  async function openSchool(kod) {
    P.state.adminFrom = 'list';
    msg('Membuka dashboard sekolah…', true);
    try { await P.openSchool(kod); } catch (e) { msg(e.message, false); }
  }

  /* cadangan carian */
  function buildItems() {
    const toks = tokens();
    if (!toks.length) return [];
    const items = [];
    if (toks.length === 1) {
      const counts = {};
      S.schools.forEach((s) => { if (s.jenis && words(s.jenis)[0] && words(s.jenis)[0].startsWith(toks[0])) counts[s.jenis] = (counts[s.jenis] || 0) + 1; });
      Object.keys(counts).sort().forEach((j) => items.push({ type: 'cat', jenis: j, n: counts[j] }));
    }
    const list = filtered();
    list.slice(0, 8).forEach((s) => items.push({ type: 'school', s }));
    if (list.length > 8) items.push({ type: 'more', n: list.length - 8 });
    return items;
  }
  function renderSug() {
    const ul = $('#admSug'), inp = $('#admQ');
    S.items = buildItems();
    if (!S.items.length || document.activeElement !== inp) { ul.classList.add('hidden'); inp.setAttribute('aria-expanded', 'false'); return; }
    const toks = tokens();
    ul.innerHTML = S.items.map((it, i) => {
      const sel = i === S.sel ? 'true' : 'false';
      if (it.type === 'cat') return `<li role="option" id="sug-${i}" aria-selected="${sel}" class="cat" data-i="${i}"><span class="ico">⌕</span><div class="nm">${highlight(it.jenis, toks)}<span>${esc(JENIS_DESC[it.jenis] || 'Jenis sekolah')} • ${it.n} sekolah • tapis mengikut jenis ini</span></div></li>`;
      if (it.type === 'school') return `<li role="option" id="sug-${i}" aria-selected="${sel}" data-i="${i}"><div class="nm">${highlight(it.s.nama, toks)}<span>${highlight(it.s.kod, toks)} • ${highlight(it.s.jenis || '', toks)} • ${esc(nice(it.s.peringkat))}</span></div></li>`;
      if (it.type === 'more') return `<li class="more" role="presentation">dan ${it.n} lagi dalam jadual di bawah</li>`;
      return '';
    }).join('');
    ul.classList.remove('hidden'); inp.setAttribute('aria-expanded', 'true');
    if (S.sel >= 0) inp.setAttribute('aria-activedescendant', `sug-${S.sel}`); else inp.removeAttribute('aria-activedescendant');
  }
  function closeSug() { const ul = $('#admSug'); if (ul) ul.classList.add('hidden'); const i = $('#admQ'); if (i) i.setAttribute('aria-expanded', 'false'); S.sel = -1; }
  function pick(i) {
    const it = S.items[i]; if (!it) return;
    if (it.type === 'cat') {
      S.jenis = it.jenis; S.q = ''; $('#admQ').value = ''; $('#fJenis').value = it.jenis; closeSug(); renderRows();
    } else if (it.type === 'school') { closeSug(); openSchool(it.s.kod); }
  }

  function bindList() {
    const inp = $('#admQ');
    inp.addEventListener('input', () => { S.q = inp.value; S.sel = -1; renderSug(); renderRows(); });
    inp.addEventListener('focus', renderSug);
    inp.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== $('#admQ')) closeSug(); }, 120));
    inp.addEventListener('keydown', (e) => {
      const sel = S.items.map((it, i) => (it.type === 'cat' || it.type === 'school' ? i : -1)).filter((i) => i >= 0);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!sel.length) return; e.preventDefault();
        const pos = sel.indexOf(S.sel), d = e.key === 'ArrowDown' ? 1 : -1;
        S.sel = sel[(pos + d + sel.length) % sel.length]; if (pos === -1) S.sel = e.key === 'ArrowDown' ? sel[0] : sel[sel.length - 1];
        renderSug();
      } else if (e.key === 'Enter') {
        e.preventDefault(); if (S.sel >= 0) pick(S.sel); else closeSug();
      } else if (e.key === 'Escape') { closeSug(); }
    });
    $('#admSug').addEventListener('mousedown', (e) => { const li = e.target.closest('li[data-i]'); if (li) { e.preventDefault(); pick(+li.dataset.i); } });
    $('#fTahun').addEventListener('change', async (e) => {
      S.tahun = e.target.value;
      const needsFallback = S.schools.some((s) => !s.tarafByYear);
      if (needsFallback && !S.all) {
        msg('Memuatkan data tahun ' + S.tahun + '…', true);
        try { await currentData(); msg(''); } catch (err) { msg(err.message, false); }
      }
      renderList();
    });
    $('#fJenis').addEventListener('change', (e) => { S.jenis = e.target.value; renderRows(); });
    $('#fPer').addEventListener('change', (e) => { S.per = e.target.value; renderRows(); });
    $('#fTaraf').addEventListener('change', (e) => { S.taraf = e.target.value; renderRows(); });
    $('#fReset').addEventListener('click', () => { S.q = S.tahun = S.jenis = S.per = S.taraf = ''; renderList(); $('#admQ').focus(); });
    $('#admRows').addEventListener('click', (e) => {
      const b = e.target.closest('[data-open]'); const tr = e.target.closest('tr[data-kod]');
      const kod = b ? b.dataset.open : tr ? tr.dataset.kod : null; if (kod) openSchool(kod);
    });
  }

  /* ---------- kemas kini data (tanpa pangkalan data) ---------- */
  function loadScript(src) {
    return new Promise((res, rej) => {
      if ($(`script[data-src="${src}"]`)) return res();
      const s = document.createElement('script'); s.src = src; s.dataset.src = src; s.onload = res; s.onerror = () => rej(new Error('Gagal memuatkan ' + src));
      document.head.appendChild(s);
    });
  }
  async function ensureLibs() {
    if (!window.XLSX) await loadScript('/vendor/xlsx.mini.min.js');
    if (!window.PPDImport) await loadScript('/js/import-parser.js');
  }
  async function currentData() {
    if (!S.all) S.all = (await call('export')).schools;
    return S.all;
  }
  function downloadText(name, text, type) {
    const blob = new Blob([text], { type: type || 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function renderUpload() {
    const m = S.meta;
    const isSupa = m.storage === 'supabase';
    const stats = m.years.map((y) => `<div class="stat"><span>Data ${y}</span><b>${m.counts[y] || 0}</b><span>sekolah</span></div>`).join('');
    $('#adminUpload').innerHTML = `
      ${topbar('Kemas Kini Data', 'Sediakan data baharu daripada fail Excel', `<div class="pill"><span>Storan aktif</span><b>${isSupa ? 'Supabase' : 'Fail JSON'}</b></div>`)}
      <section class="card" style="margin-top:20px">
        <div class="card-h"><div><h2>Data Semasa</h2><p class="note">${isSupa ? 'Data disimpan secara langsung di <b>Supabase</b> (PostgreSQL).' : 'Data yang sedang digunakan oleh dashboard (fail <b>api/_data/schools.json</b> dalam GitHub).'}</p></div></div>
        <div class="stat-grid">${stats}</div>
        <div class="adm-actions"><button type="button" class="btn-ghost small" id="btnExport">Muat turun data semasa (JSON)</button></div>
        <p class="adm-msg hidden" id="upMsg" role="alert"></p>
      </section>
      <section class="card" style="margin-top:14px">
        <div class="card-h"><div><h2><span class="stepno">1</span> Pilih fail Excel</h2><p class="note">Fail Excel (.xlsx) dengan susunan lajur seperti fail 2025, 2024 atau 2023. Anda boleh pilih beberapa fail serentak. Fail dibaca di pelayar anda sahaja dan tidak dihantar ke mana-mana.</p></div></div>
        <label class="drop" id="drop" for="upFile" tabindex="0"><b>Klik untuk pilih fail Excel atau seret fail ke sini</b><span>.xlsx sahaja</span></label>
        <input type="file" id="upFile" accept=".xlsx" multiple class="sr">
        <div id="fileList"></div>
      </section>
      <section class="card" style="margin-top:14px">
        <div class="card-h"><div><h2><span class="stepno">2</span> Sediakan fail data</h2><p class="note">Data baharu digabungkan dengan data semasa. Sekolah yang tiada dalam fail tidak diubah, dan tahun yang sama akan digantikan.</p></div></div>
        <div class="adm-actions" id="upActions"></div>
        <div id="upResult"></div>
      </section>
      <section class="card" style="margin-top:14px">
        <div class="card-h"><div><h2><span class="stepno">3</span> ${isSupa ? 'Simpan ke Supabase' : 'Muat naik ke GitHub'}</h2><p class="note">Langkah ini mengemas kini dashboard untuk semua sekolah.</p></div></div>
        ${isSupa
          ? `<ol class="steps">
              <li>Klik butang <b>Simpan ke Supabase</b> yang muncul selepas langkah 2.</li>
              <li>Data terus dikemas kini serta-merta tanpa perlu deploy semula di Vercel.</li>
              <li>Anda masih boleh klik <b>Muat turun schools.json</b> sebagai sandaran.</li>
            </ol>`
          : `<ol class="steps">
              <li>Buka repositori GitHub projek ini, kemudian masuk ke folder <b>api</b> dan <b>_data</b>.</li>
              <li>Klik <b>Add file</b>, pilih <b>Upload files</b>, seret fail <b>schools.json</b> yang dimuat turun tadi (nama mesti sama, ia menggantikan fail lama), kemudian klik <b>Commit changes</b>.</li>
              <li>Vercel akan deploy semula secara automatik (kira-kira 1 minit). Selepas itu muat semula dashboard.</li>
            </ol>
            <p class="note">Versi lama kekal dalam sejarah GitHub (butang <b>History</b> pada fail itu) jika anda perlu mengembalikannya.</p>`}
      </section>`;
    P.applyThemeUI();
    renderFiles();
    const drop = $('#drop'), fin = $('#upFile');
    fin.addEventListener('change', () => { addFiles(Array.from(fin.files)); fin.value = ''; });
    drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fin.click(); } });
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', (e) => addFiles(Array.from(e.dataTransfer.files)));
    $('#btnExport').addEventListener('click', doExport);
  }
  function upMsg(text, ok) { const el = $('#upMsg'); if (!el) return; el.textContent = text || ''; el.className = 'adm-msg' + (text ? (ok ? ' ok' : ' err') : ' hidden'); }

  async function addFiles(files) {
    if (!files.length) return;
    S.out = null; const rs = $('#upResult'); if (rs) rs.innerHTML = '';
    try { await ensureLibs(); } catch (e) { upMsg(e.message, false); return; }
    for (const f of files) {
      const entry = { id: Math.random().toString(36).slice(2), name: f.name, res: null, year: '' };
      if (!/\.xlsx$/i.test(f.name)) { entry.res = { ok: false, error: 'Hanya fail .xlsx disokong.' }; S.files.push(entry); continue; }
      try {
        const wb = window.XLSX.read(await f.arrayBuffer(), { type: 'array' });
        const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null, raw: true });
        entry.res = window.PPDImport.parse(rows);
        if (entry.res.ok && entry.res.year) entry.year = entry.res.year;
      } catch (e) { entry.res = { ok: false, error: 'Fail tidak dapat dibaca. Pastikan ia fail Excel yang sah.' }; }
      S.files.push(entry);
    }
    renderFiles();
  }

  function fileIssues() {
    const ok = S.files.filter((f) => f.res && f.res.ok);
    const issues = [];
    if (ok.some((f) => !f.year)) issues.push('Pilih tahun bagi setiap fail.');
    const ys = ok.map((f) => f.year).filter(Boolean);
    if (new Set(ys).size !== ys.length) issues.push('Dua fail tidak boleh mempunyai tahun yang sama.');
    return issues;
  }
  function renderFiles() {
    const list = $('#fileList'), act = $('#upActions'); if (!list) return;
    const known = new Set(S.schools.map((s) => s.kod));
    const thisYear = new Date().getFullYear();
    const yearOpts = (cur) => '<option value="">Pilih tahun</option>' + Array.from({ length: thisYear + 2 - 2019 }, (_, i) => String(2019 + i)).map((y) => `<option value="${y}" ${y === cur ? 'selected' : ''}>${y}</option>`).join('');
    list.innerHTML = S.files.map((f) => {
      const r = f.res;
      if (!r.ok) return `<div class="fcard err"><div><div class="fn">${esc(f.name)}</div><div class="meta warn">${esc(r.error)}</div></div><button type="button" class="btn-ghost small" data-rm="${f.id}">Buang</button></div>`;
      const matched = r.rows.filter((x) => known.has(x.kod)).length, fresh = r.rows.filter((x) => !known.has(x.kod));
      const existing = f.year && S.meta.counts[f.year] ? `Akan menggantikan data ${esc(f.year)} bagi ${matched} sekolah dalam fail ini.` : (f.year ? `Tahun ${esc(f.year)} ialah tahun baharu.` : '');
      return `<div class="fcard ok"><div>
          <div class="fn">${esc(f.name)}</div>
          <div class="meta">${esc(r.profile)} • <b>${r.rows.length}</b> sekolah ditemui • ${matched} sedia ada${fresh.length ? ` • <b>${fresh.length} baharu</b> (${esc(fresh.slice(0, 4).map((x) => x.kod).join(', '))}${fresh.length > 4 ? '…' : ''})` : ''}</div>
          ${existing ? `<div class="meta">${existing}</div>` : ''}
          ${r.warnings.slice(0, 3).map((w) => `<div class="meta warn">${esc(w)}</div>`).join('')}
        </div>
        <div class="fctl"><label class="fsel"><span>Tahun data ${r.year ? '(dikesan)' : ''}</span><select data-year="${f.id}">${yearOpts(f.year)}</select></label>
        <button type="button" class="btn-ghost small" data-rm="${f.id}">Buang</button></div></div>`;
    }).join('');
    const okCount = S.files.filter((f) => f.res && f.res.ok).length, issues = fileIssues();
    act.innerHTML = `<button type="button" class="btn-fill" id="btnPrep" ${okCount && !issues.length ? '' : 'disabled'}>Sediakan schools.json</button>
      ${S.files.length ? '<button type="button" class="btn-ghost" id="btnClear">Kosongkan senarai</button>' : ''}
      <span class="adm-hint">${issues.length ? esc(issues[0]) : (!S.files.length ? 'Pilih fail Excel dahulu (langkah 1).' : '')}</span>`;
    $$('[data-rm]', list).forEach((b) => b.addEventListener('click', () => { S.files = S.files.filter((f) => f.id !== b.dataset.rm); S.out = null; $('#upResult').innerHTML = ''; renderFiles(); }));
    $$('[data-year]', list).forEach((s) => s.addEventListener('change', () => { S.files.find((f) => f.id === s.dataset.year).year = s.value; S.out = null; $('#upResult').innerHTML = ''; renderFiles(); }));
    const prep = $('#btnPrep'); if (prep) prep.addEventListener('click', doPrepare);
    const clr = $('#btnClear'); if (clr) clr.addEventListener('click', () => { S.files = []; S.out = null; $('#upResult').innerHTML = ''; renderFiles(); });
  }

  async function doPrepare() {
    const ok = S.files.filter((f) => f.res && f.res.ok);
    const box = $('#upResult'); box.innerHTML = '';
    const isSupa = S.meta && S.meta.storage === 'supabase';
    try {
      await ensureLibs();
      const cur = await currentData();
      const out = window.PPDImport.merge(cur, ok.map((f) => ({ year: f.year, rows: f.res.rows })));
      S.out = { schools: out.schools, json: JSON.stringify(out.schools), summary: out.summary, n: out.schools.length };
      box.innerHTML = `<div class="banner ok"><b>Fail data sudah sedia.</b> Jumlah ${S.out.n} sekolah.<ul>${out.summary.map((s) => `<li>Tahun ${esc(s.year)}: ${s.updated} sekolah dikemas kini${s.added ? `, ${s.added} sekolah baharu ditambah` : ''}.</li>`).join('')}</ul>
        <div class="adm-actions">
          ${isSupa ? '<button type="button" class="btn-fill" id="btnSaveSupa">Simpan ke Supabase</button>' : ''}
          <button type="button" class="${isSupa ? 'btn-ghost' : 'btn-fill'}" id="btnDl">Muat turun schools.json</button>
        </div>
        ${isSupa ? 'Klik <b>Simpan ke Supabase</b> untuk mengemas kini pangkalan data secara terus, atau muat turun sebagai sandaran.' : 'Seterusnya, lakukan langkah 3 di bawah untuk memuat naik fail ini ke GitHub.'}</div>`;
      $('#btnDl').addEventListener('click', () => downloadText('schools.json', S.out.json));
      const saveBtn = $('#btnSaveSupa');
      if (saveBtn) {
        saveBtn.addEventListener('click', async () => {
          saveBtn.disabled = true; saveBtn.textContent = 'Menyimpan ke Supabase…';
          try {
            const res = await call('save', { schools: S.out.schools });
            S.all = S.out.schools;
            await refresh();
            box.innerHTML = `<div class="banner ok"><b>Berjaya disimpan ke Supabase!</b> ${res.result.schools} sekolah dan ${res.result.yearRecords} rekod tahunan telah dikemas kini serta-merta.</div>`;
          } catch (err) {
            saveBtn.disabled = false; saveBtn.textContent = 'Simpan ke Supabase';
            upMsg(err.message, false);
          }
        });
      }
    } catch (e) {
      box.innerHTML = `<div class="banner err"><b>Tidak dapat menyediakan fail.</b> ${esc(e.message)}</div>`;
    }
  }
  async function doExport() {
    try { downloadText(`data-semasa-ppd-tuaran-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await currentData())); }
    catch (e) { upMsg(e.message, false); }
  }

  /* ---------- statistik keseluruhan ---------- */
  const SMET = [
    { k: 'kekuatan', name: 'Skor Kekuatan Kami', short: ['Kekuatan', 'Kami'], grad: ['#0f9d58', '#4ade80'] },
    { k: 'skpk', name: 'Skor SKPK', short: ['SKPK'], grad: ['#d6336c', '#ff7aa8'] },
    { k: 'pengurusanKami', name: 'Skor Pengurusan Kami', short: ['Pengurusan', 'Kami'], grad: ['#0e7fa8', '#22d3ee'] },
    { k: 'std4', name: 'Standard 4 (Kualiti PdPc)', short: ['Std 4'], grad: ['#0e9f8e', '#4fe0cf'] },
    { k: 'std5', name: 'Skor Pencapaian Kami (Standard 5)', short: ['Pencapaian', 'Kami (Std 5)'], grad: ['#2b4eea', '#5b8cff'] },
    { k: 'km', name: 'Kemenjadian Murid (Standard 5.1, 5.2 dan 5.3)', short: ['Kemenjadian', 'Murid'], grad: ['#6d28d9', '#a678ff'] },
  ];
  const SM = Object.fromEntries(SMET.map((m) => [m.k, m]));
  const TARAF_RANK = { 'PERLU TINDAKAN SEGERA': 0, 'SEDERHANA': 1, 'BAIK K3': 2, 'BAIK': 2.5, 'BAIK K2': 3, 'BAIK K1': 4, 'CEMERLANG K2': 5, 'CEMERLANG': 5, 'CEMERLANG K1': 6 };
  const SICON = {
    school: '<path d="M3 21h18"/><path d="M5 21V8l7-5 7 5v13"/><path d="M9 21v-6h6v6"/>',
    target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    trend: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
    trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
    up: '<path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>',
  };
  const kicon = (n, c) => `<svg viewBox="0 0 24 24" stroke="${c}" aria-hidden="true">${SICON[n]}</svg>`;

  Object.assign(S, { all: null, sy: '', sj: '', metric: 'std5', sort: { k: 'nama', dir: 1 } });

  const numv = (s, y, k) => { const d = s.years && s.years[y]; const v = d ? d[k] : null; return isNum(v) ? v : null; };
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const fx = (v, d = 2) => (isNum(v) ? v.toFixed(d) : '–');
  const sgn = (d) => (d >= 0 ? '+' : '−') + Math.abs(d).toFixed(2);
  const pctChg = (cur, prev) => (isNum(cur) && isNum(prev) && prev !== 0 ? ((cur - prev) / Math.abs(prev)) * 100 : null);
  const pctTag = (cur, prev) => { const p = pctChg(cur, prev); return isNum(p) ? ` (${sgn(p)}%)` : ''; };
  const prevYear = (y) => { const py = String(+y - 1); return S.meta.years.includes(py) ? py : null; };
  const pool = () => S.all.filter((s) => !S.sj || s.jenis === S.sj);
  const avgOf = (list, y, k) => mean(list.map((s) => numv(s, y, k)).filter(isNum));
  const tarafOf = (s, y) => (s.years[y] ? s.years[y].taraf : null);

  /* taraf dikumpul kepada 4 peringkat supaya mudah dibaca */
  const BANDS = [
    { label: 'Cemerlang', color: '#16a34a', match: (t) => t.startsWith('CEMERLANG') },
    { label: 'Baik', color: '#2563eb', match: (t) => t.startsWith('BAIK') },
    { label: 'Sederhana', color: '#f59e0b', match: (t) => t === 'SEDERHANA' },
    { label: 'Perlu Tindakan Segera', color: '#dc2626', match: (t) => t === 'PERLU TINDAKAN SEGERA' },
    { label: 'Lain-lain', color: '#94a3b8', match: () => true },
  ];
  const bandOf = (t) => (t ? BANDS.find((b) => b.match(t)) : null);

  function tarafRows(list) {
    return S.meta.years.map((y) => {
      const withY = list.filter((s) => tarafOf(s, y));
      const segs = BANDS.map((b) => {
        const mem = withY.filter((s) => bandOf(tarafOf(s, y)) === b), det = {};
        mem.forEach((s) => { const t = tarafOf(s, y); det[t] = (det[t] || 0) + 1; });
        return { b, n: mem.length, det };
      }).filter((x) => x.n);
      return { y, total: withY.length, segs };
    }).filter((r) => r.total);
  }
  /* carta pai: satu tahun, dengan senarai di sebelah supaya kategori yang kecil tetap jelas */
  function tarafPie(list, y, py) {
    const rows = tarafRows(list);
    if (!rows.length) return '<div class="empty">Tiada data taraf.</div>';
    const cur = rows.find((r) => r.y === y);
    const chips = `<div class="seg" role="group" aria-label="Pilih tahun carta pai">${rows.map((r) => `<button type="button" class="${r.y === y ? 'on' : ''}" data-year="${r.y}">${r.y}</button>`).join('')}</div>`;
    if (!cur) return `${chips}<div class="empty">Tiada data taraf bagi ${y}.</div>`;
    const prevRow = rows.find((r) => r.y === py);
    const size = 300, c = size / 2, r0 = 108, th = 62, C = 2 * Math.PI * r0, total = cur.total;
    let vis = cur.segs.map((s) => Math.max(s.n / total, 0.02));
    const sum = vis.reduce((x, z) => x + z, 0); vis = vis.map((v) => v / sum);
    let off = 0, arcs = '', labels = '';
    cur.segs.forEach((sg, i) => {
      const len = vis[i] * C, gap = cur.segs.length > 1 ? 2.5 : 0, dash = Math.max(len - gap, 1);
      const det = Object.keys(sg.det).sort().map((t) => `${nice(t)}: ${sg.det[t]}`);
      const tip = [`${sg.b.label} • ${y}`, `${sg.n} sekolah (${(sg.n / total * 100).toFixed(1)}% daripada ${total})`, ...(det.length > 1 ? det : [])].join('|');
      arcs += `<circle cx="${c}" cy="${c}" r="${r0}" fill="none" stroke="${sg.b.color}" stroke-width="${th}" stroke-dasharray="${dash} ${C - dash}" stroke-dashoffset="${-off}" transform="rotate(-90 ${c} ${c})" data-tip="${esc(tip)}"/>`;
      if (vis[i] >= 0.07) { const ang = ((off + len / 2) / C) * 2 * Math.PI - Math.PI / 2; labels += `<text x="${c + r0 * Math.cos(ang)}" y="${c + r0 * Math.sin(ang)}" text-anchor="middle" dominant-baseline="central" font-size="17" font-weight="800" fill="#fff" pointer-events="none">${sg.n}</text>`; }
      off += len;
    });
    const svg = `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="Carta pai bilangan sekolah mengikut peringkat taraf ${y}">
      <circle cx="${c}" cy="${c}" r="${r0}" fill="none" stroke="var(--track)" stroke-width="${th}"/>${arcs}${labels}
      <text class="g-val" x="${c}" y="${c - 8}" text-anchor="middle" font-size="40" font-weight="800" pointer-events="none">${total}</text>
      <text class="g-ax" x="${c}" y="${c + 18}" text-anchor="middle" font-size="12" font-weight="700" letter-spacing=".06em" pointer-events="none">SEKOLAH ${y}</text></svg>`;
    const legend = cur.segs.map((sg) => {
      const pn = prevRow ? (prevRow.segs.find((x) => x.b === sg.b) || { n: 0 }).n : null;
      const d = pn === null ? null : sg.n - pn;
      const det = Object.keys(sg.det).sort().map((t) => `${nice(t)} ${sg.det[t]}`).join(' • ');
      const tip = [`${sg.b.label} • ${y}`, `${sg.n} sekolah (${(sg.n / total * 100).toFixed(1)}% daripada ${total})`].join('|');
      return `<div class="pl-row" data-tip="${esc(tip)}"><i style="background:${sg.b.color}"></i>
        <div class="nm"><b>${esc(sg.b.label)}</b>${Object.keys(sg.det).length > 1 ? `<small>${esc(det)}</small>` : ''}</div>
        <div class="num"><strong>${sg.n}</strong> sekolah<small>${(sg.n / total * 100).toFixed(1)}%${isNum(d) ? ` • ${d > 0 ? '▲ +' : d < 0 ? '▼ −' : '▬ '}${Math.abs(d)} vs ${py}` : ''}</small></div></div>`;
    }).join('');
    return `<div class="pie-top"><span class="adm-hint">Pilih tahun:</span>${chips}</div>
      <div class="pie-wrap"><div class="pie">${svg}</div><div class="pie-legend">${legend}</div></div>`;
  }

  /* purata setiap komponen: panjang bar = tahun ini, garis hitam = tahun lepas */
  function componentRows(list, y, py) {
    const meterHtml = (v, ref) => `<div class="cmp wide"><div class="fill" style="width:${Math.max(0, Math.min(100, v))}%;background:linear-gradient(90deg,#3b82f6,#6a4dff)"></div>${isNum(ref) ? `<div class="avg" style="left:calc(${Math.max(0, Math.min(100, ref))}% - 1px)"></div>` : ''}</div>`;
    return SMET.map((m) => {
      const a = avgOf(list, y, m.k); if (!isNum(a)) return '';
      const b = py ? avgOf(list, py, m.k) : null, d = isNum(b) ? a - b : null;
      const hist = S.meta.years.map((yy) => { const v = avgOf(list, yy, m.k); return isNum(v) ? `${yy}: ${v.toFixed(1)}` : null; }).filter(Boolean).join(' • ');
      const tip = [m.name, ...S.meta.years.map((yy) => { const v = avgOf(list, yy, m.k); return `${yy}: ${isNum(v) ? v.toFixed(2) : 'tiada data'}`; }), isNum(d) ? `Perubahan vs ${py}: ${sgn(d)} mata${pctTag(a, b)}` : ''].filter(Boolean).join('|');
      return `<div class="mrow" data-tip="${esc(tip)}"><div class="mtop"><b>${esc(m.name)}</b><span>${a.toFixed(1)}${isNum(d) ? `<em class="${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(2)}${pctTag(a, b)}</em>` : ''}</span></div>${meterHtml(a, b)}<small>${esc(hist)}</small></div>`;
    }).join('');
  }

  /* carta bar menegak: purata sekolah bagi setiap komponen mengikut tahun */
  const YPAL = {
    1: [['#1fa85a', '#4ade80']],
    2: [['#5b8cff', '#8fb0ff'], ['#1fa85a', '#4ade80']],
    3: [['#9fb1dd', '#c3d0ee'], ['#5b8cff', '#8fb0ff'], ['#1fa85a', '#4ade80']],
    4: [['#c6d2ee', '#e0e8f8'], ['#9fb1dd', '#c3d0ee'], ['#5b8cff', '#8fb0ff'], ['#1fa85a', '#4ade80']],
    5: [['#dbe4f6', '#eef2fb'], ['#c6d2ee', '#e0e8f8'], ['#9fb1dd', '#c3d0ee'], ['#5b8cff', '#8fb0ff'], ['#1fa85a', '#4ade80']],
  };
  function avgBarChart(list, label) {
    const cy = S.meta.years.slice(-5);
    const pal = YPAL[cy.length] || YPAL[1];
    const mets = SMET.filter((m) => cy.some((yy) => isNum(avgOf(list, yy, m.k))));
    const dropped = SMET.filter((m) => !mets.includes(m));
    if (!mets.length) return '<div class="empty">Tiada data purata untuk pilihan ini.</div>';
    const nm = mets.length, n = cy.length;
    const W = nm <= 1 ? 440 : nm <= 3 ? 600 : 760;
    const L = 40, R = 10, T = 24, B = 66, H = 330;
    const pw = W - L - R, ph = H - T - B, slot = pw / nm, top = 100;
    const yPos = (v) => T + ph - (v / top) * ph;
    let g = '', defs = '';
    cy.forEach((yy, j) => {
      defs += `<linearGradient id="pavg_${yy}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${pal[j][1]}"/><stop offset="1" stop-color="${pal[j][0]}"/></linearGradient>`;
    });
    for (let t = 0; t <= top; t += 20) {
      g += `<line class="g-line" x1="${L}" x2="${W - R}" y1="${yPos(t)}" y2="${yPos(t)}"/><text class="g-ax" x="${L - 8}" y="${yPos(t)}" text-anchor="end" dominant-baseline="central" font-size="10.5" font-weight="600">${t}</text>`;
    }
    const bwMax = nm <= 1 ? 60 : nm <= 3 ? 38 : 22;
    const vfs = n > 3 ? 8.5 : nm <= 3 ? 11.5 : 9.5;
    mets.forEach((m, i) => {
      const cx = L + slot * i + slot / 2, gp = 3;
      const bw = Math.min(bwMax, (slot - 12 - (n - 1) * gp) / n);
      const tot = n * bw + (n - 1) * gp, x0 = cx - tot / 2;
      const yrData = cy.map((yy) => {
        const vals = list.map((s) => numv(s, yy, m.k)).filter(isNum);
        return { yy, n: vals.length, v: mean(vals) };
      });
      yrData.forEach((d, j) => {
        const bx = x0 + j * (bw + gp);
        if (isNum(d.v)) {
          const h = Math.max(ph * d.v / top, 2);
          g += `<rect x="${bx}" y="${T + ph - h}" width="${bw}" height="${h}" rx="4" fill="url(#pavg_${d.yy})"/><text class="g-val" x="${bx + bw / 2}" y="${T + ph - h - 5}" text-anchor="middle" font-size="${vfs}" font-weight="800">${d.v.toFixed(1)}</text>`;
        } else {
          g += `<text class="g-ax" x="${bx + bw / 2}" y="${T + ph - 6}" text-anchor="middle" font-size="9.5" font-weight="700">–</text>`;
        }
      });
      const av = yrData.filter((d) => isNum(d.v));
      const a0 = av.length > 1 ? av[0] : null;
      const a1 = av.length > 1 ? av[av.length - 1] : null;
      const diff = a0 && a1 ? a1.v - a0.v : null;
      const dp = a0 && a1 ? pctChg(a1.v, a0.v) : null;
      const tip = [
        `${m.name} • ${label}`,
        ...yrData.map((d) => `${d.yy}: ${isNum(d.v) ? `${d.v.toFixed(2)} (${d.n} sekolah)` : 'tiada data'}`),
        isNum(diff) ? `Perubahan ${a0.yy} ke ${a1.yy}: ${sgn(diff)} mata${isNum(dp) ? ` (${sgn(dp)}%)` : ''}` : '',
      ].filter(Boolean).join('|');
      g += `<rect class="hit" x="${L + slot * i + 2}" y="${T - 14}" width="${slot - 4}" height="${ph + 14}" rx="8" tabindex="0" data-tip="${esc(tip)}"/>`;
      m.short.forEach((ln, k) => {
        g += `<text class="g-lab" x="${cx}" y="${T + ph + 20 + k * 14}" text-anchor="middle" font-size="11" font-weight="600">${esc(ln)}</text>`;
      });
    });
    const legend = `<div class="legend-inline">${cy.map((yy, j) => `<span><i style="background:${pal[j][0]}"></i>${yy}</span>`).join('')}</div>`;
    const dnote = dropped.length ? `<p class="note" style="text-align:center;margin-top:8px">${dropped.map((m) => `${esc(m.name)} tidak dipaparkan kerana tiada data untuk ${esc(label)}`).join('. ')}.</p>` : '';
    return `<div class="chart-scroll"><svg viewBox="0 0 ${W} ${H}" style="max-width:${W}px;min-width:520px" role="img" aria-label="Carta bar purata sekolah mengikut komponen bagi ${esc(label)}"><defs>${defs}</defs>${g}</svg></div>${legend}${dnote}`;
  }
  function orderedJenisList() {
    const all = [...new Set(S.all.map((s) => s.jenis).filter(Boolean))];
    const prio = ['SMK', 'SK'];
    const head = prio.filter((j) => all.includes(j));
    const tail = all.filter((j) => !prio.includes(j)).sort();
    return [...head, ...tail];
  }

  /* carta: berapa banyak sekolah meningkat / kekal / menurun */
  function progressRows(list, y, py) {
    return SMET.map((m) => {
      let up = 0, same = 0, down = 0;
      list.forEach((s) => { const a = numv(s, y, m.k), b = numv(s, py, m.k); if (a === null || b === null) return; const d = a - b; if (d > 0.004) up++; else if (d < -0.004) down++; else same++; });
      return { m, up, same, down, n: up + same + down };
    }).filter((r) => r.n);
  }
  function progressChart(list, y, py) {
    const rows = progressRows(list, y, py);
    if (!rows.length) return '<div class="empty">Tiada data untuk dibandingkan.</div>';
    const W = 700, labelW = 150, bx = labelW + 12, rightW = 78, bwAll = W - bx - rightW - 8, rh = 36, H = rows.length * rh + 6;
    let g = '';
    rows.forEach((r, i) => {
      const yy = 6 + i * rh; let x = bx;
      g += `<text class="g-lab" x="${labelW}" y="${yy + 14}" text-anchor="end" dominant-baseline="central" font-size="11.5" font-weight="700">${esc(r.m.short.join(' '))}</text>`;
      [['up', '#22c55e', 'Meningkat'], ['same', '#94a3b8', 'Kekal'], ['down', '#f59e0b', 'Menurun']].forEach(([key, col, lbl]) => {
        const n = r[key]; if (!n) return;
        const w = bwAll * n / r.n;
        const tip = [`${r.m.name}`, `${lbl}: ${n} sekolah (${(n / r.n * 100).toFixed(0)}%)`, `Berbanding ${py} (${r.n} sekolah ada data)`].join('|');
        g += `<rect x="${x}" y="${yy}" width="${Math.max(w - 1, 1)}" height="28" rx="5" fill="${col}" data-tip="${esc(tip)}"/>`;
        if (w >= 26) g += `<text x="${x + w / 2}" y="${yy + 14}" text-anchor="middle" dominant-baseline="central" font-size="11.5" font-weight="800" fill="#fff" pointer-events="none">${n}</text>`;
        x += w;
      });
      g += `<text class="g-val" x="${W - 2}" y="${yy + 14}" text-anchor="end" dominant-baseline="central" font-size="12.5" font-weight="800">${Math.round(r.up / r.n * 100)}% naik</text>`;
    });
    return `<div class="chart-scroll"><svg viewBox="0 0 ${W} ${H}" style="min-width:440px" role="img" aria-label="Bilangan sekolah yang meningkat, kekal atau menurun">${g}</svg></div>
      <div class="legend-inline"><span><i style="background:#22c55e"></i>Meningkat</span><span><i style="background:#94a3b8"></i>Kekal</span><span><i style="background:#f59e0b"></i>Menurun</span></div>`;
  }

  /* pergerakan taraf */
  function movement(list, y, py) {
    const up = [], down = [], same = [];
    list.forEach((s) => {
      const a = tarafOf(s, y), b = tarafOf(s, py);
      if (!(a in TARAF_RANK) || !(b in TARAF_RANK)) return;
      (TARAF_RANK[a] > TARAF_RANK[b] ? up : TARAF_RANK[a] < TARAF_RANK[b] ? down : same).push(s);
    });
    const chips = (arr) => arr.length ? `<ul class="mv-list">${arr.slice(0, 10).map((s) => `<li><button type="button" data-open="${esc(s.kod)}">${esc(shortName(s.nama))}</button></li>`).join('')}${arr.length > 10 ? `<li class="adm-hint" style="align-self:center">+${arr.length - 10} lagi</li>` : ''}</ul>` : '';
    return `
      <div class="mv-box">
        <div class="stat"><span>Taraf naik</span><b class="up">${up.length}</b><span>sekolah</span></div>
        <div class="stat"><span>Taraf kekal</span><b>${same.length}</b><span>sekolah</span></div>
        <div class="stat"><span>Taraf turun</span><b class="${down.length ? 'down' : ''}">${down.length}</b><span>sekolah</span></div>
      </div>
      ${up.length ? `<div class="mv-h">Sekolah yang tarafnya naik</div>${chips(up)}` : ''}
      ${down.length ? `<div class="mv-h">Sekolah yang tarafnya turun</div>${chips(down)}` : ''}`;
  }
  const shortName = (n) => String(n).replace(/^SEKOLAH MENENGAH KEBANGSAAN /, 'SMK ').replace(/^SEKOLAH KEBANGSAAN /, 'SK ').replace(/^SEKOLAH JENIS KEBANGSAAN \(CINA\) /, 'SJK(C) ').replace(/^SEKOLAH JENIS KEBANGSAAN \(TAMIL\) /, 'SJK(T) ');

  /* jadual semua sekolah */
  const TCOLS = [
    { k: 'nama', label: 'Sekolah', get: (s) => s.nama, txt: true },
    { k: 'jenis', label: 'Jenis', get: (s) => s.jenis || '', txt: true },
    { k: 'kekuatan', label: 'Kekuatan Kami', get: (s, y) => numv(s, y, 'kekuatan') },
    { k: 'pengurusan', label: 'Pengurusan', get: (s, y) => numv(s, y, 'pengurusan') },
    { k: 'std5', label: 'Standard 5', get: (s, y) => numv(s, y, 'std5') },
    { k: 'dstd5', label: 'Perubahan', get: (s, y, py) => { const a = numv(s, y, 'std5'), b = py ? numv(s, py, 'std5') : null; return a !== null && b !== null ? a - b : null; } },
    { k: 'km', label: 'Kemenjadian Murid', get: (s, y) => numv(s, y, 'km') },
    { k: 'taraf', label: 'Taraf', get: (s, y) => (tarafOf(s, y) in TARAF_RANK ? TARAF_RANK[tarafOf(s, y)] : null) },
  ];
  function tableHTML(list, y, py) {
    const col = TCOLS.find((c) => c.k === S.sort.k) || TCOLS[4], dir = S.sort.dir;
    const rows = list.filter((s) => s.years[y]).map((s) => ({ s, key: col.get(s, y, py) }));
    rows.sort((a, b) => {
      if (a.key === null && b.key === null) return 0; if (a.key === null) return 1; if (b.key === null) return -1;
      return (col.txt ? String(a.key).localeCompare(String(b.key)) : a.key - b.key) * dir || a.s.nama.localeCompare(b.s.nama);
    });
    const th = TCOLS.map((c) => `<th scope="col" aria-sort="${c.k === S.sort.k ? (dir === 1 ? 'ascending' : 'descending') : 'none'}"><button type="button" data-sort="${c.k}">${c.label}${c.k === S.sort.k ? (dir === 1 ? ' ▲' : ' ▼') : ''}</button></th>`).join('');
    const body = rows.map(({ s }) => {
      const t = tarafOf(s, y), a5 = numv(s, y, 'std5'), b5 = py ? numv(s, py, 'std5') : null, d = (a5 !== null && b5 !== null) ? a5 - b5 : null;
      return `<tr class="clickable" data-open="${esc(s.kod)}"><td class="l">${esc(s.nama)}<small>${esc(s.kod)}</small></td><td>${esc(s.jenis || '–')}</td>
        <td>${fx(numv(s, y, 'kekuatan'))}</td><td>${fx(numv(s, y, 'pengurusan'))}</td><td>${fx(a5)}</td>
        <td class="${isNum(d) ? (d >= 0 ? 'up' : 'down') : 'dash'}">${isNum(d) ? `${d >= 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(2)}${pctTag(a5, b5)}` : '–'}</td>
        <td>${fx(numv(s, y, 'km'))}</td>
        <td>${t ? `<span class="tpill" style="background:${TARAF_COLOR[t] || '#64748b'}">${esc(nice(t))}</span>` : '<span class="dash">–</span>'}</td></tr>`;
    }).join('');
    return `<div class="tbl-scroll"><table class="adm st"><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  function statsKpis(list, y, py) {
    const withY = list.filter((s) => s.years[y]);
    const a5 = avgOf(list, y, 'std5'), p5 = py ? avgOf(list, py, 'std5') : null;
    const akm = avgOf(list, y, 'km'), pkm = py ? avgOf(list, py, 'km') : null;
    const d5 = (isNum(a5) && isNum(p5)) ? a5 - p5 : null;
    const dkm = (isNum(akm) && isNum(pkm)) ? akm - pkm : null;
    const cem = withY.filter((s) => String(tarafOf(s, y) || '').startsWith('CEMERLANG')).length;
    let both = 0, up = 0;
    if (py) list.forEach((s) => { const a = numv(s, y, 'std5'), b = numv(s, py, 'std5'); if (a !== null && b !== null) { both++; if (a > b) up++; } });
    const jc = {}; withY.forEach((s) => { const j = s.jenis || 'Lain-lain'; jc[j] = (jc[j] || 0) + 1; });
    const jtxt = Object.keys(jc).sort((a, b) => jc[b] - jc[a]).slice(0, 3).map((j) => `${j} ${jc[j]}`).join(' • ');
    const dtxt = (a, b, d) => (isNum(d) ? `${d >= 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(2)} mata${pctTag(a, b)} vs ${py}` : (py ? 'Tiada data tahun lepas' : 'Tahun pertama dalam data'));
    const card = (cls, ic, col, lbl, val, sub, tip) => `<div class="kpi ${cls}" data-tip="${esc(tip)}"><div class="badge">${kicon(ic, col)}</div><div class="txt"><div class="lbl">${lbl}</div><div class="val">${val}</div><div class="sub">${sub}</div></div></div>`;
    return `<section class="kpis" aria-label="Petunjuk utama PPD">
      ${card('k-blue', 'school', '#2b4eea', 'Jumlah Sekolah', withY.length, esc(jtxt) || '&nbsp;', `Sekolah dengan data ${y}|${jtxt}`)}
      ${card('k-green', 'target', '#0f9d58', 'Purata Standard 5', fx(a5), dtxt(a5, p5, d5), `Purata skor Standard 5 ${y}|${withY.length} sekolah`)}
      ${card('k-purple', 'trend', '#6d28d9', 'Purata Kemenjadian Murid', fx(akm), dtxt(akm, pkm, dkm), `Purata Kemenjadian Murid ${y}`)}
      ${card('k-orange', 'trophy', '#d97706', 'Sekolah Cemerlang', cem, withY.length ? `${(cem / withY.length * 100).toFixed(0)}% daripada ${withY.length} sekolah` : '&nbsp;', `Taraf Cemerlang K1 dan K2 pada ${y}`)}
      ${card('k-teal', 'up', '#0e7fa8', 'Sekolah Meningkat', py && both ? `${up} / ${both}` : '–', py ? `Standard 5 berbanding ${py}` : 'Tahun pertama dalam data', `Sekolah yang skor Standard 5 naik berbanding ${py || 'tahun lepas'}`)}
    </section>`;
  }

  /* rumusan dalam ayat biasa */
  function insights(list, y, py) {
    const out = [];
    const a1 = avgOf(list, y, 'std5'), a0 = py ? avgOf(list, py, 'std5') : null;
    if (isNum(a1)) out.push(isNum(a0)
      ? [a1 >= a0 ? 'up' : 'down', `Purata Standard 5 ${a1 >= a0 ? 'naik' : 'turun'} daripada <b>${a0.toFixed(1)}</b> (${py}) kepada <b>${a1.toFixed(1)}</b> (${y}), iaitu ${sgn(a1 - a0)} mata${pctTag(a1, a0)}.`]
      : ['info', `Purata Standard 5 ialah <b>${a1.toFixed(1)}</b> (${y}).`]);
    if (py) {
      let both = 0, up = 0;
      list.forEach((s) => { const a = numv(s, y, 'std5'), b = numv(s, py, 'std5'); if (a !== null && b !== null) { both++; if (a > b) up++; } });
      if (both) out.push(['up', `<b>${up} daripada ${both} sekolah</b> (${Math.round(up / both * 100)}%) meningkat dalam Standard 5 berbanding ${py}.`]);
    }
    const cem = S.meta.years.map((yy) => [yy, list.filter((s) => String(tarafOf(s, yy) || '').startsWith('CEMERLANG')).length, list.filter((s) => tarafOf(s, yy)).length]).filter((x) => x[2]);
    if (cem.length > 1) out.push(['up', `Bilangan sekolah Cemerlang: ${cem.map((x) => `<b>${x[1]}</b> (${x[0]})`).join(' → ')}.`]);
    if (py) {
      let up = 0, same = 0, down = 0;
      list.forEach((s) => { const a = tarafOf(s, y), b = tarafOf(s, py); if (!(a in TARAF_RANK) || !(b in TARAF_RANK)) return; TARAF_RANK[a] > TARAF_RANK[b] ? up++ : TARAF_RANK[a] < TARAF_RANK[b] ? down++ : same++; });
      if (up + same + down) out.push(['info', `Berbanding ${py}: <b>${up}</b> sekolah naik taraf, <b>${same}</b> kekal dan <b>${down}</b> turun.`]);
      const worst = progressRows(list, y, py).sort((p, q) => q.down / q.n - p.down / p.n)[0];
      if (worst && worst.down) out.push(['warn', `Komponen yang paling ramai sekolah mengalami penurunan: <b>${esc(worst.m.name)}</b> (${worst.down} sekolah). Ini boleh menjadi fokus sokongan PPD.`]);
    }
    const ico = { up: '▲', down: '▼', warn: '!', info: '•' };
    return `<ul class="insights">${out.map(([k, t]) => `<li><span class="ib ${k}">${ico[k]}</span><span>${t}</span></li>`).join('')}</ul>`;
  }

  const STABS = [['taraf', 'Taraf sekolah'], ['komponen', 'Skor komponen'], ['perkembangan', 'Perkembangan'], ['jadual', 'Senarai sekolah']];

  function renderStatsBody() {
    const y = S.sy, py = prevYear(y), list = pool();
    const withY = list.filter((s) => s.years[y]).length;
    const scopeLbl = S.sj || 'Keseluruhan';
    const jTabs = [['', 'Keseluruhan'], ...orderedJenisList().map((j) => [j, j])];
    const jChips = jTabs.map(([val, lbl]) => `<button type="button" role="tab" class="${val === S.sj ? 'on' : ''}" aria-selected="${val === S.sj}" data-sjenis="${esc(val)}">${esc(lbl)}</button>`).join('');
    const cy = S.meta.years.slice(-5);
    const range = cy.length > 1 ? `${cy[0]} - ${cy[cy.length - 1]}` : (cy[0] || '');
    if (!STABS.some((t) => t[0] === S.stab)) S.stab = 'taraf';
    const panels = {
      taraf: `<p class="q">Berapa banyak sekolah pada setiap peringkat taraf pada ${y}?</p><p class="note">Setiap bahagian carta pai ialah satu peringkat taraf. Senarai di sebelah menunjukkan bilangan tepat, termasuk peringkat yang sangat kecil.</p>${tarafPie(list, y, py)}
        ${py ? `<p class="q" style="margin-top:26px">Bagaimana taraf sekolah bergerak berbanding ${py}?</p><p class="note">Klik nama sekolah untuk membuka dashboardnya.</p>${movement(list, y, py)}` : ''}`,
      komponen: `<p class="q">Berapa purata skor bagi setiap komponen?</p><p class="note">Panjang bar ialah purata ${y}.${py ? ` Garis hitam ialah purata ${py}.` : ''}</p><div style="margin-top:6px">${componentRows(list, y, py)}</div>`,
      perkembangan: py
        ? `<p class="q">Berapa banyak sekolah yang skornya meningkat berbanding ${py}?</p><p class="note">Setiap baris ialah satu komponen. Hijau = meningkat, kelabu = kekal, jingga = menurun.</p>${progressChart(list, y, py)}`
        : `<div class="notice" style="margin-top:14px">${y} ialah tahun pertama dalam data, jadi belum ada perbandingan dengan tahun lepas.</div>`,
      jadual: `<p class="q">Cari sekolah dalam senarai</p><p class="note">Disusun mengikut nama. Klik tajuk lajur untuk menyusun semula, atau klik baris untuk membuka dashboard sekolah.</p><div id="allTable">${tableHTML(list, y, py)}</div>`,
    };
    const tabs = STABS.map(([k, label]) => `<button type="button" role="tab" class="${k === S.stab ? 'on' : ''}" aria-selected="${k === S.stab}" data-stab="${k}">${label}</button>`).join('');
    $('#statsBody').innerHTML = `
      ${statsKpis(list, y, py)}
      <section class="card" style="margin-top:14px">
        <div class="card-h">
          <div>
            <h2>Purata Skor Sekolah Mengikut Komponen ${esc(range)}</h2>
            <p class="note">Paparan: <b>${esc(scopeLbl)}</b> (${list.length} sekolah). Bandingkan purata Skor Kekuatan Kami, SKPK, Pengurusan Kami, Std 4, Pencapaian Kami (Std 5) dan Kemenjadian Murid.</p>
          </div>
          <span class="hint-chip">Arahkan kursor</span>
        </div>
        <div class="seg" role="tablist" aria-label="Tapis mengikut jenis sekolah" style="margin-top:0;margin-bottom:10px">${jChips}</div>
        ${avgBarChart(list, scopeLbl)}
      </section>
      <section class="card" style="margin-top:14px">
        <div class="card-h"><div><h2>Rumusan ${y}</h2><p class="note">Ringkasan prestasi ${withY} sekolah dalam ayat mudah.</p></div></div>
        ${insights(list, y, py)}
      </section>
      <section class="card" style="margin-top:14px">
        <div class="card-h"><div><h2>Lihat Butiran</h2><p class="note">Pilih satu paparan di bawah. Satu paparan ditunjukkan pada satu masa.</p></div></div>
        <div class="seg" role="tablist" aria-label="Paparan butiran">${tabs}</div>
        ${STABS.map(([k]) => `<div class="spanel ${k === S.stab ? '' : 'hidden'}" data-p="${k}" role="tabpanel">${panels[k]}</div>`).join('')}
      </section>`;
  }

  function renderStats() {
    const yrs = S.meta.years.slice().reverse();
    const jenisList = orderedJenisList();
    $('#adminStats').innerHTML = topbar('Statistik Keseluruhan', 'Prestasi semua sekolah PPD Tuaran', `
        <label class="pill"><span>Tahun</span><select id="sYear" aria-label="Pilih tahun">${yrs.map((y) => `<option value="${y}" ${y === S.sy ? 'selected' : ''}>${y}</option>`).join('')}</select></label>
        <label class="pill"><span>Jenis sekolah</span><select id="sJenis" aria-label="Tapis mengikut jenis"><option value="">Keseluruhan</option>${jenisList.map((j) => `<option value="${esc(j)}" ${j === S.sj ? 'selected' : ''}>${esc(j)}</option>`).join('')}</select></label>`) +
      '<p class="adm-msg hidden" id="stMsg" role="alert"></p><div id="statsBody"></div>';
    P.applyThemeUI();
    renderStatsBody();
  }

  async function showStats() {
    P.setMode('stats');
    $('#adminStats').innerHTML = topbar('Statistik Keseluruhan', 'Prestasi semua sekolah PPD Tuaran') + '<div class="notice">Memuatkan statistik semua sekolah…</div>';
    P.applyThemeUI();
    try {
      if (!S.all) S.all = (await call('export')).schools;
    } catch (e) {
      $('#adminStats').innerHTML = topbar('Statistik Keseluruhan', 'Prestasi semua sekolah PPD Tuaran') + `<div class="banner err"><b>Gagal memuatkan statistik.</b> ${esc(e.message)}</div>`;
      P.applyThemeUI(); return;
    }
    if (!S.sy || !S.meta.years.includes(S.sy)) S.sy = S.meta.years[S.meta.years.length - 1];
    renderStats();
  }

  (function bindStats() {
    const box = $('#adminStats');
    box.addEventListener('change', (e) => {
      if (e.target.id === 'sYear') { S.sy = e.target.value; renderStatsBody(); }
      else if (e.target.id === 'sJenis') { S.sj = e.target.value; renderStatsBody(); }
    });
    box.addEventListener('click', async (e) => {
      const jb = e.target.closest('[data-sjenis]');
      if (jb) { S.sj = jb.dataset.sjenis; const sel = $('#sJenis'); if (sel) sel.value = S.sj; renderStatsBody(); return; }
      const yb = e.target.closest('[data-year]');
      if (yb) { S.sy = yb.dataset.year; const sel = $('#sYear'); if (sel) sel.value = S.sy; renderStatsBody(); return; }
      const tb = e.target.closest('[data-stab]');
      if (tb) {
        S.stab = tb.dataset.stab;
        $$('[data-stab]', box).forEach((b) => { const on = b.dataset.stab === S.stab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
        $$('.spanel', box).forEach((pn) => pn.classList.toggle('hidden', pn.dataset.p !== S.stab));
        return;
      }
      const sb = e.target.closest('[data-sort]');
      if (sb) {
        const k = sb.dataset.sort;
        S.sort = S.sort.k === k ? { k, dir: -S.sort.dir } : { k, dir: TCOLS.find((c) => c.k === k).txt ? 1 : -1 };
        $('#allTable').innerHTML = tableHTML(pool(), S.sy, prevYear(S.sy)); return;
      }
      const o = e.target.closest('[data-open]');
      if (o) {
        P.state.adminFrom = 'stats';
        try { await P.openSchool(o.dataset.open); }
        catch (err) { const m = $('#stMsg'); if (m) { m.textContent = err.message; m.className = 'adm-msg err'; } }
      }
    });
  })();

  /* ---------- antara muka awam ---------- */
  A.enter = async function () { S.q = S.jenis = S.per = S.taraf = ''; S.files = []; await refresh(); A.show('list'); };
  A.show = function (which) {
    if (which === 'upload') { renderUpload(); P.setMode('upload'); }
    else if (which === 'stats') { showStats(); }
    else { renderList(); P.setMode('list'); }
  };
  A.reset = function () { S.schools = []; S.meta = null; S.sy = ''; S.sj = ''; S.files = []; S.q = S.jenis = S.per = S.taraf = ''; };
  P.admin = A;
})();
