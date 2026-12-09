// Paket 12: tampilan Musammi' mobile first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { angkaId, rentangTanggal } from '../../lib/tampilanMusammi';
import { SAAS_ROUTE_MAP } from '../../lib/rute';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('format tanggal & angka gaya Indonesia', () => {
  assert.equal(rentangTanggal('2026-12-01', '2026-12-28'), '1–28 Des 2026');
  assert.equal(rentangTanggal('2026-11-28', '2026-12-05'), '28 Nov – 5 Des 2026');
  assert.equal(rentangTanggal('2026-12-28', '2027-01-03'), '28 Des 2026 – 3 Jan 2027');
  assert.equal(rentangTanggal('2026-12-09'), '9 Des 2026');
  assert.equal(rentangTanggal(''), '');
  assert.equal(angkaId(1.5), '1,5');
  assert.equal(angkaId(14.833), '14,83');
  assert.equal(angkaId(null), '-');
});

test('Ujian Bulanan: bilah Simpan di atas navigasi bawah & tombol chat ikut naik', () => {
  const t = read('pages/UjianRaport/UjianBulananPage.tsx');
  assert.match(t, /bottom: 'var\(--tinggi-nav-bawah, 0px\)'/);
  assert.doesNotMatch(t, /fixed bottom-0 left-0 right-0/);
  assert.match(t, /useBilahAksi\(Boolean\(periodId\)/);
});

test('Ujian semester terjangkau musammi\': sakelar di kedua halaman & menu Lainnya', () => {
  assert.match(read('pages/UjianRaport/UjianBulananPage.tsx'), /<PilihJenisUjian aktif="bulanan"/);
  assert.match(read('pages/UjianRaport/UjianSemesterPage.tsx'), /<PilihJenisUjian aktif="semester"/);
  const shell = read('components/musammi/MusammiShell.tsx');
  assert.equal((shell.match(/goPath\('\/app\/exams-semester'\)/g) || []).length, 2); // HP + desktop
});

test('Riwayat setoran pindah ke menu Lainnya; Profil saya langsung', () => {
  assert.doesNotMatch(read('components/musammi/MusammiSetoran.tsx'), /Riwayat & Rekap<\/span>/);
  const shell = read('components/musammi/MusammiShell.tsx');
  assert.equal((shell.match(/goPath\('\/app\/recitations\?lihat=riwayat'\)/g) || []).length, 2);
  assert.match(shell, /<span>Profil saya<\/span>/);
  assert.doesNotMatch(shell, /openAkunSayaMobile/);
  assert.match(shell, /searchParams\.get\('lihat'\) === 'riwayat' \? 'lainnya' : 'setoran'/);
  assert.match(read('pages/SetoranHarianPage.tsx'), /params\.get\('lihat'\) === 'riwayat'/);
});

test('Sesi Halaqah & Analitik tertutup untuk musammi\'', () => {
  for (const path of ['/app/sessions', '/app/reports']) {
    const r = SAAS_ROUTE_MAP.find((x) => x.path === path);
    assert.ok(r, path);
    assert.ok(!r!.roles.includes('musammi' as never), path);
  }
});

test('Peringatan tanggal semester hanya untuk Admin; chat HP hanya di Beranda musammi\'', () => {
  assert.match(read('components/GlobalPinnedBanner.tsx'), /const isMissingDates = canManageSettings &&/);
  assert.match(read('components/layouts/SaaSLayouts.tsx'), /<ChatWidget tampilHpDi=\{\['\/app\/dashboard'\]\} \/>/);
});

test('iPhone: navigasi bawah memberi ruang garis home', () => {
  assert.match(read('components/musammi/MusammiShell.tsx'), /env\(safe-area-inset-bottom\)/);
});

// Paket 12c: rekap per santri & profil
test('Rekap per santri: musammi\' dibatasi ke halaqahnya, kartu di HP, tabel di layar lebar', () => {
  const page = read('pages/SetoranHarianPage.tsx');
  assert.match(page, /batasHalaqah=\{isAdmin \? undefined : mine\.map\(\(h\) => Number\(h\.id\)\)\}/);
  const r = read('components/SetoranHarianRekap.tsx');
  assert.match(r, /if \(batas && !hList\.some\(\(h\) => batas\.has\(h\.id\)\)\) return false;/);
  assert.match(r, /className="wadah-tabel hidden md:block"/);
  assert.match(r, /className="space-y-2\.5 md:hidden"/);
  assert.doesNotMatch(r, /sticky left-\[48px\]/);
});

test('Profil: label peran + lembaga panjang boleh turun baris (tidak melebarkan halaman)', () => {
  assert.match(read('pages/ProfilPage.tsx'), /badge max-w-full whitespace-normal/);
});
