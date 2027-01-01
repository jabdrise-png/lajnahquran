/**
 * Paket 37b · gaya shadcn: pengaturan terpusat, kaki dialog, isian bergaris, menu aman untuk "Hanya lihat".
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { apakahAksiTulis } from '../../lib/hanyaLihat';

const baca = (p: string) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const semua = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? semua(`${d}/${e.name}`) : e.name.endsWith('.tsx') ? [`${d}/${e.name}`] : []);

test('Paket 37b · sudut, abu, dan huruf diatur di satu tempat', () => {
  const t = baca('tailwind.config.js');
  assert.match(t, /lg: '10px'/); assert.match(t, /xl: '14px'/); assert.match(t, /500: '#737373'/); assert.match(t, /'Geist'/);
  assert.ok(fs.statSync('public/fonts/geist.woff2').size > 10_000);
  assert.ok(fs.existsSync('public/fonts/LICENSE-Geist.txt'));
  assert.match(baca('vite.config.ts'), /fonts\/\*\.woff2/);
});

test('Paket 37b · dialog memakai kaki-dialog yang tidak bisa ditimpa aturan jarak', () => {
  assert.match(baca('index.css'), /\.kaki-dialog \{[^}]*!-mb-4[^}]*sm:!-mb-5/);
  for (const p of ['components/PindahKelasDialog.tsx', 'components/ui/AlasanDialog.tsx', 'pages/DataMaster/SantriPage.tsx', 'pages/DataMaster/MusammiPage.tsx', 'pages/Users.tsx']) {
    assert.match(baca(p), /kaki-dialog/, p);
  }
});

test('Paket 37b · tidak ada isian berwarna garis tanpa garis', () => {
  const salah: string[] = [];
  for (const p of [...semua('pages'), ...semua('components')]) {
    for (const m of baca(p).matchAll(/className="([^"]*)"/g)) {
      const c = m[1].split(/\s+/);
      if (c.includes('w-full') && c.includes('rounded-lg') && c.includes('border-slate-200') && !c.some((x) => /^border(-[tblrxy2])?$/.test(x))) salah.push(`${p}: ${m[1]}`);
    }
  }
  assert.deepEqual(salah, []);
});

test('Paket 37b · menu ⋮ baru: aksi yang mengubah data tersembunyi pada sesi Hanya lihat', () => {
  for (const p of ['pages/DataMaster/WaliKelasPage.tsx', 'pages/DataMaster/MusyrifDataPage.tsx', 'pages/DataMaster/TahunAjaranPage.tsx', 'pages/UjianRaport/UjianBulananPage.tsx', 'pages/UjianRaport/UjianSemesterPage.tsx']) {
    const label = baca(p).split('\n').flatMap((b) => [...b.matchAll(/\{ label: '([^']+)'[^\n]*?onClick/g)].map((m) => m[1]));
    assert.ok(label.length > 0, p);
    for (const l of label) assert.ok(apakahAksiTulis(l) || /^(Lihat|Buka|Riwayat|Profil)/.test(l), `${p}: ${l}`);
  }
});

test('Paket 37b · daftar Ujian & Progres menjadi baris ringkas di HP', () => {
  for (const p of ['pages/UjianRaport/UjianBulananPage.tsx', 'pages/UjianRaport/UjianSemesterPage.tsx', 'pages/Evaluasi/ProgresEvaluasiPage.tsx']) {
    assert.match(baca(p), /baris-ringkas/, p); assert.match(baca(p), /data-hp="a"/, p);
  }
});
