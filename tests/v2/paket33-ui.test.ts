/**
 * Paket 33 (gabungan) · Audit UI/UX: menu daftar → halaman bagian, pemindahan fitur, judul tidak berulang,
 * referensi baris + Edit, logo kop, rubrik ke bawah, modal di atas sidebar, tab responsif di HP.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { resolveRouteByPath, HALAMAN_BERMENU } from '../../lib/permissions';
import { aturJudulLayar } from '../../lib/judulLayar';

const baca = (p: string) => fs.readFileSync(p, 'utf8');

test('Paket 33 UI · rute bagian halaman bermenu ikut halaman induk (izin & judul)', () => {
  assert.deepEqual(HALAMAN_BERMENU, ['/app/settings', '/app/structure/referensi', '/app/targets', '/app/settings/rubrics', '/app/telegram']);
  assert.equal(resolveRouteByPath('/app/settings/kop')?.pageKey, 'Settings');
  assert.equal(resolveRouteByPath('/app/structure/referensi/waktu-halaqah')?.pageKey, 'Referensi');
  assert.equal(resolveRouteByPath('/app/targets/periode')?.pageKey, 'Pengaturan Evaluasi');
  assert.equal(resolveRouteByPath('/app/settings/rubrics/raport')?.pageKey, 'PengaturanNilai');
  assert.equal(resolveRouteByPath('/app/telegram/templat')?.pageKey, 'NotifikasiTelegram');
  assert.equal(resolveRouteByPath('/app/settings/audit')?.pageKey !== 'Settings', true, 'Audit & Arsip tetap halaman sendiri');
  assert.equal(resolveRouteByPath('/app/structure/marhalah')?.pageKey, 'MarhalahKelas');
  assert.equal(resolveRouteByPath('/app/settings/methodology')?.pageKey, 'Referensi');
  assert.equal(resolveRouteByPath('/app/users/xyz'), undefined, 'bukan halaman bermenu → tidak ditebak');
  assert.doesNotThrow(() => aturJudulLayar(null));
});

test('Paket 33 UI · pola menu daftar dan tab responsif', () => {
  const hb = baca('components/ui/HalamanBermenu.tsx');
  assert.match(hb, /export const HalamanBermenu/);
  assert.match(hb, /export const MenuDaftar/);
  assert.match(hb, /export const TabResponsif/);
  assert.match(hb, /aturJudulLayar\(!lebar && it \? it\.t : null\)/);
  assert.match(hb, /lg:grid-cols-\[240px_minmax\(0,1fr\)\]/);
  assert.doesNotMatch(hb, /lucide-react';[\s\S]*Building2/, 'menu tanpa ikon');
  for (const [p, dasar] of [
    ['pages/SettingsPage.tsx', '/app/settings'],
    ['pages/DataMaster/ReferensiPage.tsx', '/app/structure/referensi'],
    ['pages/PengaturanEvaluasiPage.tsx', '/app/targets'],
    ['pages/UjianRaport/PengaturanNilaiPage.tsx', '/app/settings/rubrics'],
    ['pages/Pengaturan/NotifikasiTelegramPage.tsx', '/app/telegram'],
  ] as const) {
    const s = baca(p);
    assert.match(s, /<HalamanBermenu/, p);
    assert.ok(s.includes(`dasar="${dasar}"`), p);
  }
  const app = baca('App.tsx');
  for (const r of ['settings/:bagian', 'structure/referensi/:bagian', 'targets/:bagian', 'settings/rubrics/:bagian', 'telegram/:bagian']) {
    assert.ok(app.includes(`path="${r}"`), r);
  }
  assert.match(baca('pages/Evaluasi/ProgresEvaluasiPage.tsx'), /<TabResponsif label="Tampilan"/);
  assert.match(baca('pages/DataMaster/HalaqahPage.tsx'), /<TabResponsif label="Tampilan"/);
  assert.doesNotMatch(baca('pages/Laporan/LaporanMudirPage.tsx'), /Lompat ke bagian/); // Paket 34: pintasan dihapus
});

test('Paket 33 UI · fitur dipindah ke tempatnya', () => {
  const set = baca('pages/SettingsPage.tsx');
  assert.doesNotMatch(set, /ReferensiLembagaPanel|Master Marhalah|Master Kelas|PengaturanNis|Predikat Nilai Ujian/);
  assert.match(set, /'profil'[\s\S]*'kop'[\s\S]*'langganan'[\s\S]*'integrasi'/);
  assert.match(set, /Navigate to="\/app\/structure\/referensi"/, 'alamat lama metodologi diarahkan ke Referensi');
  const side = baca('components/Sidebar.tsx');
  assert.match(side, /'Tahun Ajaran'[\s\S]*'Marhalah & Kelas'[\s\S]*'Referensi'/);
  const ta = baca('pages/DataMaster/TahunAjaranPage.tsx');
  assert.doesNotMatch(ta, /className="tabs"/, 'Tahun Ajaran tanpa tab');
  assert.match(ta, /'Marhalah & Kelas' : 'Tahun Ajaran'/);
  assert.match(baca('pages/DataMaster/SantriPage.tsx'), /<PengaturanNis tanpaKartu \/>/);
  const tg = baca('pages/Pengaturan/NotifikasiTelegramPage.tsx');
  assert.match(tg, /k: 'templat', t: 'Templat pesan'/);
  assert.match(tg, /pengaturan: 'templat'/);
  assert.match(tg, /grup: 'Kirim laporan'[\s\S]*grup: 'Lainnya'/);
  const lk = baca('lib/langkahAwal.ts');
  assert.match(lk, /'\/app\/settings\/profil'/);
  assert.match(lk, /'\/app\/structure\/marhalah'/);
  assert.doesNotMatch(baca('pages/PengaturanEvaluasiPage.tsx'), /Setoran Harian<\/h2>/);
});

test('Paket 33 UI · referensi: baris ringkas + Edit, aturan bisnis tetap', () => {
  const r = baca('components/ReferensiLembagaPanel.tsx');
  for (const k of ['ReferensiJenisSetoran', 'ReferensiWaktuHalaqah', 'ReferensiStatusKehadiran', 'ReferensiKelancaran', 'ReferensiJenisHalaqah']) {
    assert.match(r, new RegExp(`export const ${k}`), k);
  }
  assert.doesNotMatch(r, /type="checkbox"/, 'tidak ada lagi kotak centang tanpa label');
  assert.doesNotMatch(r, /gridTemplateColumns/, 'tidak ada kolom berukuran tetap');
  assert.match(r, />Ubah<\/button>/);
  assert.match(r, /tanpa_rentang: true, adds_memorization: false, counts_as_murojaah: false/);
  assert.match(r, /beda\(/, 'hanya kolom yang berubah yang dikirim');
  assert.match(r, /const form = \(t: T \| null\)/, 'formulir dirender sebagai fungsi (fokus tidak hilang saat mengetik)');
});

test('Paket 33 UI · judul tidak berulang, modal di atas sidebar, logo kop, rubrik ke bawah', () => {
  const h = baca('components/Header.tsx');
  assert.match(h, /useJudulLayar\(\)/);
  assert.doesNotMatch(h, /mx-2 text-slate-300 hidden md:inline">\//, 'laptop: bilah atas hanya kelompok');
  assert.match(baca('components/ui/SaaSPrimitives.tsx'), /judul-halaman text-balance hidden md:block/);
  const d = baca('components/ui/Dialog.tsx');
  assert.equal((d.match(/createPortal\(/g) || []).length, 3);
  assert.equal((d.match(/z-\[100\]/g) || []).length, 3);
  // Paket 37: Pindah kelas memakai Modal bersama (portal, z-[100])
  assert.match(baca('components/PindahKelasDialog.tsx'), /<Modal isOpen/);
  assert.match(baca('components/Modal.tsx'), /createPortal\([\s\S]*z-\[100\]/);
  assert.match(baca('components/UndangWaliKelasDialog.tsx'), /<Modal isOpen/);
  const kop = baca('components/PengaturanKopLaporan.tsx');
  assert.match(kop, /if \(kecil\) return \(/);
  assert.match(kop, /Pakai tautan/);
  const n = baca('pages/UjianRaport/PengaturanNilaiPage.tsx');
  assert.doesNotMatch(n, /lg:grid-cols-3 lg:gap-0 lg:divide-x/);
  assert.doesNotMatch(n, /max-w-2xl/); // Paket 38b: selebar kartu
});
