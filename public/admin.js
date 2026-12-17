/* Panel admin: senarai sekolah (carian + tapisan) dan muat naik Excel.
 * Dimuatkan selepas skrip utama; menggunakan jambatan window.PPDT. */
(function () {
  'use strict';
  const P = window.PPDT;
  const { $, $$, esc, isNum } = P;
  const A = {};

  const S = { schools: [], meta: null, q: '', jenis: '', per: '', taraf: '', sel: -1, items: [], files: [], saving: false };

  const JENIS_DESC = { 'SK': 'Sekolah Kebangsaan', 'SMK': 'Sekolah Menengah Kebangsaan', 'SJK(C)': 'Sekolah Jenis Kebangsaan (Cina)', 'SJK(T)': 'Sekolah Jenis Kebangsaan (Tamil)' };
  const TARAF_ORDER = ['CEMERLANG K1', 'CEMERLANG K2', 'CEMERLANG', 'BAIK K1', 'BAIK K2', 'BAIK K3', 'BAIK', 'SEDERHANA', 'PERLU TINDAKAN SEGERA'];
  const TARAF_COLOR = { 'CEMERLANG K1': '#7c3aed', 'CEMERLANG K2': '#16a34a', 'CEMERLANG': '#16a34a', 'BAIK K1': '#2563eb', 'BAIK K2': '#0d9488', 'BAIK K3': '#ca8a04', 'BAIK': '#6366f1', 'SEDERHANA': '#ea580c', 'PERLU TINDAKAN SEGERA': '#dc2626' };
  const nice = (t) => (t ? String(t).toLowerCase().replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toUpperCase()) : '–');
  const fmtDate = (iso) => { try { return new Date(iso).toLocaleString('ms-MY', { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return iso; } };
  const SEARCH_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

  /* ---------- API ---------- */
  async function call(action, extra) {
    const res = await fetch('/api/admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ code: P.state.adminCode, action }, extra || {})) });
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
  function filtered() {
    const toks = tokens();
    const list = S.schools.filter((s) =>
      (!S.jenis || s.jenis === S.jenis) && (!S.per || s.peringkat === S.per) && (!S.taraf || s.taraf === S.taraf) && (!toks.length || matchTokens(s, toks)));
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
    const m = S.meta, ly = m.years[m.years.length - 1];
    const uniq = (k) => [...new Set(S.schools.map((s) => s[k]).filter(Boolean))].sort();
    const tarafs = [...new Set(S.schools.map((s) => s.taraf).filter(Boolean))].sort((a, b) => (TARAF_ORDER.indexOf(a) + 99) % 99 - (TARAF_ORDER.indexOf(b) + 99) % 99);
    const opts = (arr, cur, all, fmtFn) => `<option value="">${all}</option>` + arr.map((v) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(fmtFn ? fmtFn(v) : v)}</option>`).join('');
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
    const list = filtered(), total = S.schools.length;
    const active = S.q.trim() || S.jenis || S.per || S.taraf;
    $('#admCount').textContent = `Menunjukkan ${list.length} daripada ${total} sekolah${active ? ' • tapisan aktif' : ''}`;
    const toks = tokens();
    $('#admRows').innerHTML = list.length ? list.map((s) => `
      <tr class="clickable" data-kod="${esc(s.kod)}">
        <td class="l mono">${highlight(s.kod, toks)}</td>
        <td class="l">${highlight(s.nama, toks)}</td>
        <td>${highlight(s.jenis || '–', toks)}</td>
        <td>${esc(nice(s.peringkat))}</td>
        <td>${s.taraf ? `<span class="tpill" style="background:${TARAF_COLOR[s.taraf] || '#64748b'}">${esc(nice(s.taraf))}</span>` : '<span class="dash">–</span>'}</td>
        <td class="r"><button type="button" class="btn-open" data-open="${esc(s.kod)}">Buka</button></td>
      </tr>`).join('') : '<tr><td colspan="6" class="dash" style="padding:28px">Tiada sekolah sepadan dengan carian atau tapisan ini.</td></tr>';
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
    $('#fJenis').addEventListener('change', (e) => { S.jenis = e.target.value; renderRows(); });
    $('#fPer').addEventListener('change', (e) => { S.per = e.target.value; renderRows(); });
    $('#fTaraf').addEventListener('change', (e) => { S.taraf = e.target.value; renderRows(); });
    $('#fReset').addEventListener('click', () => { S.q = S.jenis = S.per = S.taraf = ''; renderList(); $('#admQ').focus(); });
    $('#admRows').addEventListener('click', (e) => {
      const b = e.target.closest('[data-open]'); const tr = e.target.closest('tr[data-kod]');
      const kod = b ? b.dataset.open : tr ? tr.dataset.kod : null; if (kod) openSchool(kod);
    });
  }

  /* ---------- muat naik ---------- */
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

  function renderUpload() {
    const m = S.meta;
    const stats = m.years.map((y) => `<div class="stat"><span>Data ${y}</span><b>${m.counts[y] || 0}</b><span>sekolah</span></div>`).join('');
    const storage = m.storage ? '' : `
      <div class="banner warn"><b>Storan belum disambungkan.</b> Anda boleh memilih dan menyemak fail, tetapi data belum boleh disimpan. Untuk menghidupkannya:
        <ol><li>Di Vercel, buka projek ini, pilih <b>Storage</b>, kemudian <b>Create Database</b> dan pilih <b>Upstash for Redis</b> (pelan percuma).</li>
        <li>Pilih <b>Connect to Project</b> untuk projek ini.</li><li><b>Redeploy</b> projek, kemudian muat naik semula di halaman ini.</li></ol></div>`;
    $('#adminUpload').innerHTML = `
      ${topbar('Muat Naik Data', 'Kemas kini data semua sekolah daripada fail Excel')}
      ${storage}
      <section class="card" style="margin-top:14px">
        <div class="card-h"><div><h2>Data Semasa</h2><p class="note">${m.updatedAt ? 'Dikemas kini terakhir: ' + esc(fmtDate(m.updatedAt)) : 'Masih menggunakan data asal yang disertakan bersama aplikasi.'}</p></div></div>
        <div class="stat-grid">${stats}</div>
        <div class="adm-actions">
          <button type="button" class="btn-ghost small" id="btnExport">Muat turun sandaran (JSON)</button>
          <button type="button" class="btn-ghost small" id="btnRestore" ${m.canRestore ? '' : 'disabled'}>Pulihkan versi sebelumnya</button>
        </div>
        <p class="adm-msg hidden" id="upMsg" role="alert"></p>
      </section>
      <section class="card" style="margin-top:14px">
        <div class="card-h"><div><h2>Muat Naik Fail Excel</h2><p class="note">Format yang disokong: fail Excel (.xlsx) dengan susunan lajur seperti fail 2025, 2024 atau 2023. Anda boleh pilih beberapa fail serentak.</p></div></div>
        <label class="drop" id="drop" for="upFile" tabindex="0"><b>Klik untuk pilih fail Excel atau seret fail ke sini</b><span>.xlsx sahaja</span></label>
        <input type="file" id="upFile" accept=".xlsx" multiple class="sr">
        <div id="fileList"></div>
        <div class="adm-actions" id="upActions"></div>
        <div id="upResult"></div>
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
    $('#btnRestore').addEventListener('click', doRestore);
  }
  function upMsg(text, ok) { const el = $('#upMsg'); if (!el) return; el.textContent = text || ''; el.className = 'adm-msg' + (text ? (ok ? ' ok' : ' err') : ' hidden'); }

  async function addFiles(files) {
    if (!files.length) return;
    $('#upResult').innerHTML = '';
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
    act.innerHTML = S.files.length ? `<button type="button" class="btn-fill" id="btnSave" ${okCount && !issues.length && !S.saving && S.meta.storage ? '' : 'disabled'}>${S.saving ? 'Menyimpan…' : 'Simpan dan kemas kini data'}</button>
      <button type="button" class="btn-ghost" id="btnClear">Kosongkan senarai</button>
      ${issues.length ? `<span class="adm-hint">${esc(issues[0])}</span>` : (!S.meta.storage && okCount ? '<span class="adm-hint">Sambungkan storan dahulu untuk menyimpan.</span>' : '')}` : '';
    $$('[data-rm]', list).forEach((b) => b.addEventListener('click', () => { S.files = S.files.filter((f) => f.id !== b.dataset.rm); renderFiles(); }));
    $$('[data-year]', list).forEach((s) => s.addEventListener('change', () => { S.files.find((f) => f.id === s.dataset.year).year = s.value; renderFiles(); }));
    const save = $('#btnSave'); if (save) save.addEventListener('click', doSave);
    const clr = $('#btnClear'); if (clr) clr.addEventListener('click', () => { S.files = []; $('#upResult').innerHTML = ''; renderFiles(); });
  }

  async function doSave() {
    const ok = S.files.filter((f) => f.res && f.res.ok);
    const years = ok.map((f) => f.year).sort();
    if (!window.confirm(`Simpan data tahun ${years.join(', ')}? Data tahun tersebut bagi sekolah dalam fail akan digantikan. Anda boleh memulihkan versi sebelumnya kemudian.`)) return;
    S.saving = true; renderFiles(); $('#upResult').innerHTML = '';
    try {
      const r = await call('import', { uploads: ok.map((f) => ({ year: f.year, rows: f.res.rows })) });
      S.files = []; S.all = null; S.sy = '';
      await refresh();
      renderUpload();
      $('#upResult').innerHTML = `<div class="banner ok"><b>Data berjaya dikemas kini.</b><ul>${r.summary.map((s) => `<li>Tahun ${esc(s.year)}: ${s.updated} sekolah dikemas kini${s.added ? `, ${s.added} sekolah baharu ditambah` : ''}.</li>`).join('')}</ul>Sekolah yang tiada dalam fail tidak diubah. Perubahan terus kelihatan pada dashboard sekolah.</div>`;
    } catch (e) {
      S.saving = false; renderFiles();
      $('#upResult').innerHTML = `<div class="banner err"><b>Gagal menyimpan.</b> ${esc(e.message)}</div>`;
    }
    S.saving = false;
  }
  async function doExport() {
    try {
      const r = await call('export');
      const blob = new Blob([JSON.stringify(r, null, 1)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = `sandaran-data-ppd-tuaran-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (e) { upMsg(e.message, false); }
  }
  async function doRestore() {
    if (!window.confirm('Pulihkan data kepada versi sebelum muat naik terakhir? Data semasa akan disimpan sebagai versi sebelumnya.')) return;
    try { await call('restore'); S.all = null; await refresh(); renderUpload(); upMsg('Data dipulihkan kepada versi sebelumnya.', true); }
    catch (e) { upMsg(e.message, false); }
  }

  /* ---------- statistik keseluruhan ---------- */
  const SMET = [
    { k: 'std5', name: 'Skor Keseluruhan Standard 5', short: ['Standard 5'], grad: ['#2b4eea', '#5b8cff'] },
    { k: 'km', name: 'Kemenjadian Murid', short: ['Kemenjadian', 'Murid'], grad: ['#6d28d9', '#a678ff'] },
    { k: 'pengurusan', name: 'Skor Pengurusan (Standard 1 - 3.3)', short: ['Pengurusan', 'Std 1 - 3.3'], grad: ['#f08a00', '#ffbe3d'] },
    { k: 'pencerapan', name: 'Skor Pencerapan', short: ['Pencerapan'], grad: ['#0e9f8e', '#4fe0cf'] },
    { k: 'skpk', name: 'Skor SKPK', short: ['SKPK'], grad: ['#d6336c', '#ff7aa8'] },
    { k: 'kekuatan', name: 'Skor Kekuatan Kami', short: ['Kekuatan', 'Kami'], grad: ['#0f9d58', '#4ade80'] },
    { k: 'pengurusanKami', name: 'Skor Pengurusan Kami', short: ['Pengurusan', 'Kami'], grad: ['#0e7fa8', '#22d3ee'] },
  ];
  const SM = Object.fromEntries(SMET.map((m) => [m.k, m]));
  const YPAL = {
    1: [['#1fa85a', '#4ade80']],
    2: [['#5b8cff', '#8fb0ff'], ['#1fa85a', '#4ade80']],
    3: [['#9fb1dd', '#c3d0ee'], ['#5b8cff', '#8fb0ff'], ['#1fa85a', '#4ade80']],
    4: [['#c6d2ee', '#e0e8f8'], ['#9fb1dd', '#c3d0ee'], ['#5b8cff', '#8fb0ff'], ['#1fa85a', '#4ade80']],
    5: [['#dbe4f6', '#eef2fb'], ['#c6d2ee', '#e0e8f8'], ['#9fb1dd', '#c3d0ee'], ['#5b8cff', '#8fb0ff'], ['#1fa85a', '#4ade80']],
  };
  const TARAF_RANK = { 'PERLU TINDAKAN SEGERA': 0, 'SEDERHANA': 1, 'BAIK K3': 2, 'BAIK': 2.5, 'BAIK K2': 3, 'BAIK K1': 4, 'CEMERLANG K2': 5, 'CEMERLANG': 5, 'CEMERLANG K1': 6 };
  const SICON = {
    school: '<path d="M3 21h18"/><path d="M5 21V8l7-5 7 5v13"/><path d="M9 21v-6h6v6"/>',
    target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    trend: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
    trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
    up: '<path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>',
  };
  const kicon = (n, c) => `<svg viewBox="0 0 24 24" stroke="${c}" aria-hidden="true">${SICON[n]}</svg>`;

  Object.assign(S, { all: null, sy: '', sj: '', metric: 'std5', sort: { k: 'std5', dir: -1 } });

  const numv = (s, y, k) => { const d = s.years && s.years[y]; const v = d ? d[k] : null; return isNum(v) ? v : null; };
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const fx = (v, d = 2) => (isNum(v) ? v.toFixed(d) : '–');
  const sgn = (d) => (d >= 0 ? '+' : '−') + Math.abs(d).toFixed(2);
  const prevYear = (y) => { const py = String(+y - 1); return S.meta.years.includes(py) ? py : null; };
  const pool = () => S.all.filter((s) => !S.sj || s.jenis === S.sj);
  const avgOf = (list, y, k) => mean(list.map((s) => numv(s, y, k)).filter(isNum));
  const tarafOf = (s, y) => (s.years[y] ? s.years[y].taraf : null);

  /* carta: taburan taraf mengikut tahun (bar bertindan) */
  function tarafChart(list) {
    const yrs = S.meta.years;
    const present = TARAF_ORDER.filter((t) => list.some((s) => yrs.some((y) => tarafOf(s, y) === t)));
    const order = present.slice().reverse(); // bawah = paling rendah
    const totals = yrs.map((y) => list.filter((s) => s.years[y]).length);
    const max = Math.max(...totals, 1), yMax = Math.ceil(max / 10) * 10, step = yMax > 40 ? 20 : 10;
    const W = 560, H = 300, L = 40, R = 10, T = 20, B = 42, pw = W - L - R, ph = H - T - B, slot = pw / yrs.length, bw = Math.min(74, slot * 0.6);
    const yy = (v) => T + ph - (v / yMax) * ph;
    let g = '';
    for (let t = 0; t <= yMax; t += step) g += `<line class="g-line" x1="${L}" x2="${W - R}" y1="${yy(t)}" y2="${yy(t)}"/><text class="g-ax" x="${L - 8}" y="${yy(t)}" text-anchor="end" dominant-baseline="central" font-size="10.5" font-weight="600">${t}</text>`;
    yrs.forEach((y, i) => {
      const cx = L + slot * i + slot / 2; let acc = 0;
      order.forEach((t) => {
        const n = list.filter((s) => tarafOf(s, y) === t).length; if (!n) return;
        const y0 = yy(acc), y1 = yy(acc + n), h = y0 - y1;
        const tip = [`${nice(t)} • ${y}`, `${n} sekolah (${(n / totals[i] * 100).toFixed(1)}% daripada ${totals[i]})`].join('|');
        g += `<rect x="${cx - bw / 2}" y="${y1}" width="${bw}" height="${Math.max(h - 1, 1)}" rx="3" fill="${TARAF_COLOR[t] || '#64748b'}" data-tip="${esc(tip)}"/>`;
        if (h >= 15) g += `<text x="${cx}" y="${y1 + h / 2}" text-anchor="middle" dominant-baseline="central" font-size="11" font-weight="800" fill="#fff" pointer-events="none">${n}</text>`;
        acc += n;
      });
      g += `<text class="g-lab" x="${cx}" y="${H - B + 24}" text-anchor="middle" font-size="12.5" font-weight="800" ${y === S.sy ? 'style="fill:#2f6bff"' : ''}>${y}</text>`;
    });
    const legend = present.map((t) => `<span><i style="background:${TARAF_COLOR[t] || '#64748b'}"></i>${esc(nice(t))}</span>`).join('');
    return `<div class="chart-scroll"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Bilangan sekolah mengikut taraf bagi setiap tahun">${g}</svg></div><div class="legend-inline">${legend}</div>`;
  }

  /* carta: purata skor mengikut komponen bagi setiap tahun */
  function avgChart(list) {
    const cy = S.meta.years.slice(-5), pal = YPAL[cy.length] || YPAL[1], n = cy.length;
    const W = 720, H = 320, L = 40, R = 10, T = 22, B = 58, pw = W - L - R, ph = H - T - B, nm = SMET.length, slot = pw / nm;
    const yy = (v) => T + ph - (v / 100) * ph;
    let g = '', defs = '';
    cy.forEach((y, j) => { defs += `<linearGradient id="sa${y}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${pal[j][1]}"/><stop offset="1" stop-color="${pal[j][0]}"/></linearGradient>`; });
    for (let t = 0; t <= 100; t += 20) g += `<line class="g-line" x1="${L}" x2="${W - R}" y1="${yy(t)}" y2="${yy(t)}"/><text class="g-ax" x="${L - 8}" y="${yy(t)}" text-anchor="end" dominant-baseline="central" font-size="10.5" font-weight="600">${t}</text>`;
    SMET.forEach((m, i) => {
      const cx = L + slot * i + slot / 2, gp = 3, bw = Math.min(21, (slot - 14 - (n - 1) * gp) / n), tot = n * bw + (n - 1) * gp, x0 = cx - tot / 2;
      const vals = cy.map((y) => avgOf(list, y, m.k));
      vals.forEach((v, j) => {
        const bx = x0 + j * (bw + gp);
        if (isNum(v)) { const h = Math.max(ph * v / 100, 2); g += `<rect x="${bx}" y="${T + ph - h}" width="${bw}" height="${h}" rx="4" fill="url(#sa${cy[j]})"/><text class="g-val" x="${bx + bw / 2}" y="${T + ph - h - 5}" text-anchor="middle" font-size="${n > 3 ? 8.5 : 9.5}" font-weight="800">${v.toFixed(1)}</text>`; }
        else g += `<text class="g-ax" x="${bx + bw / 2}" y="${T + ph - 6}" text-anchor="middle" font-size="9.5" font-weight="700">–</text>`;
      });
      const have = vals.map((v, j) => [cy[j], v]).filter((x) => isNum(x[1]));
      const d = have.length > 1 ? have[have.length - 1][1] - have[0][1] : null;
      const tip = [m.name, ...cy.map((y, j) => `${y}: ${isNum(vals[j]) ? vals[j].toFixed(2) : 'tiada data'}`), isNum(d) ? `Perubahan ${have[0][0]} ke ${have[have.length - 1][0]}: ${sgn(d)} mata` : ''].filter(Boolean).join('|');
      g += `<rect class="hit" x="${L + slot * i + 2}" y="${T - 14}" width="${slot - 4}" height="${ph + 14}" rx="8" tabindex="0" data-tip="${esc(tip)}"/>`;
      m.short.forEach((ln, k) => { g += `<text class="g-lab" x="${cx}" y="${T + ph + 20 + k * 14}" text-anchor="middle" font-size="11" font-weight="600">${esc(ln)}</text>`; });
    });
    const legend = cy.map((y, j) => `<span><i style="background:${pal[j][0]}"></i>${y}</span>`).join('');
    return `<div class="chart-scroll"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Purata skor mengikut komponen bagi setiap tahun"><defs>${defs}</defs>${g}</svg></div><div class="legend-inline">${legend}</div>`;
  }

  /* carta: berapa banyak sekolah meningkat / kekal / menurun */
  function progressChart(list, y, py) {
    const rows = SMET.map((m) => {
      let up = 0, same = 0, down = 0;
      list.forEach((s) => { const a = numv(s, y, m.k), b = numv(s, py, m.k); if (a === null || b === null) return; const d = a - b; if (d > 0.004) up++; else if (d < -0.004) down++; else same++; });
      return { m, up, same, down, n: up + same + down };
    }).filter((r) => r.n);
    if (!rows.length) return '<div class="empty">Tiada data untuk dibandingkan.</div>';
    const W = 640, labelW = 160, bx = labelW + 12, bwAll = W - bx - 8, rh = 36, H = rows.length * rh + 6;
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
    });
    return `<div class="chart-scroll"><svg viewBox="0 0 ${W} ${H}" style="min-width:520px" role="img" aria-label="Bilangan sekolah yang meningkat, kekal atau menurun">${g}</svg></div>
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
      ${down.length ? `<div class="mv-h">Sekolah yang tarafnya turun (perlu perhatian)</div>${chips(down)}` : ''}`;
  }
  const shortName = (n) => String(n).replace(/^SEKOLAH MENENGAH KEBANGSAAN /, 'SMK ').replace(/^SEKOLAH KEBANGSAAN /, 'SK ').replace(/^SEKOLAH JENIS KEBANGSAAN \(CINA\) /, 'SJK(C) ').replace(/^SEKOLAH JENIS KEBANGSAAN \(TAMIL\) /, 'SJK(T) ');

  /* carta: semua sekolah mengikut satu komponen */
  function allChart(list, y, py, mk) {
    const rows = list.map((s) => ({ s, v: numv(s, y, mk) })).filter((r) => r.v !== null).sort((a, b) => b.v - a.v);
    if (!rows.length) return '<div class="empty">Tiada data bagi komponen ini pada tahun yang dipilih.</div>';
    const avg = mean(rows.map((r) => r.v));
    const W = 960, H = 320, L = 40, R = 14, T = 22, B = 26, pw = W - L - R, ph = H - T - B, n = rows.length, cw = pw / n;
    const yy = (v) => T + ph - (v / 100) * ph;
    let g = '';
    for (let t = 0; t <= 100; t += 20) g += `<line class="g-line" x1="${L}" x2="${W - R}" y1="${yy(t)}" y2="${yy(t)}"/><text class="g-ax" x="${L - 8}" y="${yy(t)}" text-anchor="end" dominant-baseline="central" font-size="10.5" font-weight="600">${t}</text>`;
    rows.forEach((r, i) => {
      const x = L + i * cw, h = Math.max(ph * r.v / 100, 1.5), t = tarafOf(r.s, y);
      const pv = py ? numv(r.s, py, mk) : null;
      const tip = [shortName(r.s.nama), `${r.s.kod} • ${r.s.jenis || ''}`, `Skor ${y}: ${r.v.toFixed(2)}`, isNum(pv) ? `Perubahan vs ${py}: ${sgn(r.v - pv)}` : '', t ? `Taraf: ${nice(t)}` : '', `Nombor ${i + 1} daripada ${n}`, 'Klik untuk buka dashboard'].filter(Boolean).join('|');
      g += `<rect x="${x + 0.6}" y="${T + ph - h}" width="${Math.max(cw - 1.2, 1)}" height="${h}" rx="1.5" fill="${TARAF_COLOR[t] || '#64748b'}"/>`;
      g += `<rect class="hit" x="${x}" y="${T - 6}" width="${cw}" height="${ph + 6}" data-open="${esc(r.s.kod)}" data-tip="${esc(tip)}"/>`;
    });
    g += `<line x1="${L}" x2="${W - R}" y1="${yy(avg)}" y2="${yy(avg)}" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="5 4" pointer-events="none"/><text class="g-val" x="${W - R}" y="${yy(avg) - 6}" text-anchor="end" font-size="11" font-weight="800" pointer-events="none">Purata ${avg.toFixed(1)}</text>`;
    g += `<text class="g-ax" x="${L}" y="${H - 6}" font-size="10.5" font-weight="700">Skor tertinggi</text><text class="g-ax" x="${W - R}" y="${H - 6}" text-anchor="end" font-size="10.5" font-weight="700">Skor terendah</text>`;
    const used = [...new Set(rows.map((r) => tarafOf(r.s, y)).filter(Boolean))].sort((a, b) => (TARAF_RANK[b] ?? -1) - (TARAF_RANK[a] ?? -1));
    return `<div class="chart-scroll"><svg viewBox="0 0 ${W} ${H}" style="min-width:680px;max-width:100%" role="img" aria-label="Skor semua sekolah disusun dari tertinggi ke terendah">${g}</svg></div>
      <div class="legend-inline">${used.map((t) => `<span><i style="background:${TARAF_COLOR[t] || '#64748b'}"></i>${esc(nice(t))}</span>`).join('')}</div>`;
  }

  /* jadual semua sekolah */
  const TCOLS = [
    { k: 'nama', label: 'Sekolah', get: (s) => s.nama, txt: true },
    { k: 'jenis', label: 'Jenis', get: (s) => s.jenis || '', txt: true },
    { k: 'std5', label: 'Standard 5', get: (s, y) => numv(s, y, 'std5') },
    { k: 'dstd5', label: 'Perubahan', get: (s, y, py) => { const a = numv(s, y, 'std5'), b = py ? numv(s, py, 'std5') : null; return a !== null && b !== null ? a - b : null; } },
    { k: 'km', label: 'Kemenjadian Murid', get: (s, y) => numv(s, y, 'km') },
    { k: 'pengurusan', label: 'Pengurusan', get: (s, y) => numv(s, y, 'pengurusan') },
    { k: 'kekuatan', label: 'Kekuatan Kami', get: (s, y) => numv(s, y, 'kekuatan') },
    { k: 'taraf', label: 'Taraf', get: (s, y) => (tarafOf(s, y) in TARAF_RANK ? TARAF_RANK[tarafOf(s, y)] : null) },
  ];
  function tableHTML(list, y, py) {
    const col = TCOLS.find((c) => c.k === S.sort.k) || TCOLS[2], dir = S.sort.dir;
    const rows = list.filter((s) => s.years[y]).map((s) => ({ s, key: col.get(s, y, py) }));
    rows.sort((a, b) => {
      if (a.key === null && b.key === null) return 0; if (a.key === null) return 1; if (b.key === null) return -1;
      return (col.txt ? String(a.key).localeCompare(String(b.key)) : a.key - b.key) * dir || a.s.nama.localeCompare(b.s.nama);
    });
    const th = TCOLS.map((c) => `<th scope="col" aria-sort="${c.k === S.sort.k ? (dir === 1 ? 'ascending' : 'descending') : 'none'}"><button type="button" data-sort="${c.k}">${c.label}${c.k === S.sort.k ? (dir === 1 ? ' ▲' : ' ▼') : ''}</button></th>`).join('');
    const body = rows.map(({ s }) => {
      const t = tarafOf(s, y), d = TCOLS[3].get(s, y, py);
      return `<tr class="clickable" data-open="${esc(s.kod)}"><td class="l">${esc(s.nama)}<small>${esc(s.kod)}</small></td><td>${esc(s.jenis || '–')}</td><td>${fx(numv(s, y, 'std5'))}</td>
        <td class="${isNum(d) ? (d >= 0 ? 'up' : 'down') : 'dash'}">${isNum(d) ? `${d >= 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(2)}` : '–'}</td>
        <td>${fx(numv(s, y, 'km'))}</td><td>${fx(numv(s, y, 'pengurusan'))}</td><td>${fx(numv(s, y, 'kekuatan'))}</td>
        <td>${t ? `<span class="tpill" style="background:${TARAF_COLOR[t] || '#64748b'}">${esc(nice(t))}</span>` : '<span class="dash">–</span>'}</td></tr>`;
    }).join('');
    return `<div class="tbl-scroll"><table class="adm st"><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  function statsKpis(list, y, py) {
    const withY = list.filter((s) => s.years[y]);
    const a5 = avgOf(list, y, 'std5'), akm = avgOf(list, y, 'km');
    const d5 = py ? (isNum(a5) && isNum(avgOf(list, py, 'std5')) ? a5 - avgOf(list, py, 'std5') : null) : null;
    const dkm = py ? (isNum(akm) && isNum(avgOf(list, py, 'km')) ? akm - avgOf(list, py, 'km') : null) : null;
    const cem = withY.filter((s) => String(tarafOf(s, y) || '').startsWith('CEMERLANG')).length;
    let both = 0, up = 0;
    if (py) list.forEach((s) => { const a = numv(s, y, 'std5'), b = numv(s, py, 'std5'); if (a !== null && b !== null) { both++; if (a > b) up++; } });
    const jc = {}; withY.forEach((s) => { const j = s.jenis || 'Lain-lain'; jc[j] = (jc[j] || 0) + 1; });
    const jtxt = Object.keys(jc).sort((a, b) => jc[b] - jc[a]).slice(0, 3).map((j) => `${j} ${jc[j]}`).join(' • ');
    const dtxt = (d) => (isNum(d) ? `${d >= 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(2)} vs ${py}` : (py ? 'Tiada data tahun lepas' : 'Tahun pertama dalam data'));
    const card = (cls, ic, col, lbl, val, sub, tip) => `<div class="kpi ${cls}" data-tip="${esc(tip)}"><div class="badge">${kicon(ic, col)}</div><div class="txt"><div class="lbl">${lbl}</div><div class="val">${val}</div><div class="sub">${sub}</div></div></div>`;
    return `<section class="kpis" aria-label="Petunjuk utama PPD">
      ${card('k-blue', 'school', '#2b4eea', 'Jumlah Sekolah', withY.length, esc(jtxt) || '&nbsp;', `Sekolah dengan data ${y}|${jtxt}`)}
      ${card('k-green', 'target', '#0f9d58', 'Purata Standard 5', fx(a5), dtxt(d5), `Purata skor Standard 5 ${y}|${withY.length} sekolah`)}
      ${card('k-purple', 'trend', '#6d28d9', 'Purata Kemenjadian Murid', fx(akm), dtxt(dkm), `Purata Kemenjadian Murid ${y}`)}
      ${card('k-orange', 'trophy', '#d97706', 'Sekolah Cemerlang', cem, withY.length ? `${(cem / withY.length * 100).toFixed(0)}% daripada ${withY.length} sekolah` : '&nbsp;', `Taraf Cemerlang K1 dan K2 pada ${y}`)}
      ${card('k-teal', 'up', '#0e7fa8', 'Sekolah Meningkat', py && both ? `${up} / ${both}` : '–', py ? `Standard 5 berbanding ${py}` : 'Tahun pertama dalam data', `Sekolah yang skor Standard 5 naik berbanding ${py || 'tahun lepas'}`)}
    </section>`;
  }

  function renderStatsBody() {
    const y = S.sy, py = prevYear(y), list = pool();
    const mOpts = SMET.map((m) => `<option value="${m.k}" ${m.k === S.metric ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
    const prog = py
      ? `<div class="grid g-ov">
          <section class="card"><div class="card-h"><div><h2>Perkembangan Berbanding ${py}</h2><p class="note">Bilangan sekolah yang skornya meningkat, kekal atau menurun bagi setiap komponen.</p></div><span class="hint-chip">Arahkan kursor</span></div>${progressChart(list, y, py)}</section>
          <section class="card"><div class="card-h"><div><h2>Pergerakan Taraf</h2><p class="note">Taraf ${y} berbanding taraf ${py}.</p></div></div>${movement(list, y, py)}</section>
        </div>`
      : `<div class="notice" style="margin-top:14px">${y} ialah tahun pertama dalam data, jadi belum ada perbandingan dengan tahun lepas.</div>`;
    $('#statsBody').innerHTML = `
      ${statsKpis(list, y, py)}
      <div class="grid g-half">
        <section class="card"><div class="card-h"><div><h2>Taburan Taraf</h2><p class="note">Bilangan sekolah bagi setiap taraf, mengikut tahun.</p></div><span class="hint-chip">Arahkan kursor</span></div>${tarafChart(list)}</section>
        <section class="card"><div class="card-h"><div><h2>Purata Skor Mengikut Komponen</h2><p class="note">Purata ${list.length} sekolah bagi setiap tahun.</p></div><span class="hint-chip">Arahkan kursor</span></div>${avgChart(list)}</section>
      </div>
      ${prog}
      <section class="card" style="margin-top:14px">
        <div class="card-h"><div><h2>Semua Sekolah ${y}</h2><p class="note">Satu bar mewakili satu sekolah, warna mengikut taraf. Klik bar untuk membuka dashboard sekolah itu.</p></div>
          <label class="sel-inline">Komponen <select id="sMetric" aria-label="Pilih komponen">${mOpts}</select></label></div>
        <div id="allChart">${allChart(list, y, py, S.metric)}</div>
      </section>
      <section class="card" style="margin-top:14px">
        <div class="card-h"><div><h2>Jadual Semua Sekolah ${y}</h2><p class="note">Klik tajuk lajur untuk menyusun. Klik baris untuk membuka dashboard sekolah.</p></div></div>
        <div id="allTable">${tableHTML(list, y, py)}</div>
      </section>`;
  }

  function renderStats() {
    const yrs = S.meta.years.slice().reverse();
    const jenisList = [...new Set(S.all.map((s) => s.jenis).filter(Boolean))].sort();
    $('#adminStats').innerHTML = topbar('Statistik Keseluruhan', 'Prestasi semua sekolah PPD Tuaran', `
        <label class="pill"><span>Tahun</span><select id="sYear" aria-label="Pilih tahun">${yrs.map((y) => `<option value="${y}" ${y === S.sy ? 'selected' : ''}>${y}</option>`).join('')}</select></label>
        <label class="pill"><span>Jenis sekolah</span><select id="sJenis" aria-label="Tapis mengikut jenis"><option value="">Semua</option>${jenisList.map((j) => `<option value="${esc(j)}" ${j === S.sj ? 'selected' : ''}>${esc(j)}</option>`).join('')}</select></label>`) +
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
      else if (e.target.id === 'sMetric') { S.metric = e.target.value; $('#allChart').innerHTML = allChart(pool(), S.sy, prevYear(S.sy), S.metric); }
    });
    box.addEventListener('click', async (e) => {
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
  A.reset = function () { S.schools = []; S.meta = null; S.all = null; S.sy = ''; S.sj = ''; S.files = []; S.q = S.jenis = S.per = S.taraf = ''; };
  P.admin = A;
})();
