/** Paket 38b · perbaikan tata letak dan landing page baru. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BlokLanding } from '../../pages/LandingPage.blok';
import { defaultLandingPageConfig } from '../../types/landingPage';

const baca = (f: string) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');

test('Form Evaluasi: total hafalan berada di kotak Posisi Hafalan dan tetap bisa diisi bila posisi kosong', () => {
  const s = baca('pages/Evaluasi/FormEvaluasiPeriodePage.tsx');
  assert.equal(s.split('Total hafalan').length - 1 >= 2, true);
  const kotak = s.slice(s.indexOf('order-last col-span-2'), s.indexOf('Dihitung otomatis dari absensi'));
  assert.match(kotak, /Total hafalan/);
  assert.match(kotak, /!posMaju\[0\] && !posMundur\[0\][\s\S]*totalJuz: e\.target\.value/);
});

test('Merek dan Bantuan pindah ke menu profil; merek tetap bisa dimatikan paket white-label', () => {
  const s = baca('components/Sidebar.tsx');
  const menu = s.slice(s.indexOf('{isProfileMenuOpen && ('));
  assert.match(menu, /href="\/#faq"/);
  assert.match(menu, /\{tampilkanMerek && \(/);
  assert.equal(s.split('href="/#faq"').length - 1, 1);
});

test('Audit: migrasi, galat, dan Asisten AI menjadi menu kiri', () => {
  const s = baca('pages/Platform/PlatformConsolePage.bagian-3.tsx');
  for (const k of ['riwayat', 'kesehatan', 'galat', 'migrasi', 'ai']) assert.ok(s.includes(`{ k: '${k}',`), k);
  assert.doesNotMatch(s, /'kesiapan'/);
});

test('Landing page: setiap jenis blok tetap tampil, termasuk data lama yang kolomnya kosong', () => {
  const html = (sec: any) => renderToStaticMarkup(React.createElement(BlokLanding, { sec, aksi: () => undefined }));
  for (const sec of defaultLandingPageConfig.sections) assert.ok(html(sec).startsWith('<section'), sec.type);
  for (const type of ['hero', 'stats', 'features', 'comparison', 'steps', 'details', 'audience', 'security', 'testimonials', 'pricing', 'guarantee', 'onboarding', 'faq', 'cta', 'teks', 'galeri', 'video'])
    assert.ok(html({ id: type, type, isVisible: true, data: {} }).startsWith('<section'), type);
  const harga = html(defaultLandingPageConfig.sections.find((s) => s.type === 'pricing'));
  assert.match(harga, /200\.000/); assert.match(harga, /375\.000/);
});

test('Landing page: blok tidak bergantung pada lebar jendela', () => {
  assert.doesNotMatch(baca('pages/LandingPage.blok.tsx'), /\b(md|lg|xl):/);
});
