let token = '';
let data = { rows: [], hari: '' };
let idEdit = '';
let sortDesc = true;
let seriGrafik = 'SEMUA';
let toastTimer = null;

// Filter state: tahun (e.g. '2027') and bulan ('ALL' or '01'..'12')
const filterState = {
  tahun: '',
  bulan: ''
};

const $ = id => document.getElementById(id);
const rp = n => 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID');
const rpCompact = n => {
  const abs = Math.abs(n);
  if (abs >= 1e9) return (n / 1e9).toFixed(1).replace('.', ',') + 'M';
  if (abs >= 1e6) return (n / 1e6).toFixed(1).replace('.', ',') + 'jt';
  if (abs >= 1e3) return Math.round(n / 1e3) + 'rb';
  return String(Math.round(n));
};
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const BULAN_NAMA = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];
const BULAN_PENDEK = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'
];

const HAL = document.body.dataset.hal;
const JENIS = HAL === 'masuk' ? 'JUAL' : 'BELANJA';

function setBreadcrumb() {
  const titleMap = {
    dashboard: 'Dashboard',
    masuk: 'Pemasukan',
    keluar: 'Pengeluaran'
  };
  const el = $('pageTitle');
  if (el) el.textContent = titleMap[HAL] || 'Kas Warung';
}

function todayFallback() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function tglPendek(iso) {
  if (!iso || typeof iso !== 'string') return '-';
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  const m = Number(parts[1]) - 1;
  return `${Number(parts[2])} ${BULAN_PENDEK[m] || parts[1]} ${parts[0]}`;
}

function toast(teks) {
  const el = $('toast');
  if (!el) return;
  el.textContent = teks;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2800);
}

function tutupNotif() {
  const d = $('notif');
  if (d && d.open) d.close();
}

function notif(teks, ya, opts = {}) {
  $('modalJudul').textContent = opts.judul || (ya ? 'Konfirmasi' : 'Pemberitahuan');
  $('pesan').textContent = teks;
  const batal = $('batal');
  const ok = $('ok');
  batal.hidden = !ya;
  ok.textContent = opts.okText || (ya ? 'Ya, lanjutkan' : 'OK');
  ok.className = 'btn ' + (opts.danger ? 'btn-danger' : 'btn-primary');
  batal.onclick = () => tutupNotif();
  ok.onclick = () => { tutupNotif(); if (ya) ya(); };
  $('notif').showModal();
}

function togglePassword() {
  const input = $('pass');
  const btn = $('togglePass');
  if (!input || !btn) return;
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  btn.setAttribute('aria-label', show ? 'Sembunyikan password' : 'Tampilkan password');
}

function server(fn, args, sukses) {
  const tombol = aktif => document.querySelectorAll('button').forEach(x => { x.disabled = !aktif; });
  const gagal = pesan => {
    if (String(pesan).includes('SESI_HABIS')) {
      tampilLogin();
      return notif('Sesi Anda telah habis. Silakan masuk kembali.', null, { judul: 'Sesi habis' });
    }
    if ($('app').hidden) $('login').hidden = false;
    notif(pesan || 'Terjadi kesalahan.', null, { judul: 'Gagal memproses' });
  };
  tombol(false);
  fetch(API_URL, { method: 'POST', body: JSON.stringify({ fn, args }) })
    .then(r => r.json())
    .then(r => {
      tombol(true);
      if (!r.ok) return gagal(r.error);
      if (r.data && r.data.rows) {
        try { sessionStorage.setItem('kasData', JSON.stringify(r.data)); } catch (e) {}
      }
      sukses(r.data);
    }, () => {
      tombol(true);
      gagal('Tidak dapat terhubung ke server. Periksa koneksi internet Anda.');
    });
}

function masuk() {
  const user = $('user').value.trim();
  const pass = $('pass').value;
  if (!user || !pass) return notif('Isi username dan password terlebih dahulu.');
  server('login', [user, pass], t => {
    token = t;
    $('pass').value = '';
    simpanToken(t);
    muat();
  });
}

function tampilLogin() {
  token = '';
  simpanToken('');
  $('app').hidden = true;
  $('login').hidden = false;
}

function keluar() {
  server('logout', [token], tampilLogin);
}

const total = (rows, j) => rows.filter(r => r.jenis === j).reduce((a, r) => a + (Number(r.jml) || 0), 0);
const jumlahJenis = (rows, j) => rows.filter(r => r.jenis === j).length;

function getFilterKey() {
  return filterState.bulan === 'ALL' ? filterState.tahun : `${filterState.tahun}-${filterState.bulan}`;
}

function namaPeriode(tahun, bulan) {
  if (bulan === 'ALL') return `Tahun ${tahun}`;
  const idx = Number(bulan) - 1;
  return `${BULAN_NAMA[idx] || bulan} ${tahun}`;
}

function saveFilterState() {
  try {
    sessionStorage.setItem('kasFilter', JSON.stringify(filterState));
  } catch (e) {}
}

function initFilterDefaults() {
  const hari = data.hari || todayFallback();
  const curTahun = hari.slice(0, 4);
  const curBulan = hari.slice(5, 7);

  if (!filterState.tahun || !filterState.bulan) {
    try {
      const saved = JSON.parse(sessionStorage.getItem('kasFilter'));
      if (saved && saved.tahun && saved.bulan) {
        filterState.tahun = String(saved.tahun);
        filterState.bulan = String(saved.bulan);
      }
    } catch (e) {}
  }
  if (!filterState.tahun) filterState.tahun = curTahun;
  if (!filterState.bulan) filterState.bulan = curBulan;
}

function populatePeriodControls() {
  const selTahun = $('pilihTahun');
  const selBulan = $('pilihBulan');
  if (!selTahun || !selBulan) return;

  const hari = data.hari || todayFallback();
  const curTahunNum = Number(hari.slice(0, 4));
  const curBulan = hari.slice(5, 7);

  // Collect all years from existing records + current year + 5 previous years
  const yearSet = new Set();
  for (let y = curTahunNum; y >= curTahunNum - 5; y--) {
    yearSet.add(y);
  }
  for (const r of (data.rows || [])) {
    const y = Number(String(r.tgl || '').slice(0, 4));
    if (y >= 1990 && y <= 2100) yearSet.add(y);
  }
  const selYNum = Number(filterState.tahun);
  if (selYNum >= 1990 && selYNum <= 2100) yearSet.add(selYNum);

  const years = Array.from(yearSet).sort((a, b) => b - a);
  selTahun.innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join('');
  selTahun.value = filterState.tahun;

  selBulan.innerHTML = `<option value="ALL">Semua bulan</option>` +
    BULAN_NAMA.map((nm, i) => {
      const val = String(i + 1).padStart(2, '0');
      return `<option value="${val}">${nm}</option>`;
    }).join('');
  selBulan.value = filterState.bulan;

  const btnReset = $('btnHariIni');
  if (btnReset) {
    const isNow = filterState.tahun === String(curTahunNum) && filterState.bulan === curBulan;
    btnReset.hidden = isNow;
    btnReset.textContent = filterState.bulan === 'ALL' ? 'Bulan ini' : 'Bulan ini';
  }
}

function ubahTahun(val) {
  filterState.tahun = String(val);
  saveFilterState();
  render();
}

function ubahBulan(val) {
  filterState.bulan = String(val);
  saveFilterState();
  render();
}

function geserPeriode(delta) {
  let y = Number(filterState.tahun);
  if (filterState.bulan === 'ALL') {
    y += delta;
  } else {
    let m = Number(filterState.bulan) + delta;
    if (m < 1) { m = 12; y -= 1; }
    if (m > 12) { m = 1; y += 1; }
    filterState.bulan = String(m).padStart(2, '0');
  }
  filterState.tahun = String(y);
  saveFilterState();
  render();
}

function resetPeriode() {
  const hari = data.hari || todayFallback();
  filterState.tahun = hari.slice(0, 4);
  filterState.bulan = hari.slice(5, 7);
  saveFilterState();
  render();
}

function setSeri(seri) {
  seriGrafik = seri;
  document.querySelectorAll('.seg-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.seri === seri);
  });
  if (HAL === 'dashboard') render();
}

function getPreviousPeriodRows(rows) {
  const y = Number(filterState.tahun);
  if (filterState.bulan === 'ALL') {
    const prevY = String(y - 1);
    return {
      label: `Tahun ${prevY}`,
      rows: rows.filter(r => r.tgl.startsWith(prevY))
    };
  }
  let pm = Number(filterState.bulan) - 1;
  let py = y;
  if (pm < 1) { pm = 12; py -= 1; }
  const key = `${py}-${String(pm).padStart(2, '0')}`;
  return {
    label: `${BULAN_PENDEK[pm - 1]} ${py}`,
    rows: rows.filter(r => r.tgl.startsWith(key))
  };
}

function formatDelta(cur, prev, prevLabel, invertGood) {
  if (prev === 0 && cur === 0) return `Sama dengan ${prevLabel}`;
  if (prev === 0) return `Belum ada catatan di ${prevLabel}`;
  const pct = Math.round(((cur - prev) / Math.abs(prev)) * 100);
  if (pct === 0) return `Stabil dibanding ${prevLabel}`;
  const tanda = pct > 0 ? '+' : '';
  const good = invertGood ? pct < 0 : pct > 0;
  const cls = good ? 'delta-pos' : 'delta-neg';
  return `<span class="${cls}">${tanda}${pct}%</span> dibanding ${prevLabel}`;
}

function render() {
  initFilterDefaults();
  populatePeriodControls();
  if (HAL !== 'dashboard') return tabel();
  renderDashboard();
}

function renderDashboard() {
  const rows = data.rows || [];
  const hari = data.hari || todayFallback();
  const key = getFilterKey();
  const label = namaPeriode(filterState.tahun, filterState.bulan);
  const filtered = rows.filter(r => r.tgl.startsWith(key));

  const masuk = total(filtered, 'JUAL');
  const pakai = total(filtered, 'BELANJA');
  const laba = masuk - pakai;
  const jmlIn = jumlahJenis(filtered, 'JUAL');
  const jmlOut = jumlahJenis(filtered, 'BELANJA');

  const prev = getPreviousPeriodRows(rows);
  const prevMasuk = total(prev.rows, 'JUAL');
  const prevPakai = total(prev.rows, 'BELANJA');

  const infoEl = $('periodeInfo');
  if (infoEl) {
    infoEl.textContent = `${label} · ${filtered.length} catatan transaksi`;
  }

  $('laci').textContent = rp(laba);
  $('masukTotal').textContent = rp(masuk);
  $('keluarTotal').textContent = rp(pakai);

  const statusText = laba > 0 ? 'Surplus' : laba < 0 ? 'Defisit' : 'Impas';
  const semua = total(rows, 'JUAL') - total(rows, 'BELANJA');
  const balikText = semua < 0
    ? `Kurang ${rp(-semua)} untuk balik modal keseluruhan`
    : total(rows, 'BELANJA') ? 'Keseluruhan sudah balik modal' : 'Belum ada catatan belanja';
  $('info').textContent = `${statusText} · ${balikText}`;

  const masukMeta = $('masukMeta');
  if (masukMeta) {
    masukMeta.innerHTML = `${jmlIn} catatan · ${formatDelta(masuk, prevMasuk, prev.label, false)}`;
  }

  const keluarMeta = $('keluarMeta');
  if (keluarMeta) {
    keluarMeta.innerHTML = `${jmlOut} catatan · ${formatDelta(pakai, prevPakai, prev.label, true)}`;
  }

  renderGrafik(filtered, label, hari);
  renderRingkasan(rows, filtered, hari, label);
  renderRecent(filtered, label);
}

function renderGrafik(filtered, label, hari) {
  const isYearly = filterState.bulan === 'ALL';
  const judulEl = $('judulGrafik');
  if (judulEl) {
    judulEl.textContent = isYearly ? `Ringkasan Bulanan ${filterState.tahun}` : `Tren Harian ${label}`;
  }

  const points = [];
  if (isYearly) {
    for (let m = 1; m <= 12; m++) {
      const mStr = String(m).padStart(2, '0');
      const prefix = `${filterState.tahun}-${mStr}`;
      const sub = filtered.filter(r => r.tgl.startsWith(prefix));
      points.push({
        labelX: BULAN_PENDEK[m - 1],
        title: `${BULAN_NAMA[m - 1]} ${filterState.tahun}`,
        masuk: total(sub, 'JUAL'),
        keluar: total(sub, 'BELANJA')
      });
    }
  } else {
    const th = Number(filterState.tahun);
    const bl = Number(filterState.bulan);
    const daysInMonth = new Date(Date.UTC(th, bl, 0)).getUTCDate();
    for (let d = 1; d <= daysInMonth; d++) {
      const tgl = `${filterState.tahun}-${filterState.bulan}-${String(d).padStart(2, '0')}`;
      const sub = filtered.filter(r => r.tgl === tgl);
      points.push({
        labelX: String(d),
        title: `${d} ${BULAN_NAMA[bl - 1]} ${th}`,
        masuk: total(sub, 'JUAL'),
        keluar: total(sub, 'BELANJA')
      });
    }
  }

  const showIn = seriGrafik === 'SEMUA' || seriGrafik === 'JUAL';
  const showOut = seriGrafik === 'SEMUA' || seriGrafik === 'BELANJA';

  let maxVal = 0;
  for (const p of points) {
    if (showIn && p.masuk > maxVal) maxVal = p.masuk;
    if (showOut && p.keluar > maxVal) maxVal = p.keluar;
  }

  const stage = $('grafik');
  const legend = $('chartLegend');

  if (!maxVal) {
    stage.innerHTML = `<div class="chart-empty">Belum ada transaksi yang tercatat pada ${esc(label)}.</div>`;
    if (legend) legend.innerHTML = '';
    return;
  }

  const W = 980;
  const H = 260;
  const padL = 62;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const slotW = plotW / points.length;

  // Nice rounded top tick
  const niceStep = (() => {
    const raw = maxVal / 4;
    const pow = Math.pow(10, Math.floor(Math.log10(raw || 1)));
    const frac = raw / pow;
    const mult = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 5 ? 5 : 10;
    return mult * pow;
  })();
  const yMax = niceStep * 4;
  const yPos = v => padT + plotH - (v / yMax) * plotH;

  let gridSvg = '';
  for (let i = 0; i <= 4; i++) {
    const val = niceStep * i;
    const y = yPos(val);
    gridSvg += `<line x1="${padL}" x2="${W - padR}" y1="${y}" y2="${y}" stroke="${i === 0 ? '#cbd5e1' : '#e2e8f0'}" ${i === 0 ? '' : 'stroke-dasharray="4 4"'}/>`;
    gridSvg += `<text x="${padL - 10}" y="${y + 4}" text-anchor="end" fill="#64748b" font-family="JetBrains Mono, monospace" font-size="11">${val === 0 ? '0' : rpCompact(val)}</text>`;
  }

  const dual = showIn && showOut;
  const barW = dual
    ? Math.max(4, Math.min(18, slotW * 0.34))
    : Math.max(6, Math.min(28, slotW * 0.56));

  let barsSvg = '';
  let hitsSvg = '';
  const xLabelStep = isYearly ? 1 : (points.length > 20 ? 2 : 1);

  points.forEach((p, idx) => {
    const cx = padL + slotW * idx + slotW / 2;
    const yIn = yPos(p.masuk);
    const yOut = yPos(p.keluar);
    const baseY = padT + plotH;

    if (showIn && p.masuk > 0) {
      const bx = dual ? cx - barW - 1 : cx - barW / 2;
      barsSvg += `<rect x="${bx}" y="${yIn}" width="${barW}" height="${Math.max(2, baseY - yIn)}" rx="2" fill="#16a34a"/>`;
    }
    if (showOut && p.keluar > 0) {
      const bx = dual ? cx + 1 : cx - barW / 2;
      barsSvg += `<rect x="${bx}" y="${yOut}" width="${barW}" height="${Math.max(2, baseY - yOut)}" rx="2" fill="#e11d48"/>`;
    }

    if (idx % xLabelStep === 0 || idx === points.length - 1) {
      barsSvg += `<text x="${cx}" y="${H - 10}" text-anchor="middle" fill="#64748b" font-family="Plus Jakarta Sans, sans-serif" font-size="11">${p.labelX}</text>`;
    }

    const net = p.masuk - p.keluar;
    hitsSvg += `<rect class="chart-hit" x="${padL + slotW * idx}" y="${padT}" width="${slotW}" height="${plotH}" fill="transparent"
      data-title="${esc(p.title)}" data-masuk="${p.masuk}" data-keluar="${p.keluar}" data-net="${net}" data-cx="${cx}" data-cy="${Math.min(showIn ? yIn : baseY, showOut ? yOut : baseY)}"/>`;
  });

  stage.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik ${esc(label)}">
    ${gridSvg}
    ${barsSvg}
    ${hitsSvg}
  </svg>
  <div class="chart-tooltip" id="chartTooltip" hidden></div>`;

  if (legend) {
    const items = [];
    if (showIn) items.push(`<span class="legend-item"><span class="legend-swatch in"></span>Pemasukan</span>`);
    if (showOut) items.push(`<span class="legend-item"><span class="legend-swatch out"></span>Pengeluaran</span>`);
    legend.innerHTML = items.join('');
  }

  const tt = $('chartTooltip');
  stage.querySelectorAll('.chart-hit').forEach(hit => {
    const showTooltip = () => {
      const title = hit.dataset.title;
      const m = Number(hit.dataset.masuk);
      const k = Number(hit.dataset.keluar);
      const n = Number(hit.dataset.net);
      tt.innerHTML = `<div class="tt-title">${esc(title)}</div>
        <div class="tt-row"><span>Pemasukan</span><strong>${rp(m)}</strong></div>
        <div class="tt-row"><span>Pengeluaran</span><strong>${rp(k)}</strong></div>
        <div class="tt-row"><span>Selisih</span><strong>${rp(n)}</strong></div>`;
      const leftPct = (Number(hit.dataset.cx) / W) * 100;
      const topPct = Math.max(24, (Number(hit.dataset.cy) / H) * 100);
      tt.style.left = Math.min(86, Math.max(14, leftPct)) + '%';
      tt.style.top = topPct + '%';
      tt.hidden = false;
    };
    hit.addEventListener('mouseenter', showTooltip);
    hit.addEventListener('mouseleave', () => { tt.hidden = true; });
    hit.addEventListener('click', () => {
      const title = hit.dataset.title;
      const m = Number(hit.dataset.masuk);
      const k = Number(hit.dataset.keluar);
      const n = Number(hit.dataset.net);
      notif(`Pemasukan: ${rp(m)}\nPengeluaran: ${rp(k)}\nSelisih: ${rp(n)}`, null, { judul: title });
    });
  });
}

function renderRingkasan(allRows, filteredRows, hari, label) {
  const rowHtml = (a, b, cls = '') => `<div class="ledger-row ${cls}"><span>${a}</span><strong>${b}</strong></div>`;

  const blok = (judul, subset, extraLabel, extraValue) => {
    const m = total(subset, 'JUAL');
    const k = total(subset, 'BELANJA');
    const s = m - k;
    return `<div class="compare-col">
      <h3>${esc(judul)}</h3>
      ${rowHtml('Pemasukan', rp(m))}
      ${rowHtml('Pengeluaran', rp(k))}
      ${rowHtml('Selisih', rp(s), s < 0 ? 'is-neg' : 'is-total')}
      ${rowHtml(extraLabel, extraValue)}
    </div>`;
  };

  const todayRows = allRows.filter(r => r.tgl === hari);
  const fIn = total(filteredRows, 'JUAL');
  const fOut = total(filteredRows, 'BELANJA');
  const rasio = fIn > 0 ? Math.round((fOut / fIn) * 100) + '%' : '-';
  const allNet = total(allRows, 'JUAL') - total(allRows, 'BELANJA');
  const statusAll = allNet < 0 ? 'Belum balik modal' : total(allRows, 'BELANJA') ? 'Sudah balik modal' : '-';

  $('ringkas').innerHTML =
    blok('Hari ini', todayRows, 'Jumlah catatan', `${todayRows.length}`) +
    blok(label, filteredRows, 'Rasio belanja', rasio) +
    blok('Keseluruhan', allRows, 'Status modal', statusAll);
}

function renderRecent(filtered, label) {
  const tbody = $('recentDaftar');
  const sub = $('recentSub');
  if (!tbody) return;

  const sorted = [...filtered].sort((a, b) => b.tgl.localeCompare(a.tgl)).slice(0, 8);
  if (sub) {
    sub.textContent = sorted.length
      ? `Menampilkan ${sorted.length} dari ${filtered.length} catatan pada ${label}`
      : `Belum ada catatan pada ${label}`;
  }

  if (!sorted.length) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="4" class="empty-cell">Belum ada transaksi tercatat pada ${esc(label)}.</td></tr>`;
    return;
  }

  tbody.innerHTML = sorted.map(r => {
    const isIn = r.jenis === 'JUAL';
    return `<tr>
      <td class="tgl-cell">${tglPendek(r.tgl)}</td>
      <td><span class="${isIn ? 'jenis-in' : 'jenis-out'}">${isIn ? 'Pemasukan' : 'Pengeluaran'}</span></td>
      <td class="ket-cell">${esc(r.ket || '-')}</td>
      <td class="num">${isIn ? '+' : '-'}${rp(r.jml)}</td>
    </tr>`;
  }).join('');
}

/* Transaction Pages */
function updatePreview() {
  const el = $('jmlPreview');
  if (!el) return;
  const val = Number($('jml').value) || 0;
  el.textContent = `Nominal: ${rp(val)}`;
}

function setNominal(val) {
  const input = $('jml');
  if (!input) return;
  input.value = val;
  updatePreview();
  input.focus();
}

function toggleSort() {
  sortDesc = !sortDesc;
  const ind = $('sortInd');
  if (ind) ind.textContent = sortDesc ? '↓' : '↑';
  tabel();
}

function tabel() {
  const rowsAll = data.rows || [];
  const key = getFilterKey();
  const label = namaPeriode(filterState.tahun, filterState.bulan);
  const query = ($('cariKet')?.value || '').trim().toLowerCase();

  let rows = rowsAll.filter(r => r.jenis === JENIS && r.tgl.startsWith(key));
  if (query) {
    rows = rows.filter(r => String(r.ket || '').toLowerCase().includes(query) || String(r.tgl || '').includes(query));
  }
  rows.sort((a, b) => sortDesc ? b.tgl.localeCompare(a.tgl) : a.tgl.localeCompare(b.tgl));

  const sum = total(rows, JENIS);
  const avg = rows.length ? sum / rows.length : 0;

  const lbl = $('totalLabel');
  if (lbl) lbl.textContent = `Total ${label}`;
  $('totalBulan').textContent = rp(sum);
  const jmlEl = $('jumlahCatatan');
  if (jmlEl) jmlEl.textContent = String(rows.length);
  const rataEl = $('rataCatatan');
  if (rataEl) rataEl.textContent = rp(avg);

  const sub = $('txSubtitle');
  if (sub) {
    sub.textContent = `Menampilkan ${rows.length} catatan pada ${label}`;
  }

  if (!rows.length) {
    const emptyMsg = query
      ? `Tidak ada catatan yang cocok dengan "${esc(query)}" pada ${esc(label)}.`
      : `Belum ada catatan ${HAL === 'masuk' ? 'pemasukan' : 'pengeluaran'} pada ${esc(label)}.`;
    $('daftar').innerHTML = `<tr class="empty-row"><td colspan="4" class="empty-cell">${emptyMsg}</td></tr>`;
    return;
  }

  $('daftar').innerHTML = rows.map(r => `<tr>
    <td class="tgl-cell">${tglPendek(r.tgl)}</td>
    <td class="ket-cell">${esc(r.ket || '-')}</td>
    <td class="num">${rp(r.jml)}</td>
    <td class="col-aksi">
      <div class="row-actions">
        <button type="button" class="act-btn" onclick="editBaris('${esc(r.id)}')">Edit</button>
        <button type="button" class="act-btn danger" onclick="hapusBaris('${esc(r.id)}')">Hapus</button>
      </div>
    </td>
  </tr>`).join('');
}

function resetForm() {
  idEdit = '';
  $('jml').value = '';
  $('ket').value = '';
  const wrapTgl = $('wrapTgl');
  if (wrapTgl) wrapTgl.hidden = true;
  $('batalEdit').hidden = true;
  $('judulForm').textContent = 'Catat baru';
  const btn = $('btnSimpan');
  if (btn) btn.textContent = 'Simpan catatan';
  updatePreview();
}

function editBaris(id) {
  const r = (data.rows || []).find(x => x.id === id);
  if (!r) return;
  idEdit = id;
  $('tgl').value = r.tgl;
  $('jml').value = r.jml;
  $('ket').value = r.ket;
  const wrapTgl = $('wrapTgl');
  if (wrapTgl) wrapTgl.hidden = false;
  $('batalEdit').hidden = false;
  $('judulForm').textContent = 'Edit catatan';
  const btn = $('btnSimpan');
  if (btn) btn.textContent = 'Simpan perubahan';
  updatePreview();
  $('jml').focus();
  $('judulForm').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function simpanForm() {
  const jml = Number($('jml').value);
  const ket = $('ket').value.trim();
  if (!(jml > 0)) return notif('Isi jumlah lebih dari 0.');
  if (idEdit && !$('tgl').value) return notif('Tanggal transaksi harus diisi.');
  const [fn, args] = idEdit
    ? ['ubah', [token, idEdit, $('tgl').value, jml, ket]]
    : ['simpan', [token, JENIS, jml, ket]];
  server(fn, args, d => {
    const edited = Boolean(idEdit);
    data = d;
    resetForm();
    render();
    toast(edited ? 'Perubahan berhasil disimpan.' : 'Catatan berhasil disimpan.');
  });
}

function hapusBaris(id) {
  notif('Catatan yang dihapus tidak dapat dikembalikan. Yakin ingin menghapus?', () => {
    server('hapus', [token, id], d => {
      data = d;
      if (idEdit === id) resetForm();
      render();
      toast('Catatan telah dihapus.');
    });
  }, { judul: 'Hapus catatan', okText: 'Hapus', danger: true });
}

function simpanToken(t) {
  if (!t) {
    try { sessionStorage.removeItem('kasData'); } catch (e) {}
  }
  try {
    t ? localStorage.setItem('kasToken', t) : localStorage.removeItem('kasToken');
  } catch (e) {}
}

function muat() {
  setBreadcrumb();
  try {
    const lama = JSON.parse(sessionStorage.getItem('kasData'));
    if (lama && Array.isArray(lama.rows)) {
      data = lama;
      $('login').hidden = true;
      $('app').hidden = false;
      render();
    }
  } catch (e) {}
  server('getData', [token], d => {
    data = d;
    $('login').hidden = true;
    $('app').hidden = false;
    render();
  });
}

setBreadcrumb();
try { token = localStorage.getItem('kasToken') || ''; } catch (e) {}
if (token) muat(); else $('login').hidden = false;
