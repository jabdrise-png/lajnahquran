/**
 * Paket 34 · Warna lebih lembut, grafik berbayang, satu informasi per baris, filter rapi,
 * Laporan Lembaga tanpa pintasan, PDF perhatian dibatasi, Buku Absensi (kolom beku & rincian di HP).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BATAS_PERHATIAN_PDF } from '../../lib/laporanLembagaPdf';

const baca = (p: string) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');

test('Paket 34 · biru merek lebih lembut dan palet grafik lembut', () => {
  const tw = baca('tailwind.config.js');
  assert.match(tw, /600: '#2F6FE4'/);
  assert.match(tw, /700: '#2462D6'/);
  const st = baca('pages/Evaluasi/statistik/TabStatistik.tsx');
  assert.match(st, /HIJAU = '#4a7fd6'/);
  assert.match(st, /<Area /, 'garis tren berbayang');
  assert.match(st, /lg:grid-cols-2/, 'pasangan grafik Statistik tetap bersebelahan');
  assert.match(baca('pages/Dashboard.tsx'), /url\(#gaDasbor\)/);
});

test('Paket 34 · satu informasi per baris (Kop, Telegram templat)', () => {
  const kop = baca('components/PengaturanKopLaporan.tsx');
  assert.doesNotMatch(kop, /lg:grid-cols-2/);
  assert.match(kop, /grid grid-cols-1 gap-3 md:grid-cols-3/); // Paket 38b: penanda tangan berdampingan, selebar kartu
  assert.doesNotMatch(baca('pages/Pengaturan/telegram/TabPengaturan.tsx'), /lg:grid-cols-2|lg:col-span-2/);
});

test('Paket 34 · Laporan Lembaga: tanpa pintasan, PDF hanya mendatar/tegak', () => {
  const s = baca('pages/Laporan/LaporanMudirPage.tsx');
  assert.doesNotMatch(s, /Bagian laporan|Lompat ke bagian|PINTASAN/);
  assert.doesNotMatch(s, /PDF ringkas/);
  assert.match(s, /PDF · mendatar/);
  assert.match(s, /PDF · tegak/);
});

test('Paket 34 · PDF memuat paling banyak 30 santri perlu perhatian + keterangan sisanya', () => {
  assert.equal(BATAS_PERHATIAN_PDF, 30);
  assert.match(baca('lib/laporanLembagaPdf.ts'), /santri lainnya/);
});

test('Paket 34 · kolom beku punya batas saat tabel digeser', () => {
  assert.match(baca('index.css'), /\.kolom-beku \{ box-shadow/);
  for (const f of ['pages/BukuAbsensiPage.tsx', 'pages/StudentProgress.tsx', 'pages/Laporan/AnalisisPerKelasPage.tsx', 'pages/Laporan/mudir/IsianSantri.tsx']) {
    assert.match(baca(f), /"kolom-beku [^"]*sticky/, f);
  }
  assert.match(baca('pages/BukuAbsensiPage.tsx'), /sticky left-\[47px\]/, 'tanpa celah antara kolom No dan Nama');
});

test('Paket 34 · Buku Absensi HP: kartu bisa diketuk untuk rincian per tanggal & koreksi', () => {
  const s = baca('pages/BukuAbsensiPage.tsx');
  assert.match(s, /onClick=\{\(\) => setRincian\(student\)\}/);
  assert.match(s, /Ketuk status untuk mengoreksi/);
  assert.match(s, /matchMedia\?\.\('\(max-width: 639px\)'\)/, 'Rekap per santri di HP membuka rincian');
  assert.match(baca('pages/BukuAbsensiPage.rekap.tsx'), /bukaMatriks\(b\)/);
});
