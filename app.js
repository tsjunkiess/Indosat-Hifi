/* HiFi Dispatch Blast - App */
(() => {
  'use strict';

  // ---------- Theme ----------
  const THEME_KEY = 'hifi-theme';
  function applyTheme(theme) {
    const t = theme === 'retro' ? 'retro' : 'classic';
    document.documentElement.setAttribute('data-theme', t);
    const classic = document.getElementById('themeClassic');
    const retro = document.getElementById('themeRetro');
    if (classic) classic.setAttribute('aria-pressed', String(t === 'classic'));
    if (retro) retro.setAttribute('aria-pressed', String(t === 'retro'));
    try { localStorage.setItem(THEME_KEY, t); } catch (e) {}
  }
  function initTheme() {
    let saved = 'classic';
    try { saved = localStorage.getItem(THEME_KEY) || 'classic'; } catch (e) {}
    applyTheme(saved);
    document.getElementById('themeClassic').addEventListener('click', () => applyTheme('classic'));
    document.getElementById('themeRetro').addEventListener('click', () => applyTheme('retro'));
  }

  // ---------- Helpers ----------
  const $ = (id) => document.getElementById(id);
  const str = (v) => String(v ?? '').trim();
  const pad2 = (n) => String(n).padStart(2, '0');
  function iso(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }
  function tomorrow() { const d = new Date(); d.setDate(d.getDate() + 1); return iso(d); }
  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // ---------- Date / Time ----------
  function dateLabel(v) {
    let s = str(v);
    let m = s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
    if (m) s = `${m[3]}-${pad2(m[2])}-${pad2(m[1])}`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '[Pilih tanggal]';
    const d = new Date(s + 'T00:00:00');
    if (isNaN(d.getTime())) return '[Pilih tanggal]';
    try {
      return new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).format(d);
    } catch (e) { return s; }
  }

  const slots = { 1: '08.00-12.00 WIB', 2: '12.00-16.00 WIB', 3: '16.00-20.00 WIB' };
  const legacyTimes = { 1: ['08:00', '12:00'], 2: ['12:00', '16:00'], 3: ['16:00', '20:00'] };
  function slotKey(v) {
    const k = str(v);
    if (slots[k]) return k;
    const sm = k.match(/slot\s*([123])/i);
    if (sm) return sm[1];
    const m = k.match(/^([123])/);
    if (m) return m[1];
    const c = k.replace(/[\s\u2013\u2014-]+/g, '').replace(/wib$/i, '');
    for (const [id, label] of Object.entries(slots)) {
      if (label.replace(/[\s\u2013\u2014-]+/g, '').replace(/wib$/i, '') === c) return id;
    }
    return '1';
  }
  function timeValue(v) {
    if (typeof v === 'number' && v >= 0 && v < 1) {
      const m = Math.round(v * 1440) % 1440;
      return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
    }
    const m = str(v).match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?$/);
    return m && +m[1] < 24 && +m[2] < 60 ? pad2(m[1]) + ':' + m[2] : '';
  }
  function timeLabel(v) { return timeValue(v).replace(':', '.') || '[Pilih jam]'; }
  function timeRangeLabel(r) {
    const a = timeLabel(r.start);
    const b = timeLabel(r.end);
    if (a === '[Pilih jam]' || b === '[Pilih jam]') return '[Pilih jam]';
    return a + ' - ' + b + ' WIB';
  }

  // ---------- State ----------
  let data = [];
  let current = 0;
  let processed = new Set();
  const STORAGE_KEY = 'hifi-dispatch-v2';
  const TEMPLATE_KEY = 'hifi-message-templates';

  function defaultRow(item) {
    const o = item || {};
    return {
      ticket: str(o.ticket),
      name: str(o.name),
      customer: str(o.customer),
      wa1: str(o.wa1),
      wa2: str(o.wa2),
      date: str(o.date) || $('globalDate').value || tomorrow(),
      start: timeValue(o.start) || (o.slot ? legacyTimes[slotKey(o.slot)][0] : $('globalStart').value),
      end: timeValue(o.end) || (o.slot ? legacyTimes[slotKey(o.slot)][1] : $('globalEnd').value)
    };
  }

  function add(item) { data.push(defaultRow(item)); render(); }

  // ---------- Templates ----------
  let templates = [
    {
      id: 'visit',
      name: 'Notifikasi kunjungan teknisi',
      body: `Pelanggan HiFi Yth. {nama} {fh}\n\nKami dari tim Technical Support HiFi ingin menginformasikan bahwa teknisi kami berencana melakukan kunjungan ke lokasi Bapak/Ibu untuk pengecekan dan penanganan kendala layanan internet.\n\nAdapun rencana kunjungan sebagai berikut:\n\nHari/Tanggal: {tanggal}\n\nEstimasi Waktu: {jam}`
    },
    {
      id: 'normal',
      name: 'Hasil pengecekan normal',
      body: `Yth. Pelanggan,\n{tiket}\t{nama}\t{customer}\n\nDengan ini kami sampaikan bahwa berdasarkan hasil pengecekan, layanan internet Bapak/Ibu dalam kondisi NORMAL.\n\nApabila masih mengalami kendala, mohon informasikan detail kendala dan bantuannya untuk mengirimkan sharelock serta foto rumah Bapak/Ibu. Terima kasih.`
    }
  ];

  function loadTemplates() {
    try {
      const t = JSON.parse(localStorage.getItem(TEMPLATE_KEY) || 'null');
      if (Array.isArray(t) && t.length) templates = t;
    } catch (e) {}
  }

  function refreshTemplates(id) {
    const sel = $('messageSelect');
    sel.innerHTML = templates.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
    if (templates.some((t) => t.id === id)) sel.value = id;
  }

  function storeTemplates(id) {
    try { localStorage.setItem(TEMPLATE_KEY, JSON.stringify(templates)); }
    catch (e) { alert('Template tidak dapat disimpan permanen di browser ini.'); }
    refreshTemplates(id);
    preview();
    save();
  }

  // ---------- Message ----------
  function message(r, key) {
    const x = r || {};
    const t = templates.find((it) => it.id === (key || $('messageSelect').value)) || templates[0];
    const vals = {
      nama: str(x.name) || '[NAMA CUSTOMER]',
      tiket: str(x.ticket) || '[TIKET ID]',
      customer: str(x.customer) || str(x.ticket) || '[ID CUSTOMER]',
      fh: str(x.customer) || str(x.ticket) || '[FH ID]',
      tanggal: dateLabel(x.date),
      mulai: timeLabel(x.start),
      selesai: timeLabel(x.end),
      jam: timeRangeLabel(x)
    };
    return t.body.replace(/\{(nama|tiket|customer|fh|tanggal|mulai|selesai|jam)\}/g, (_, k) => vals[k]);
  }

  function digits(v) { return String(v || '').replace(/\D/g, ''); }
  function normalizePhone(v) { const d = digits(v); return d.startsWith('0') ? '62' + d.slice(1) : d; }
  function phoneOf(r) {
    if (!r) return '';
    for (const v of [r.wa1, r.wa2]) {
      const d = normalizePhone(v);
      if (d.length >= 9 && d.length <= 15) return d;
    }
    return '';
  }
  function valid(r) {
    return !!(r && str(r.ticket) && str(r.name) && phoneOf(r) && dateLabel(r.date) !== '[Pilih tanggal]' && timeValue(r.start) && timeValue(r.end) && r.start < r.end);
  }
  function waUrl(r) { return `https://wa.me/${phoneOf(r)}?text=${encodeURIComponent(message(r))}`; }

  function hint(t) { $('actionHint').textContent = t || ''; }
  // ---------- Rendering ----------
  function highlight() {
    document.querySelectorAll('#rows tr').forEach((tr, i) => tr.classList.toggle('selected', i === current));
  }
  function render() {
    const body = $('rows');
    body.innerHTML = '';
    data.forEach((r, i) => {
      const tr = document.createElement('tr');
      tr.innerHTML =
        '<td><input class="ticket" data-i="' + i + '" data-k="ticket" value="' + esc(r.ticket) + '" placeholder="DIG0012345"></td>' +
        '<td><input class="name" data-i="' + i + '" data-k="name" value="' + esc(r.name) + '" placeholder="Nama customer"></td>' +
        '<td><input data-i="' + i + '" data-k="customer" value="' + esc(r.customer) + '" placeholder="FH_1000..."></td>' +
        '<td><input class="phone" data-i="' + i + '" data-k="wa1" value="' + esc(r.wa1) + '" placeholder="628..."></td>' +
        '<td><input class="phone" data-i="' + i + '" data-k="wa2" value="' + esc(r.wa2) + '" placeholder="628... (opsional)"></td>' +
        '<td><input class="date-cell" type="date" data-i="' + i + '" data-k="date" value="' + esc(r.date) + '"></td>' +
        '<td><button type="button" class="btn btn-small time-chip" data-time="' + i + '" title="Edit jam kunjungan">' + esc(r.start) + ' - ' + esc(r.end) + ' <span aria-hidden="true">&#9998;</span></button></td>' +
        '<td class="td-del"><button type="button" class="delete" data-del="' + i + '" title="Hapus baris" aria-label="Hapus baris">&times;</button></td>';
      tr.addEventListener('click', (e) => { if (e.target.closest('button') || e.target.closest('input')) return; current = i; $('previewSelect').value = String(i); preview(); save(); });
      tr.addEventListener('focusin', () => { current = i; const sel = $('previewSelect'); if (sel) sel.value = String(i); preview(); });
      body.appendChild(tr);
    });
    $('empty').style.display = data.length ? 'none' : 'block';
    body.querySelectorAll('[data-i]').forEach((el) => {
      const onEdit = (e) => { const idx = +e.target.dataset.i; const k = e.target.dataset.k; if (!data[idx]) return; data[idx][k] = e.target.value; if (idx === current) preview(); stats(); save(); };
      el.addEventListener('input', onEdit); el.addEventListener('change', onEdit);
    });
    body.querySelectorAll('[data-time]').forEach((el) => { el.addEventListener('click', () => editTime(+el.dataset.time)); });
    body.querySelectorAll('[data-del]').forEach((el) => { el.addEventListener('click', () => { const idx = +el.dataset.del; data.splice(idx, 1); processed = new Set([...processed].filter((n) => n !== idx).map((n) => (n > idx ? n - 1 : n))); current = Math.min(current, Math.max(0, data.length - 1)); render(); }); });
    const sel = $('previewSelect');
    sel.innerHTML = data.map((r, i) => { const mark = processed.has(i) ? '&#10003; ' : ''; const label = (i + 1) + '. ' + (r.ticket || 'Tanpa tiket') + ' - ' + (r.name || 'Tanpa nama'); return '<option value="' + i + '">' + mark + esc(label) + '</option>'; }).join('');
    if (data.length) { current = Math.max(0, Math.min(current, data.length - 1)); sel.value = String(current); } else { current = 0; }
    preview(); stats(); save();
  }
  function preview() {
    highlight();
    const r = data[current];
    hint(data.length ? '' : 'Belum ada data. Tambah atau import pelanggan dulu.');
    $('preview').textContent = r ? message(r) : 'Tambahkan atau import data pelanggan untuk melihat preview pesan.';
    $('copyBtn').disabled = !r; $('copyDataBtn').disabled = !r;
    const canWa = !!phoneOf(r);
    $('waBtn').disabled = !r;
    $('waBtn').title = canWa ? waUrl(r) : 'Nomor WA belum valid. Isi WA 1/WA 2 dengan format 628... atau 08...';
    $('statusBtn').disabled = !r;
    const isSent = processed.has(current);
    $('statusBtn').textContent = isSent ? 'Sudah dikirim \u2713' : 'Belum dikirim';
    $('statusBtn').classList.toggle('sent', isSent);
    $('prevBtn').disabled = !data.length || current <= 0;
    $('nextBtn').disabled = !data.length || current >= data.length - 1;
    $('counter').textContent = data.length ? (current + 1) + ' / ' + data.length : '0 / 0';
  }
  function stats() {
    const ready = data.filter(valid).length;
    $('total').textContent = String(data.length);
    $('ready').textContent = String(ready);
    $('sent').textContent = String(processed.size);
    const pct = data.length ? Math.round((processed.size / data.length) * 100) : 0;
    $('progressBar').style.width = pct + '%';
    $('progressPct').textContent = pct + '%';
    $('progressText').textContent = processed.size ? (processed.size + ' dari ' + data.length + ' pelanggan ditandai sudah dikirim.') : 'Belum ada proses pengiriman.';
  }
  function save() { try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ data, current, processed: [...processed], msg: $('messageSelect').value })); } catch (e) {} }
  function load() {
    try {
      const s = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
      if (s && s.msg) refreshTemplates(s.msg);
      if (s && Array.isArray(s.data)) {
        data = s.data.map(defaultRow);
        current = Math.min(Math.max(0, +s.current || 0), Math.max(0, data.length - 1));
        processed = new Set((s.processed || []).map(Number).filter((n) => n >= 0 && n < data.length));
      }
    } catch (e) {}
  }
  // ---------- Copy / WA ----------
  function copyText(text, btn) {
    let ok = false;
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.readOnly = true;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta); ta.focus(); ta.select(); ta.setSelectionRange(0, ta.value.length);
      ok = document.execCommand('copy'); ta.remove();
    } catch (e) {}
    if (ok) { copied(btn); hint('Teks berhasil disalin ke clipboard.'); return; }
    if (navigator.clipboard && window.isSecureContext) {
      let done = false; hint('Menyalin...');
      navigator.clipboard.writeText(text).then(() => { done = true; copied(btn); hint('Teks berhasil disalin ke clipboard.'); }).catch(() => { done = true; manualCopy(text, btn); });
      setTimeout(() => { if (!done) { done = true; manualCopy(text, btn); } }, 700);
    } else { manualCopy(text, btn); }
  }
  function manualCopy(text, btn) {
    $('copyTextArea').value = text; $('copyModal').hidden = false; $('copyTextArea').focus(); $('copyTextArea').select();
    hint('Clipboard diblokir browser. Teks sudah dipilih, tekan Ctrl+C.');
    if (btn) { btn.textContent = 'Pilih teks manual'; setTimeout(() => { btn.textContent = btn.id === 'copyDataBtn' ? 'Salin data' : 'Salin pesan'; }, 1400); }
  }
  function copied(btn) { if (!btn) return; const old = btn.dataset.label || btn.textContent; btn.dataset.label = old; btn.textContent = 'Tersalin \u2713'; setTimeout(() => { btn.textContent = old; delete btn.dataset.label; }, 1300); }

  function openWa() {
    const r = data[current]; if (!r) return;
    if (!phoneOf(r)) { hint('Nomor WA tidak valid. Isi WA 1/WA 2 dengan format 628... atau 08...'); return; }
    const url = waUrl(r); let w = null;
    try { w = window.open(url, '_blank'); if (w) { try { w.opener = null; } catch (e) {} } } catch (e) {}
    save(); stats(); preview();
    if (w) { hint('Tab WhatsApp dibuka. Klik tombol status setelah pesan terkirim.'); return; }
    if (confirm('Popup diblokir browser. Buka WhatsApp di tab ini?')) location.href = url;
    else hint('Popup diblokir. Izinkan popup untuk halaman ini, lalu coba lagi.');
  }

  // ---------- Excel ----------
  function excelDate(v) {
    if (!v) return '';
    if (typeof v === 'number' && window.XLSX && XLSX.SSF) {
      const d = XLSX.SSF.parse_date_code(v);
      return d ? `${d.y}-${pad2(d.m)}-${pad2(d.d)}` : '';
    }
    const s = String(v).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const m = s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
    return m ? `${m[3]}-${pad2(m[2])}-${pad2(m[1])}` : '';
  }

  function downloadTemplate() {
    if (!window.XLSX) { alert('Library Excel belum termuat. Periksa koneksi internet, lalu coba lagi.'); return; }
    const ws = XLSX.utils.aoa_to_sheet([
      ['TIKET ID', 'NAMA CUSTOMER', 'ID CUSTOMER', 'NO WA 1', 'NO WA 2', 'JAM MULAI', 'JAM SELESAI', 'TANGGAL'],
      ['DIG0035174689', 'Tan Khang Seng', 'FH_1000232493', '6285850587790', '6285850587790', '08:00', '12:00', tomorrow()]
    ]);
    ws['!cols'] = [{ wch: 20 }, { wch: 24 }, { wch: 20 }, { wch: 18 }, { wch: 18 }, { wch: 12 }, { wch: 12 }, { wch: 16 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Dispatch');
    XLSX.writeFile(wb, 'Template_Dispatch_Blast_HiFi.xlsx');
  }

  async function importExcel(e) {
    const f = e.target.files[0];
    if (!f) return;
    if (!window.XLSX) { alert('Library Excel belum termuat. Periksa koneksi internet.'); e.target.value = ''; return; }
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: false });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
      if (!rows.length) { alert('File tidak memiliki baris data.'); e.target.value = ''; return; }
      const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
      const pick = (o, keys) => { const k = Object.keys(o).find((x) => keys.includes(norm(x))); return k ? o[k] : ''; };
      const imported = rows.map((o) => defaultRow({
        ticket: pick(o, ['tiketid', 'ticketid', 'fhid', 'tiketfh']),
        name: pick(o, ['namacustomer', 'customername', 'nama']),
        customer: pick(o, ['idcustomer', 'customerid', 'fhcustomerid']),
        wa1: pick(o, ['nowa1', 'nohp1', 'whatsapp1', 'wa1']),
        wa2: pick(o, ['nowa2', 'nohp2', 'whatsapp2', 'wa2']),
        start: pick(o, ['jammulai', 'start', 'starttime', 'jamdari']),
        end: pick(o, ['jamselesai', 'end', 'endtime', 'jamsampai']),
        slot: pick(o, ['slot', 'waktuslot']),
        date: excelDate(pick(o, ['tanggal', 'date', 'tanggalkunjungan'])) || $('globalDate').value
      }));
      data = data.concat(imported);
      current = Math.max(0, data.length - imported.length);
      render();
      alert(imported.length + ' baris berhasil diimport.');
    } catch (err) {
      alert('Gagal membaca file. Pastikan format kolom mengikuti template.');
    }
    e.target.value = '';
  }
  // ---------- Paste / Add ----------
  function pastedPhone(v) {
    const t = str(v);
    if (/^\d+(?:[.,]\d+)?e[+-]?\d+$/i.test(t)) {
      const n = Number(t.replace(',', '.'));
      if (Number.isSafeInteger(n) && n > 0) return String(n);
    }
    return t;
  }

  function openPasteDialog() {
    $('pasteCustomers').value = '';
    $('pasteError').textContent = '';
    $('pasteDialog').showModal();
    $('pasteCustomers').focus();
  }

  function submitPaste() {
    const lines = $('pasteCustomers').value.split(/\r?\n/).filter((l) => l.trim());
    const items = [];
    for (const line of lines) {
      let cells = line.includes('\t') ? line.split('\t') : line.includes('|') ? line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|') : [];
      cells = cells.map(str);
      if (cells.length && cells.every((c) => /^:?-+:?$/.test(c))) continue;
      if (cells.length && /^(tiket\s*id|ticket\s*id)$/i.test(cells[0])) continue;
      if (cells.length !== 5 || !cells[0] || !cells[1]) {
        $('pasteError').textContent = 'Setiap baris harus berisi 5 kolom (Tiket, Nama, ID Customer, WA 1, WA 2).';
        return;
      }
      items.push(defaultRow({ ticket: cells[0], name: cells[1], customer: cells[2], wa1: pastedPhone(cells[3]), wa2: pastedPhone(cells[4]) }));
    }
    if (!items.length) { $('pasteError').textContent = 'Tempel data pelanggan terlebih dahulu.'; return; }
    current = data.length;
    data.push(...items);
    $('pasteDialog').close();
    render();
  }

  // ---------- Time Dialog & Clock Picker ----------
  let editingTime = -1;
  function editTime(i) {
    if (!data[i]) return;
    editingTime = i; current = i; $('previewSelect').value = String(i); preview();
    $('timeCustomer').textContent = data[i].name || data[i].ticket || 'Customer';
    $('editStart').value = data[i].start; $('editEnd').value = data[i].end;
    $('timeError').textContent = '';
    $('timeDialog').showModal();
  }

  let clockTarget = null, clockH = 0, clockM = 0, clockMode = 'hour';
  function drawClock() {
    $('clockHour').textContent = pad2(clockH);
    $('clockMinute').textContent = pad2(clockM);
    $('clockHour').classList.toggle('active', clockMode === 'hour');
    $('clockMinute').classList.toggle('active', clockMode === 'minute');
    $('clockExact').value = clockM;
    $('clockHint').textContent = clockMode === 'hour' ? 'Klik angka jam (00-23)' : 'Klik menit atau isi menit tepat di bawah';
    const face = $('clockFace');
    face.replaceChildren();
    const hour = clockMode === 'hour';
    const selected = hour ? clockH : clockM;
    const radius = (n) => (hour && (n === 0 || n > 12) ? 74 : 112);
    const angle = (n) => (hour ? (n % 12) * 30 : n * 6);
    const hand = document.createElement('div'); hand.className = 'clock-hand';
    hand.style.height = radius(selected) + 'px'; hand.style.transform = `rotate(${angle(selected) + 180}deg)`; face.append(hand);
    const center = document.createElement('div'); center.className = 'clock-center'; face.append(center);
    for (let i = 0; i < (hour ? 24 : 12); i++) {
      const n = hour ? i : i * 5;
      const a = (angle(n) * Math.PI) / 180;
      const r = radius(n);
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'clock-number' + (n === selected ? ' active' : '');
      b.textContent = pad2(n);
      b.style.left = (50 + (Math.sin(a) * r) / 2.8) + '%';
      b.style.top = (50 - (Math.cos(a) * r) / 2.8) + '%';
      b.addEventListener('click', () => { if (hour) { clockH = n; clockMode = 'minute'; } else { clockM = n; } drawClock(); });
      face.append(b);
    }
  }
  function openClock(targetEl, title) {
    clockTarget = targetEl;
    const parts = (timeValue(targetEl.value) || '08:00').split(':').map(Number);
    clockH = parts[0]; clockM = parts[1]; clockMode = 'hour';
    $('clockTitle').textContent = title || 'Pilih jam';
    drawClock();
    $('clockDialog').showModal();
  }
  function bindClockTriggers() {
    const map = { globalStart: 'Pilih jam mulai', globalEnd: 'Pilih jam selesai', editStart: 'Pilih jam mulai', editEnd: 'Pilih jam selesai' };
    for (const [id, title] of Object.entries(map)) {
      const el = $(id);
      el.setAttribute('aria-haspopup', 'dialog');
      el.addEventListener('click', () => openClock(el, title));
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); } });
    }
  }

  // ---------- Template Dialog ----------
  let editingTemplateId = null;
  function openTemplateDialog(t) {
    editingTemplateId = t ? t.id : null;
    $('msgName').value = t ? t.name : '';
    $('msgBody').value = t ? t.body : '';
    $('msgDialog').showModal();
  }
  function closeTemplateDialog() { $('msgDialog').close(); }
  function saveTemplate() {
    const name = str($('msgName').value);
    const body = $('msgBody').value;
    if (!name || !body.trim()) { alert('Isi nama dan isi pesan.'); return; }
    const id = editingTemplateId || ('msg-' + Date.now());
    const t = { id, name, body };
    if (editingTemplateId) templates = templates.map((x) => (x.id === id ? t : x));
    else templates.push(t);
    closeTemplateDialog();
    storeTemplates(id);
  }
  function deleteTemplate() {
    if (templates.length === 1) { alert('Sisakan minimal satu template.'); return; }
    if (confirm('Hapus jenis pesan ini?')) {
      templates = templates.filter((t) => t.id !== $('messageSelect').value);
      storeTemplates(templates[0].id);
    }
  }

  // ---------- Bindings ----------
  function bindMain() {
    $('globalDate').value = tomorrow();
    $('globalStart').value = '08:00';
    $('globalEnd').value = '12:00';

    $('templateBtn').addEventListener('click', downloadTemplate);
    $('importBtn').addEventListener('click', () => $('fileInput').click());
    $('fileInput').addEventListener('change', importExcel);

    $('addRow').addEventListener('click', openPasteDialog);
    $('blankCustomer').addEventListener('click', () => { $('pasteDialog').close(); add(); });
    $('submitCustomers').addEventListener('click', submitPaste);
    $('pasteCloseX').addEventListener('click', () => $('pasteDialog').close());

    $('clearRows').addEventListener('click', () => {
      if (!data.length) return;
      if (confirm('Hapus semua data pelanggan?')) { data = []; processed.clear(); current = 0; render(); }
    });

    $('applyAll').addEventListener('click', () => {
      const gs = $('globalStart').value, ge = $('globalEnd').value;
      if (!gs || !ge || gs >= ge) { alert('Jam selesai harus setelah jam mulai.'); return; }
      data.forEach((r) => { r.date = $('globalDate').value; r.start = gs; r.end = ge; });
      render();
    });

    $('previewSelect').addEventListener('change', (e) => { current = +e.target.value; preview(); });
    $('prevBtn').addEventListener('click', () => { current--; preview(); $('previewSelect').value = String(current); });
    $('nextBtn').addEventListener('click', () => { current++; preview(); $('previewSelect').value = String(current); });
    $('messageSelect').addEventListener('change', () => { preview(); save(); });

    $('copyBtn').addEventListener('click', () => { const r = data[current]; if (r) copyText(message(r), $('copyBtn')); });
    $('copyDataBtn').addEventListener('click', () => { const r = data[current]; if (r) copyText([r.name, r.customer, r.ticket].join('\t'), $('copyDataBtn')); });
    $('waBtn').addEventListener('click', openWa);
    $('statusBtn').addEventListener('click', () => {
      if (!data[current]) return;
      if (processed.has(current)) processed.delete(current); else processed.add(current);
      stats(); preview(); save();
    });

    $('copyClose').addEventListener('click', () => { $('copyModal').hidden = true; });
    $('copyModal').addEventListener('click', (e) => { if (e.target === $('copyModal')) $('copyModal').hidden = true; });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('copyModal').hidden = true; });

    // template dialog
    $('newMsg').addEventListener('click', () => openTemplateDialog());
    $('editMsg').addEventListener('click', () => openTemplateDialog(templates.find((t) => t.id === $('messageSelect').value)));
    $('delMsg').addEventListener('click', deleteTemplate);
    $('saveMsg').addEventListener('click', saveTemplate);
    $('cancelMsg').addEventListener('click', closeTemplateDialog);
    $('msgCloseX').addEventListener('click', closeTemplateDialog);

    // time dialog
    $('cancelTime').addEventListener('click', () => $('timeDialog').close());
    $('saveTime').addEventListener('click', () => {
      const a = $('editStart').value, b = $('editEnd').value;
      if (!a || !b || a >= b) { $('timeError').textContent = 'Jam selesai harus setelah jam mulai.'; return; }
      if (data[editingTime]) { data[editingTime].start = a; data[editingTime].end = b; }
      $('timeDialog').close();
      render();
    });

    // clock dialog
    bindClockTriggers();
    $('clockHour').addEventListener('click', () => { clockMode = 'hour'; drawClock(); });
    $('clockMinute').addEventListener('click', () => { clockMode = 'minute'; drawClock(); });
    $('clockExact').addEventListener('change', () => { const n = $('clockExact').valueAsNumber; if (Number.isInteger(n) && n >= 0 && n < 60) { clockM = n; drawClock(); } });
    $('clockCancel').addEventListener('click', () => $('clockDialog').close());
    $('clockSave').addEventListener('click', () => {
      const n = $('clockExact').valueAsNumber;
      const mins = Number.isInteger(n) && n >= 0 && n < 60 ? n : clockM;
      if ($('clockExact').value !== '' && !(Number.isInteger(n) && n >= 0 && n < 60)) { $('clockExact').reportValidity(); return; }
      clockM = mins;
      clockTarget.value = pad2(clockH) + ':' + pad2(clockM);
      clockTarget.dispatchEvent(new Event('change', { bubbles: true }));
      $('clockDialog').close();
    });

    window.addEventListener('error', (e) => { if (e && e.message) hint('Error: ' + e.message); });
  }

  // ---------- Secret Workspace ----------
  function initSecret() {
    const workspace = $('secretWorkspace');
    const fields = ['secretA', 'secretB', 'secretC'].map($);
    let clean = [];
    const storageKey = 'hifi-secret-daily-v1';
    let activeDate = '';

    const parseIds = (s) => s.split(/[\s,;|]+/).map((x) => x.trim()).filter((x) => x && x !== '-' && !/^[-:]+$/.test(x));
    const key = (s) => s.toUpperCase();

    function update() {
      const a = new Set(parseIds(fields[0].value).map(key));
      const b = new Set(parseIds(fields[1].value).map(key));
      const seen = new Set();
      clean = [];
      let dup = 0;
      const out = $('secretResults');
      out.replaceChildren();
      for (const id of parseIds(fields[2].value)) {
        const k = key(id);
        const where = [a.has(k) ? 'Konfirmasi' : '', b.has(k) ? 'Satset' : ''].filter(Boolean);
        if (seen.has(k)) where.push('Cek berulang');
        seen.add(k);
        const row = document.createElement('div');
        row.className = where.length ? 'secret-dup' : 'secret-ok';
        row.textContent = id + (where.length ? ' \u00B7 ' + where.join(', ') : ' \u00B7 Baru');
        out.append(row);
        if (where.length) dup++; else clean.push(id);
      }
      $('secretCount').textContent = clean.length + ' data baru \u00B7 ' + dup + ' duplikat';
      $('secretCopy').disabled = !clean.length;
      $('secretFeedback').textContent = '';
      $('secretFallback').hidden = true;
      const d = $('secretDate').value;
      $('secretDateLabel').textContent = d ? new Date(d + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    }

    function loadDay() {
      activeDate = $('secretDate').value;
      let saved = [];
      try { saved = JSON.parse(localStorage.getItem(storageKey + ':' + activeDate) || '[]'); } catch (e) {}
      fields.forEach((el, i) => { el.value = Array.isArray(saved) ? String(saved[i] ?? '') : ''; });
      update();
    }

    function saveDay() {
      update();
      if (!activeDate) return;
      try {
        localStorage.setItem(storageKey + ':' + activeDate, JSON.stringify(fields.map((el) => el.value)));
        $('secretFeedback').textContent = 'Tersimpan lokal.';
      } catch (e) {
        $('secretFeedback').textContent = 'Gagal menyimpan: penyimpanan browser tidak tersedia.';
      }
    }

    const now = new Date();
    $('secretDate').value = [now.getFullYear(), pad2(now.getMonth() + 1), pad2(now.getDate())].join('-');

    function openSecret() {
      update();
      view('');
      workspace.showModal();
    }
    function view(v) {
      $('secretHome').hidden = !!v;
      $('checkerView').hidden = v !== 'a';
      $('extractorView').hidden = v !== 'b';
      $('secretBack').hidden = !v;
    }

    // logo click opens secret
    const logo = $('brandLogo');
    logo.addEventListener('click', openSecret);
    logo.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openSecret(); } });

    $('secretClose').addEventListener('click', () => workspace.close());
    $('chooseChecker').addEventListener('click', () => view('a'));
    $('chooseExtractor').addEventListener('click', () => view('b'));
    $('secretBack').addEventListener('click', () => view(''));
    $('switchToExtractor').addEventListener('click', () => view('b'));
    $('switchToChecker').addEventListener('click', () => view('a'));

    fields.forEach((el) => el.addEventListener('input', saveDay));
    $('secretDate').addEventListener('change', loadDay);
    $('secretClear').addEventListener('click', () => {
      if (confirm('Kosongkan semua data secret pada tanggal ini?')) { fields.forEach((el) => { el.value = ''; }); saveDay(); }
    });
    $('secretCopy').addEventListener('click', async () => {
      const value = clean.join('\n');
      if (!value) return;
      try { await navigator.clipboard.writeText(value); $('secretFeedback').textContent = 'Data berhasil disalin.'; }
      catch (e) { const f = $('secretFallback'); f.hidden = false; f.value = value; f.focus(); f.select(); $('secretFeedback').textContent = 'Tekan Ctrl+C untuk menyalin.'; }
    });

    loadDay();

    // ---------- Extractor ----------
    let result = [];
    let page = 0;
    let matches = [];
    let wanted = new Set();
    let lastCopied = '';

    function parseTable(raw) {
      const rows = [];
      let bad = 0;
      const isTicket = (x) => /^DIG\d+\b/i.test(str(x));
      const isFh = (x) => /^FH_\d+\b/i.test(str(x));
      const isDurUnit = (x) => /^(?:hours?|hrs?|jam)$/i.test(str(x));
      const normPhone = (x) => {
        const t = str(x);
        if (/^\d+(?:[.,]\d+)?e[+-]?\d+$/i.test(t)) {
          const n = Number(t.replace(',', '.'));
          if (Number.isSafeInteger(n) && n > 0) return String(n);
        }
        return t.replace(/[^\d+]/g, '');
      };
      const validPhone = (x) => /^(?:\+?62\d{7,15}|0\d{8,15}|\d{9,15})$/.test(str(x));
      const splitPhones = (arr) => {
        const out = [];
        for (const rawCell of arr) {
          const cell = str(rawCell);
          if (!cell) continue;
          for (const part of cell.split(/\s*\/\s*/)) {
            const p = normPhone(part);
            if (validPhone(p)) out.push(p);
          }
        }
        return out;
      };
      const phoneRe = /(?:\+?62|0)\d{7,15}(?:\s*\/\s*(?:\+?62|0)\d{7,15})?|\d+[.,]\d+E\+?\d+/gi;

      for (const rawLine of raw.split(/\r?\n/)) {
        const line = str(rawLine);
        if (!line || /^\s*\|?[\s:|\-]+$/.test(line)) continue;
        const normLine = line.replace(/[\u2014\u2013\-]/g, ' ');
        const tokens = normLine.trim().split(/\s+/).filter(Boolean);
        const tokenTicket = tokens.findIndex(isTicket);
        const tokenFh = tokens.findIndex(isFh);
        if (/^(tiket\s*id|ticket\s*id)\b/i.test(line.trim()) && tokenTicket < 0 && tokenFh < 0) continue;

        let cells = line.includes('\t') ? line.split('\t') : line.includes('|') ? line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/) : line.trim().split(/ {2,}/);
        cells = cells.map(str).filter((x, i, a) => !(a.length > 1 && x === ''));
        if (!cells.length || cells.every((c) => /^:?-+:?$/.test(c))) continue;
        if (/^(tiket\s*id|ticket\s*id)$/i.test(cells[0])) continue;

        const t = cells.findIndex(isTicket);
        const f = cells.findIndex(isFh);
        let r = null;

        if (cells.length === 5 && t === 0 && f === 2) {
          r = cells;
        }

        if (!r && t >= 0 && f > t + 3) {
          const phoneCells = cells.slice(t + 4, f).filter((x) => validPhone(normPhone(x)) || /^\d+[.,]\d+E\+?\d+$/i.test(str(x)));
          const phones = splitPhones(phoneCells);
          if (phones.length >= 2) r = [cells[t], cells[t + 3], cells[f], phones[phones.length - 2], phones[phones.length - 1]];
          else if (phones.length === 1) r = [cells[t], cells[t + 3], cells[f], phones[0], phones[0]];
        }

        if (!r && tokenTicket >= 0 && tokenFh >= 0 && tokenTicket !== tokenFh) {
          const ticketVal = tokens[tokenTicket];
          const fhVal = tokens[tokenFh];
          const durIdx = new Set();
          for (let i = 0; i < tokens.length; i++) {
            if (/^\d+$/.test(tokens[i]) && isDurUnit(tokens[i + 1])) { durIdx.add(i); durIdx.add(i + 1); }
            if (/^\d+\s*(?:hours?|hrs?|jam)$/i.test(tokens[i])) durIdx.add(i);
          }
          let masked = normLine.replace(ticketVal, ' ').replace(fhVal, ' ');
          const durMatch = masked.match(/\b\d+\s*(?:hours?|hrs?|jam)\b/i);
          if (durMatch) masked = masked.replace(durMatch[0], ' ');
          const phones = splitPhones((masked.match(phoneRe) || []));
          const firstPhoneIdx = tokens.findIndex((tok, i) => i > tokenFh && !durIdx.has(i) && (validPhone(normPhone(tok)) || tok === '/'));
          const nameEnd = firstPhoneIdx >= 0 ? firstPhoneIdx : tokens.length;
          const nameTokens = [];
          for (let i = tokenFh + 1; i < nameEnd; i++) {
            if (i === tokenTicket || i === tokenFh || durIdx.has(i)) continue;
            const tok = tokens[i];
            if (tok === '/' || tok === '|') continue;
            if (validPhone(normPhone(tok)) || /^\d+[.,]\d+E\+?\d+$/i.test(tok)) continue;
            nameTokens.push(tok);
          }
          const name = nameTokens.join(' ').trim();
          if (name) {
            const wa1 = phones[0] || '';
            const wa2 = phones[1] || phones[0] || '';
            r = [ticketVal, name, fhVal, wa1, wa2];
          }
        }

        if (!r) { bad++; continue; }
        rows.push(r.map(str));
      }
      return { rows, bad };
    }

    function parseExtract(raw) {
      raw = raw.replace(/\*\*/g, '').replace(/\u00a0/g, ' ').replace(/\r\n?/g, '\n');
      if (!/^\s*Nama\s+Pelanggan\s*:/im.test(raw)) return parseTable(raw);
      const rows = []; let record = {}; let bad = 0;
      function flush() {
        if (!Object.keys(record).length) return;
        if (record['nama pelanggan'] && record['billing id']) rows.push([record['tiket id'] || record['ticket id'] || '', record['nama pelanggan'], record['billing id'], record['selular 1'] || '', record['nomor wa'] || '']);
        else bad++;
        record = {};
      }
      for (const line of raw.split('\n')) {
        const m = line.match(/^\s*([^:]+):\s*(.*)$/);
        if (!m) continue;
        const k = m[1].trim().toLowerCase().replace(/\s+/g, ' ');
        if ((k === 'no account' || k === 'nama pelanggan') && record[k]) flush();
        record[k] = m[2].trim();
      }
      flush();
      return { rows, bad };
    }

    const serialize = (rows) => rows.map((r) => r.join('\t')).join('\n');
    async function copyRows(rows) {
      if (!rows.length) return;
      const t = serialize(rows);
      try { await navigator.clipboard.writeText(t); $('extractStatus').textContent = 'Data berhasil disalin.'; }
      catch (e) { const f = $('extractFallback'); f.hidden = false; f.value = t; f.focus(); f.select(); $('extractStatus').textContent = 'Clipboard diblokir. Tekan Ctrl+C untuk menyalin.'; }
    }

    function rowKeys(r) { return [r[0], r[2]].filter(Boolean).map((v) => String(v).toUpperCase()); }

    function draw() {
      const size = Number($('extractSize').value);
      const pages = Math.max(1, Math.ceil(result.length / size));
      page = Math.max(0, Math.min(page, pages - 1));
      const tbody = $('extractRows');
      tbody.replaceChildren();
      for (const r of result.slice(page * size, (page + 1) * size)) {
        const tr = document.createElement('tr');
        tr.classList.toggle('ticket-match', rowKeys(r).some((k) => wanted.has(k)));
        for (const v of r) { const td = document.createElement('td'); td.textContent = v; tr.append(td); }
        tbody.append(tr);
      }
      $('extractPage').textContent = (page + 1) + ' / ' + pages + ' \u00B7 ' + result.length + ' data';
      $('extractPrev').disabled = page === 0;
      $('extractNext').disabled = page >= pages - 1;
      $('extractScroll').scrollTop = 0;
    }

    function highlightTickets(auto) {
      wanted = new Set((($('ticketSearch').value.toUpperCase().match(/\b(?:DIG\d+|FH_\d+)\b/g) || [])));
      matches = result.filter((r) => rowKeys(r).some((k) => wanted.has(k)));
      const found = new Set(matches.flatMap(rowKeys).filter((k) => wanted.has(k)));
      const missing = [...wanted].filter((id) => !found.has(id));
      $('ticketMatches').textContent = wanted.size ? (found.size + ' dari ' + wanted.size + ' ID ditemukan' + (missing.length ? ' \u00B7 Tidak ditemukan: ' + missing.join(', ') : '')) : '';
      $('copyMatches').disabled = !matches.length;
      if (auto && matches.length) page = Math.floor(result.indexOf(matches[0]) / Number($('extractSize').value));
      draw();
      const t = serialize(matches);
      if (auto && $('autoMatch').checked && t && t !== lastCopied) { lastCopied = t; copyRows(matches); }
      if (!t) lastCopied = '';
    }

    function runExtract() {
      const p = parseExtract($('extractInput').value);
      result = p.rows; page = 0; lastCopied = '';
      $('extractCopy').disabled = !result.length;
      $('extractFallback').hidden = true;
      $('extractStatus').textContent = result.length + ' data berhasil diambil \u00B7 ' + p.bad + ' baris dilewati';
      highlightTickets(true);
    }

    $('ticketSearch').addEventListener('input', () => highlightTickets(true));
    $('ticketReset').addEventListener('click', () => { $('ticketSearch').value = ''; highlightTickets(false); });
    $('copyMatches').addEventListener('click', () => copyRows(matches));
    $('extractSize').addEventListener('change', () => { page = 0; draw(); });
    $('extractPrev').addEventListener('click', () => { page--; draw(); });
    $('extractNext').addEventListener('click', () => { page++; draw(); });
    $('extractRun').addEventListener('click', runExtract);
    $('extractInput').addEventListener('input', () => { $('extractStatus').textContent = 'Klik "Ambil data" untuk memperbarui hasil.'; });
    $('extractClear').addEventListener('click', () => { $('extractInput').value = ''; $('ticketSearch').value = ''; runExtract(); });
    $('extractCopy').addEventListener('click', () => copyRows(result));
    draw();
  }

  // ---------- Init ----------
  function init() {
    initTheme();
    loadTemplates();
    refreshTemplates('visit');
    bindMain();
    initSecret();
    load();
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
