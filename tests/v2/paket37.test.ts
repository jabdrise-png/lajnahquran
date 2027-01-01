/**
 * Paket 37 · tampilan baru: menu ⋮ aman untuk sesi "Hanya lihat", kuota tetap dijaga, filter HP,
 * laporan di HP, PDF tidak mengulang kualitas hafalan, tombol "Sembunyikan" langkah awal tersimpan.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { apakahAksiTulis } from '../../lib/hanyaLihat';

const baca = (p: string) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const labelMenu = (p: string) => [...baca(p).matchAll(/label: '([^']+)'[^\n]*onClick/g)].map((m) => m[1]);

test('Paket 37 · menu ⋮: aksi yang mengubah data tersembunyi pada sesi Hanya lihat', () => {
  const santri = [...new Set(labelMenu('pages/DataMaster/SantriPage.tsx'))];
  assert.deepEqual(santri, ['Atur format NIS', 'Profil capaian', 'Pindah kelas', 'Ubah data', 'Hapus']);
  assert.deepEqual(santri.filter((l) => !apakahAksiTulis(l)), ['Profil capaian']);
  for (const p of ['components/setoran/DaftarSetoran.tsx', 'components/evaluasi/IsianFormPanel.tsx', 'components/evaluasi/PeriodeEvaluasiPanel.tsx', 'pages/DataMaster/HalaqahPage.tsx']) {
    for (const l of labelMenu(p)) assert.ok(apakahAksiTulis(l) || /^(Lihat|Buka|Profil|Rincian|Detail|Riwayat)/.test(l), `${p}: ${l}`);
  }
});

test('Paket 37 · Tambah Santri tetap mengikuti kuota paket', () => {
  assert.match(baca('pages/DataMaster/SantriPage.tsx'), /langganan\?\.kuota_penuh \? setKuotaBuka\(true\) : openModal\(null\)/);
});

test('Paket 37 · filter HP terlipat dan Hadir berbeda dari belum diisi', () => {
  for (const p of ['pages/DataMaster/SantriPage.tsx', 'pages/DataMaster/HalaqahPage.tsx', 'pages/SetoranHarianPage.tsx', 'pages/BukuAbsensiPage.tsx', 'pages/Laporan/LaporanMudirPage.tsx', 'components/absensi/FilterSesi.tsx']) {
    assert.match(baca(p), /<SaringHp/, p);
  }
  assert.match(baca('index.css'), /\.st-hadir[^}]*emerald/);
});

test('Paket 37 · Laporan Lembaga: tabel menjadi baris ringkas di HP', () => {
  const b = baca('pages/Laporan/lembaga/BagianLaporan.tsx');
  assert.equal((b.match(/md:hidden/g) || []).length, 3);
  assert.equal((b.match(/wadah-tabel hidden md:block/g) || []).length, 3);
  assert.match(b, /ukuran="kehadiran"[^>]*lantai=\{60\}/);
});

test('Paket 37 · PDF Laporan Lembaga: kualitas hafalan hanya di bagian Kelancaran', () => {
  assert.match(baca('lib/laporanLembagaPdf.ts'), /isianLain = d\.isian\.filter\(\(g\) => g\.kunci !== kel\?\.kunci\)/);
});

test('Paket 37 · tombol Sembunyikan langkah awal memakai id lembaga yang sudah termuat', () => {
  const l = baca('components/LangkahAwal.tsx');
  assert.match(l, /getOrgId\(\)\.then/);
  assert.match(l, /org === null/);
  assert.doesNotMatch(l, /userProfile\?\.organization_id/);
});
