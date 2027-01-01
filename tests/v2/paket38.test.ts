/** Paket 38 · kerapian halaman, dialog, dan HP. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { apakahAksiTulis } from '../../lib/hanyaLihat';

const baca = (f: string) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');

test('Ganti dan tutup semester bertanya dulu sebelum memanggil server', () => {
  const s = baca('pages/DataMaster/TahunAjaranPage.logika.tsx');
  for (const [fungsi, rpc] of [['handleToggleSemester', 'rpc_set_active_semester'], ['handleCloseSemester', 'rpc_close_semester']]) {
    const isi = s.slice(s.indexOf(`const ${fungsi} =`));
    assert.ok(isi.indexOf('await konfirmasi(') > 0 && isi.indexOf('await konfirmasi(') < isi.indexOf(rpc), fungsi);
  }
});

test('Asisten tidak lagi berupa tombol mengambang; ada di bilah atas dan menu HP', () => {
  assert.doesNotMatch(baca('components/ChatWidget.tsx'), /Toggle Floating Button|rotate-90/);
  for (const f of ['components/Header.tsx', 'components/Sidebar.tsx', 'components/musammi/MusammiShell.tsx']) assert.match(baca(f), /bukaAsisten/);
  assert.match(baca('components/layouts/SaaSLayouts.tsx'), /<ChatWidget \/>/);
});

test('Form setoran: tombol simpan ada di kaki dialog yang menempel', () => {
  const s = baca('components/setoran/FormSetoranRingkas.tsx');
  assert.ok(s.indexOf('kaki-dialog') > 0 && s.indexOf('kaki-dialog') < s.indexOf('Simpan koreksi'));
});

test('Hanya lihat: impor, format NIS, dan pembatalan undangan ikut disembunyikan; ekspor tetap', () => {
  for (const t of ['Impor dari Excel/CSV', 'Atur format NIS', 'Batalkan undangan', 'Naikkan / luluskan', 'Ganti / badal', 'Pindah / keluar', "Buat akun musammi'", 'Tutup semester', 'Aktifkan Genap']) assert.equal(apakahAksiTulis(t), true, t);
  for (const t of ['Ekspor Excel', 'Ekspor PDF', 'Impor / Ekspor', 'Unduh templat impor', 'Atur ulang', 'Asisten', 'Filter']) assert.equal(apakahAksiTulis(t), false, t);
});

test('Istilah teknis tidak tampil lagi di dialog data master dan akses', () => {
  const s = ['pages/Users.tsx', 'pages/DataMaster/TahunAjaranPage.tsx', 'pages/DataMaster/HalaqahPage.tsx', 'pages/DataMaster/WaliKelasPage.tsx', 'pages/DataMaster/KenaikanKelasPage.tsx'].map(baca).join('\n');
  assert.doesNotMatch(s, /Role Kanonik|ARSITEKTUR 3-ROLE|Lifecycle\)|Server-Side Gate|\(assignment_type\)|\(valid_from\)|Konfirmasi Eksekusi/);
});
