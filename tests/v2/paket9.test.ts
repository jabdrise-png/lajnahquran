// Paket 9: kinerja Buku Absensi, label Superadmin, hal kecil musammi', judul, laporan wali, halaman depan tanpa WhatsApp contoh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('Buku Absensi hanya mengunduh riwayat semester bila rentang melewati 14 hari terakhir', () => {
  const src = read('pages/BukuAbsensiPage.logika.tsx');
  assert.match(src, /useRiwayat\(\{ aktif: Boolean\(startDate\) && startDate < awalJendelaOperasional\(\) \}\)/);
  assert.doesNotMatch(src, /useRiwayat\(\);/);
});

test('Label audit Superadmin berbahasa Indonesia dan filter aksi tanpa label kembar', () => {
  const tipe = read('pages/Platform/PlatformConsolePage.tipe.tsx');
  for (const kode of ['CREATE_ANNOUNCEMENT', 'PUBLISH_TARGET_PLAN_VERSION', 'record_exam_attempt', 'submit_period_form', 'TELEGRAM_LINKED'])
    assert.match(tipe, new RegExp(kode), kode);
  assert.doesNotMatch(tipe, /'AKTIF'|'DITANGGUHKAN'/);
  const logika = read('pages/Platform/PlatformConsolePage.logika-2.tsx');
  assert.match(logika, /set\.add\(labelAksiAudit\(l\.action\)\)/);
  const audit = read('pages/Platform/PlatformConsolePage.bagian-3.tsx');
  for (const lama of ['<th>Action</th>', '<th>Resource</th>', '<th>Reason</th>', 'Durasi Default', 'Mode Default', 'AKTIF Sesi Bantuan'])
    assert.ok(!audit.includes(lama), lama);
});

test('Sesi bantuan tidak dicatat dua kali saat dimulai', () => {
  assert.doesNotMatch(read('pages/Platform/PlatformConsolePage.logika.tsx'), /action: 'support_session\.started'/);
});

test('Laporan wali kelas dibuka di bulan ini; judul tab aplikasi; halaman depan tanpa nomor WhatsApp contoh', () => {
  assert.match(read('pages/Laporan/waliKelas/TabPeriode.tsx'), /useState<Cepat>\('bulan_ini'\)/);
  // Paket 26: judul tab dibentuk Sidebar: "Halaman · Lembaga — Lajnah Quran"
  assert.match(read('components/Sidebar.tsx'), /document\.title = judulTab\(/);
  assert.match(read('lib/merek.ts'), /NAMA_PRODUK = 'Lajnah Quran'/);
  const lp = read('types/landingPage.ts');
  assert.doesNotMatch(lp, /wa\.me|0812-0000-0000'/);
  assert.match(read('pages/Login.tsx'), /q\.get\('daftar'\) \? 'register'/);
});
