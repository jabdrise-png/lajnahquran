// Paket 10: dasbor tanpa kotak galat, pembaca file menjaga nol depan, pemeriksaan impor per baris.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bacaCsv, barisKeObjek, hpSel, teksSel } from '../../lib/excel';
import { periksaSantri, periksaMusyrif, periksaWali, periksaMusammi } from '../../lib/imporData';
import { periksaHalaqah } from '../../lib/imporHalaqah';
import { pratinjauEvaluasi } from '../../lib/imporEvaluasi';
import { ringkasImpor } from '../../lib/pratinjauImpor';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const M = [{ id: 'm1', nama: 'Ulya' }, { id: 'm2', nama: 'Wustha' }];
const K = [{ id: 'k1', nama_kelas: '10-A', marhalah_id: 'm1' }, { id: 'k2', nama_kelas: '7-B', marhalah_id: 'm2' }];

test('Dasbor: tanpa kotak galat dan tombol Segarkan; coba ulang diam-diam', () => {
  const v = read('pages/Dashboard.tsx');
  assert.doesNotMatch(v, /Sebagian ringkasan RPC|Coba lagi KPI|'Segarkan'/);
  const l = read('pages/Dashboard.logika.tsx');
  assert.match(l, /cobaUlang\(\(\) => ambilDashboardKpiRpc/);
  assert.match(l, /visibilitychange/);
});

test('CSV & Excel: NIS dan nomor HP berawalan nol tidak berubah', () => {
  const rows = barisKeObjek(bacaCsv('nis,no hp wali,umur\n007,081234567890,12\n'));
  assert.equal(rows[0].nis, '007');
  assert.equal(rows[0]['no hp wali'], '081234567890');
  assert.equal(rows[0].umur, 12);
  assert.equal(hpSel(81234567890), '081234567890');
  assert.equal(hpSel('+62 812-3456-7890'), '+62 812-3456-7890');
  assert.equal(teksSel(2024001), '2024001');
});

test('Impor santri: baru, diperbarui, galat dengan alasan, NIS ganda di file', () => {
  const hasil = periksaSantri([
    { 'nama santri': 'Ahmad', nis: '001', marhalah: 'ulya', kelas: '10-a', 'no hp wali': 81234567890 },
    { 'nama santri': 'Budi', nis: '002', marhalah: 'Ulya', kelas: '7-B' },
    { 'nama santri': 'Citra', nis: 'X9', marhalah: 'Aliyah', kelas: '1' },
    { 'nama santri': 'Dani', nis: '004', marhalah: 'Wustha', kelas: '7-B', 'tanggal lahir': '31/02/abc' },
    { 'nama santri': 'Eko', nis: '005', marhalah: 'Wustha', kelas: '7-B' },
    { 'nama santri': 'Eka', nis: '005', marhalah: 'Wustha', kelas: '7-B' },
  ], { marhalah: M, kelas: K, santriAda: [{ id: 1, kode: '001' }] });
  assert.deepEqual(hasil.map((b) => b.status), ['perbarui', 'galat', 'galat', 'galat', 'galat', 'galat']);
  assert.equal(hasil[0].data?.no_hp_wali, '081234567890');
  assert.equal(hasil[0].data?.id, 1);
  assert.match(hasil[1].pesan[0], /Kelas "7-B" tidak ada di marhalah Ulya/);
  assert.match(hasil[2].pesan[0], /Marhalah "Aliyah" tidak ada/);
  assert.match(hasil[3].pesan.join(), /Tanggal lahir tidak dikenali/);
  assert.match(hasil[4].pesan.join(), /NIS sama dengan baris 7/);
  assert.equal(hasil[0].no, 2, 'nomor baris file (judul = baris 1)');
  assert.deepEqual(ringkasImpor(hasil), { total: 6, baru: 0, perbarui: 1, galat: 5 });
});

test('Impor musyrif, wali kelas, musammi\': wajib & referensi diperiksa', () => {
  const ms = periksaMusyrif([{ nama: 'Ust A', marhalah: 'Ulya' }, { nama: 'Ust B' }], { marhalah: M, musyrifAda: [] });
  assert.deepEqual(ms.map((b) => b.status), ['baru', 'galat']);
  assert.match(ms[1].pesan[0], /Marhalah kosong/);
  const wk = periksaWali([{ nama: 'Ust C', marhalah: 'Ulya', kelas: '10-A' }, { nama: 'Ust D', marhalah: 'Ulya', kelas: '9' }], { marhalah: M, kelas: K, waliAda: [] });
  assert.deepEqual(wk.map((b) => b.status), ['baru', 'galat']);
  assert.equal(wk[0].data?.kelas.id, 'k1', 'kelas ditautkan ke data kelas');
  const mu = periksaMusammi([{ 'nama lengkap': 'Ust E', kode: 'M1' }, { 'nis santri': '777' }], { marhalah: M, kelas: K, santri: [], musammiAda: [{ id: 3, kode: 'm1', nama: 'Lama' }] });
  assert.deepEqual(mu.map((b) => b.status), ['perbarui', 'galat']);
  assert.match(mu[1].pesan.join(), /NIS "777" tidak ditemukan/);
});

test('Impor halaqah: data halaqah cukup di baris pertama; santri & musammi\' diperiksa', () => {
  const hasil = periksaHalaqah([
    { 'nama halaqah': 'H1', jenis: 'Tahfidz', waktu: 'Shubuh', "musammi'": 'M1', 'nis santri': '001' },
    { 'nama halaqah': 'H1', 'nis santri': '009' },
    { 'nama halaqah': 'H2', "musammi'": 'Tidak Ada', 'nama santri': 'Ahmad' },
  ], {
    halaqah: [], musammi: [{ id: 5, nama: 'Ust A', kode: 'M1' }], santri: [{ id: 1, nama: 'Ahmad', kode: '001' }],
    halaqahSantri: new Map(), jenis: ['Tahfidz'], marhalah: ['Ulya'], waktuDariTeks: (t) => (t === 'Shubuh' ? ['shubuh'] : []),
  });
  assert.deepEqual(hasil.map((b) => b.status), ['baru', 'galat', 'galat']);
  assert.equal(hasil[0].data?.musammiId, 5);
  assert.deepEqual(hasil[0].data?.waktu, ['shubuh']);
  assert.match(hasil[1].pesan.join(), /NIS "009" tidak ditemukan/);
  assert.match(hasil[2].pesan.join(), /Musammi' "Tidak Ada" tidak ditemukan/);
});

test('Impor evaluasi: santri di luar halaqah dan angka di luar batas ditandai galat', () => {
  const hasil = pratinjauEvaluasi([
    { ID: 1, 'Ziyadah (hal)': 3, Catatan: 'Baik' },
    { NIS: '999', Catatan: 'x' },
    { ID: 1, 'Total hafalan (juz)': 45 },
  ], [{ santri_id: 1, nama: 'Ahmad', kode: '001', bolehSistem: true }], [], ['Mumtaz']);
  assert.deepEqual(hasil.map((b) => b.status), ['baru', 'galat', 'galat']);
  assert.equal(hasil[0].data?.draf.ziyadah, '3');
  assert.match(hasil[2].pesan[0], /harus angka 0–30/);
});

test('Semua halaman impor memakai jendela pratinjau dan ekspor berkolom template', () => {
  for (const p of ['pages/DataMaster/SantriPage.tsx', 'pages/DataMaster/MusammiPage.tsx', 'pages/DataMaster/MusyrifDataPage.tsx', 'pages/DataMaster/WaliKelasPage.tsx',
    'pages/DataMaster/HalaqahPage.tsx', 'pages/UjianRaport/UjianBulananPage.tsx', 'pages/UjianRaport/UjianSemesterPage.tsx', 'pages/Evaluasi/FormEvaluasiPeriodePage.tsx'])
    assert.match(read(p), /<PratinjauImpor /, p);
  for (const p of ['pages/DataMaster/SantriPage.tsx', 'pages/DataMaster/MusammiPage.tsx', 'pages/DataMaster/MusyrifDataPage.tsx', 'pages/DataMaster/WaliKelasPage.tsx'])
    assert.doesNotMatch(read(p), /exportToExcel\((filteredData|musammi|musyrifList|waliList),/, p);
});
