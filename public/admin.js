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
  const TARAF_COLOR = { 'CEMERLANG K1': '#7c3aed', 'CEMERLANG K2': '#16a34a', 'CEMERLANG': '#16a34a', 'BAIK K1': '#2563eb', 'BAIK K2': '#0d9488', 'BAIK K3': '#ca8a04', 'BAIK': '#2563eb', 'SEDERHANA': '#ea580c', 'PERLU TINDAKAN SEGERA': '#dc2626' };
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
      S.files = [];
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
    try { await call('restore'); await refresh(); renderUpload(); upMsg('Data dipulihkan kepada versi sebelumnya.', true); }
    catch (e) { upMsg(e.message, false); }
  }

  /* ---------- antara muka awam ---------- */
  A.enter = async function () { S.q = S.jenis = S.per = S.taraf = ''; S.files = []; await refresh(); A.show('list'); };
  A.show = function (which) {
    if (which === 'upload') { renderUpload(); P.setMode('upload'); }
    else { renderList(); P.setMode('list'); }
  };
  A.reset = function () { S.schools = []; S.meta = null; S.files = []; S.q = S.jenis = S.per = S.taraf = ''; };
  P.admin = A;
})();
