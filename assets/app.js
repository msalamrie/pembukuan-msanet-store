let token = '', data = {rows: [], hari: ''};
const $ = id => document.getElementById(id);
const rp = n => 'Rp ' + n.toLocaleString('id-ID');
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const NAMA = {MODAL:'Modal', BUKA:'Buka warung', JUAL:'Pemasukan', BELANJA:'Belanja'};

function notif(teks, ya) {
  $('pesan').textContent = teks;
  $('batal').hidden = !ya;
  $('batal').onclick = () => $('notif').close();
  $('ok').onclick = () => { $('notif').close(); if (ya) ya(); };
  $('notif').showModal();
}

function server(fn, args, sukses) {
  const tombol = aktif => document.querySelectorAll('button').forEach(x => x.disabled = !aktif);
  const gagal = pesan => {
    if (pesan.includes('SESI_HABIS')) { tampilLogin(); return notif('Sesi habis, silakan masuk lagi.'); }
    if ($('app').hidden) $('login').hidden = false;
    notif(pesan);
  };
  tombol(false);
  // tanpa header Content-Type, supaya tidak diblokir CORS
  fetch(API_URL, {method: 'POST', body: JSON.stringify({fn, args})})
    .then(r => r.json())
    .then(r => {
      tombol(true);
      if (!r.ok) return gagal(r.error);
      if (r.data && r.data.rows) { try { sessionStorage.setItem('kasData', JSON.stringify(r.data)); } catch (e) {} }
      sukses(r.data);
    },
          () => { tombol(true); gagal('Tidak bisa terhubung ke server.'); });
}

function masuk() {
  server('login', [$('user').value, $('pass').value], t => {
    token = t; $('pass').value = '';
    simpanToken(t);
    muat();
  });
}
function tampilLogin() {
  token = ''; simpanToken(''); $('app').hidden = true; $('login').hidden = false;
}
function keluar() { server('logout', [token], tampilLogin); }

const total = (rows, j) => rows.filter(r => r.jenis === j).reduce((a, r) => a + r.jml, 0);
const HAL = document.body.dataset.hal;
const JENIS = HAL === 'masuk' ? 'JUAL' : 'BELANJA';
let idEdit = '';
const baris = (a, b) => `<div class="baris"><span>${a}</span><strong>${b}</strong></div>`;

function render() {
  if (HAL !== 'dashboard') return tabel();
  const f = $('filter');
  if (!f.dataset.dipilih || !f.value) f.value = data.hari.slice(0,7); // otomatis ikut bulan berjalan
  const bulan = f.value, a = data.rows;
  const bln = a.filter(r => r.tgl.startsWith(bulan));
  const nama = new Date(bulan + '-01T00:00:00Z').toLocaleDateString('id-ID', {month:'long', year:'numeric', timeZone:'UTC'});
  const masuk = total(bln,'JUAL'), pakai = total(bln,'BELANJA');
  $('laci').textContent = rp(masuk - pakai);
  $('masukTotal').textContent = rp(masuk);
  $('keluarTotal').textContent = rp(pakai);
  const semua = total(a,'JUAL') - total(a,'BELANJA');
  $('info').textContent = nama + '. ' + (semua < 0 ? 'Keseluruhan belum balik modal, kurang ' + rp(-semua)
    : total(a,'BELANJA') ? 'Keseluruhan sudah balik modal' : '');
  const blok = (judul, rows) => `<div><h3>${judul}</h3>` + baris('Pemasukan', rp(total(rows,'JUAL'))) +
    baris('Pengeluaran', rp(total(rows,'BELANJA'))) + baris('Selisih', rp(total(rows,'JUAL') - total(rows,'BELANJA'))) + '</div>';
  grafik(bulan, nama);
  $('ringkas').innerHTML = blok('Hari ini', a.filter(r => r.tgl === data.hari)) + blok(nama, bln) + blok('Keseluruhan', a);
}

// penjualan per tanggal pada bulan yang dipilih
function grafik(bulan, nama) {
  const [th, bl] = bulan.split('-').map(Number);
  const jumlahHari = new Date(Date.UTC(th, bl, 0)).getUTCDate();
  const titik = [];
  for (let i = 1; i <= jumlahHari; i++) {
    const tgl = bulan + '-' + String(i).padStart(2, '0');
    const jml = total(data.rows.filter(r => r.tgl === tgl), 'JUAL');
    if (tgl <= data.hari || jml) titik.push({i, jml});
  }
  const max = Math.max(0, ...titik.map(x => x.jml));
  const X = i => 30 + (i - 1) * 930 / (jumlahHari - 1), Y = v => 200 - v / max * 160;
  $('grafik').innerHTML = `<h3>Penjualan ${nama}</h3><div class="kotak">` + (max ?
    `<svg viewBox="0 0 990 240" width="100%" font-size="12" text-anchor="middle" fill="currentColor">
      <line x1="10" x2="980" y1="200" y2="200" stroke="#e8ecf2"/>
      <text x="10" y="14" text-anchor="start">Tertinggi ${rp(max)}</text>
      ${titik.map(x => `<rect x="${X(x.i) - 7}" y="${Y(x.jml)}" width="14" height="${200 - Y(x.jml)}" rx="5" fill="#3b9ddd"/>`).join('')}
      <polyline fill="none" stroke="#27b96b" stroke-width="3" stroke-linejoin="round" points="${titik.map(x => X(x.i) + ',' + Y(x.jml)).join(' ')}"/>
      ${titik.map(x => `<circle cx="${X(x.i)}" cy="${Y(x.jml)}" r="4" fill="${x.jml === max ? '#ff8a33' : '#27b96b'}"/>
        <text x="${X(x.i)}" y="222">${x.i}</text>
        <rect x="${X(x.i) - 15}" y="30" width="30" height="200" fill="transparent" data-info="${x.i} ${nama}: ${rp(x.jml)}"/>`).join('')}
    </svg><small>Ketuk titik untuk melihat jumlahnya.</small>`
    : 'Belum ada penjualan di bulan ini.') + '</div>';
  $('grafik').querySelectorAll('[data-info]').forEach(r => r.onclick = () => notif(r.dataset.info));
}

function tabel() {
  if (!$('bulan').value) $('bulan').value = data.hari.slice(0,7);
  const rows = data.rows.filter(r => r.jenis === JENIS && r.tgl.startsWith($('bulan').value))
    .sort((a, b) => b.tgl.localeCompare(a.tgl));
  $('totalBulan').textContent = 'Total bulan ini: ' + rp(total(rows, JENIS));
  $('daftar').innerHTML = rows.map(r => `<tr><td>${r.tgl}</td><td>${esc(r.ket)}</td><td>${rp(r.jml)}</td>
    <td><button onclick="editBaris('${r.id}')">Edit</button> <button class="merah" onclick="hapusBaris('${r.id}')">Hapus</button></td></tr>`).join('')
    || '<tr><td colspan="4">Belum ada catatan di bulan ini.</td></tr>';
}

function resetForm() {
  idEdit = '';
  $('jml').value = $('ket').value = '';
  $('tgl').hidden = $('batalEdit').hidden = true;
  $('judulForm').textContent = 'Catat baru';
}

function editBaris(id) {
  const r = data.rows.find(x => x.id === id);
  idEdit = id;
  $('tgl').value = r.tgl; $('jml').value = r.jml; $('ket').value = r.ket;
  $('tgl').hidden = $('batalEdit').hidden = false;
  $('judulForm').textContent = 'Edit catatan';
  $('jml').focus();
  $('judulForm').scrollIntoView({behavior: 'smooth'});
}

function simpanForm() {
  const jml = $('jml').value, ket = $('ket').value;
  if (!(jml > 0)) return notif('Isi jumlah lebih dari 0.');
  if (idEdit && !$('tgl').value) return notif('Tanggal harus diisi.');
  const [fn, args] = idEdit ? ['ubah', [token, idEdit, $('tgl').value, jml, ket]] : ['simpan', [token, JENIS, jml, ket]];
  server(fn, args, d => { data = d; resetForm(); tabel(); notif('Tersimpan.'); });
}

function hapusBaris(id) {
  notif('Hapus catatan ini?', () => server('hapus', [token, id], d => { data = d; if (idEdit === id) resetForm(); tabel(); }));
}

function simpanToken(t) {
  if (!t) { try { sessionStorage.removeItem('kasData'); } catch (e) {} }
  try { t ? localStorage.setItem('kasToken', t) : localStorage.removeItem('kasToken'); } catch (e) {}
}
function muat() {
  // tampilkan data terakhir dulu, lalu perbarui di belakang layar
  try {
    const lama = JSON.parse(sessionStorage.getItem('kasData'));
    if (lama) { data = lama; $('login').hidden = true; $('app').hidden = false; render(); }
  } catch (e) {}
  server('getData', [token], d => { data = d; $('login').hidden = true; $('app').hidden = false; render(); });
}

// Tetap login saat refresh atau pindah halaman
try { token = localStorage.getItem('kasToken') || ''; } catch (e) {}
if (token) muat(); else $('login').hidden = false;
