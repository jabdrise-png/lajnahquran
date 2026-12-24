/** Paket 22: cetak Buku Absensi (matriks per halaqah) & sidebar tidak tertimpa isi halaman. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { bagiTanggal, kodeStatus, rekapKode, singkatWaktu, susunLembar, KOLOM_MAKS } from '../../lib/cetakBukuAbsensi';

const tgl = (n: number, mulai = 9) => Array.from({ length: n }, (_, i) => `2026-12-${String(mulai + i).padStart(2, '0')}`);

test('kode status & rekap sama dengan layar (% hadir = (H+T) ÷ (H+T+I+S+A), skors terpisah)', () => {
  assert.deepEqual(['Hadir', 'terlambat', 'IZIN', 'Sakit', 'alpha', 'Alpa', 'skors', '', null, 'Lainnya'].map(kodeStatus),
    ['H', 'T', 'I', 'S', 'A', 'A', 'K', '', '', 'L']);
  const r = rekapKode(['H', 'H', 'T', 'I', 'A', 'K', '']);
  assert.deepEqual(r, { h: 2, t: 1, i: 1, s: 0, a: 1, k: 1, catatan: 6, persen: 60 });
  assert.equal(singkatWaktu('Shubuh'), 'Sbh');
  assert.equal(singkatWaktu('Isya'), 'Isy');
  assert.equal(singkatWaktu('10:00'), '10:');
});

test('tanggal dibagi agar kolom tanggal × waktu tidak melebihi batas A4 mendatar', () => {
  assert.equal(bagiTanggal(tgl(7), 3).length, 1, '7 hari × 3 waktu = 21 kolom: satu lembar');
  const p = bagiTanggal(tgl(14), 4);
  assert.deepEqual(p.map((x) => x.length), [8, 6], '14 hari × 4 waktu: 8 hari per lembar');
  assert.ok(p.every((x) => x.length * 4 <= KOLOM_MAKS));
  assert.deepEqual(bagiTanggal(tgl(3), 40).map((x) => x.length), [1, 1, 1], 'waktu sangat banyak: tetap minimal satu hari per lembar');
});

test('lembar per halaqah: santri urut nama, waktu sesuai jadwal halaqah, baris musammi, rekap seluruh periode', () => {
  const baris = [
    { id: 2, nama: 'Zaid', kelas: '1A', halaqahId: 10, halaqahNama: 'HUL004', halaqahJenis: 'Halaqah Utama', marhalah: 'Ulya', peran: 'Santri' },
    { id: 1, nama: 'Ammar', kelas: '2B', halaqahId: 10, halaqahNama: 'HUL004', halaqahJenis: 'Halaqah Utama', marhalah: 'Ulya', peran: 'Santri' },
    { id: 9, nama: 'Hanan', kelas: '-', halaqahId: 10, halaqahNama: 'HUL004', halaqahJenis: 'Halaqah Utama', marhalah: 'Ulya', peran: 'Musammi' },
    { id: 3, nama: 'Ali', kelas: '1A', halaqahId: 11, halaqahNama: 'HUL001', halaqahJenis: 'Halaqah Utama', marhalah: 'Ulya', peran: 'Santri' },
  ];
  const halaqah = [
    { id: 10, nama: 'HUL004', jenis: 'Halaqah Utama', marhalah: 'Ulya', waktu: ['Shubuh', 'Isya'], musammi: { nama: 'Hanan' } },
    { id: 11, nama: 'HUL001', jenis: 'Halaqah Utama', marhalah: 'Ulya', waktu: [], musammi: null },
  ];
  const data: Record<string, string> = {
    '1|Santri|10|2026-12-09|Shubuh': 'Hadir', '1|Santri|10|2026-12-09|Isya': 'Alpa',
    '2|Santri|10|2026-12-10|Shubuh': 'Izin', '9|Musammi|10|2026-12-09|Shubuh': 'Hadir',
  };
  const l = susunLembar({
    baris, halaqah, tanggal: tgl(2), waktuAktif: ['Shubuh', 'Ashar', 'Isya'],
    status: (id, peran, hid, t, w) => data[`${id}|${peran}|${hid}|${t}|${w}`] || '',
  });
  assert.deepEqual(l.map((x) => x.halaqah), ['HUL001', 'HUL004'], 'urut nama halaqah');
  const h4 = l[1];
  assert.deepEqual(h4.waktu, ['Shubuh', 'Isya'], 'Ashar tidak dijadwalkan untuk HUL004');
  assert.deepEqual(h4.santri.map((s) => s.nama), ['Ammar', 'Zaid']);
  assert.deepEqual(h4.santri[0].sel, ['H', 'A', '', '']);
  assert.equal(h4.santri[0].rekap.persen, 50);
  assert.equal(h4.musammiBaris?.nama, 'Hanan');
  assert.equal(h4.musammi, 'Hanan');
  assert.deepEqual([h4.total.h, h4.total.i, h4.total.a, h4.total.catatan], [1, 1, 1, 3]);
  assert.deepEqual(l[0].waktu, ['Shubuh', 'Ashar', 'Isya'], 'halaqah tanpa jadwal: semua waktu terpilih');
});

test('halaman Buku Absensi: cetak memakai tata letak khusus; tabel layar & filter tidak ikut tercetak', () => {
  const hal = fs.readFileSync('pages/BukuAbsensiPage.tsx', 'utf8');
  assert.match(hal, /<CetakBukuAbsensi lembar=\{lembarCetak\}/);
  assert.match(hal, /hidden sm:block print:hidden relative z-10/);
  assert.doesNotMatch(hal, /KOP LEMBAGA/);
  const css = fs.readFileSync('index.css', 'utf8');
  assert.match(css, /@page lq-buku-absensi \{ size: A4 landscape;/);
  assert.match(css, /\.halaman-buku > :not\(\.cetak-buku\) \{ display: none !important; \}/);
  assert.match(fs.readFileSync('pages/BukuAbsensiPage.logika.tsx', 'utf8'), /addEventListener\('beforeprint', siapkanCetak\)/);
});

test('sidebar: isi halaman dibuat satu lapisan (isolate) agar filter/dropdown tidak menimpa sidebar di tablet', () => {
  const lay = fs.readFileSync('components/layouts/SaaSLayouts.tsx', 'utf8');
  assert.equal((lay.match(/overflow-hidden relative isolate print:overflow-visible/g) || []).length, 2);
});
