/**
 * Fase 7b · rapikan UI/UX — menjaga aturan desain (docs/PANDUAN_UI.md) di semua layar aplikasi.
 * Halaman publik (Landing, Editor Website), konsol Superadmin dan dokumen cetak dikecualikan.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const KECUALI = /LandingPage|WebsiteEditor|[\\/]Platform[\\/]|RaportDocument|AttendanceBook/;

function layar(dir: string, hasil: string[] = []): string[] {
  for (const n of readdirSync(join(ROOT, dir))) {
    const p = join(dir, n);
    if (statSync(join(ROOT, p)).isDirectory()) layar(p, hasil);
    else if (n.endsWith('.tsx') && !KECUALI.test(p)) hasil.push(p);
  }
  return hasil;
}
const FILES = [...layar('pages'), ...layar('components'), 'App.tsx'];
const langgar = (re: RegExp, izin: RegExp | null = null) =>
  FILES.flatMap((f) => (read(f).match(re) || []).filter((m) => !izin || !izin.test(m)).map((m) => `${relative(ROOT, join(ROOT, f))}: ${m}`));

test('warna merek: blue-600 = #2F6FE4 di tailwind.config.js (Paket 34: biru lebih lembut)', () => {
  assert.match(read('tailwind.config.js'), /600: '#2F6FE4'/);
});

test('tanpa warna hex lepas di kelas (kecuali tombol berbagi WhatsApp)', () => {
  assert.deepEqual(langgar(/-\[#[0-9A-Fa-f]{3,8}\]/g, /#(25D366|20bd5a|128C7E)/i), []);
});

test('hanya palet resmi: tanpa indigo/sky/green/rose/gray', () => {
  assert.deepEqual(langgar(/\b(?:bg|text|border|ring|from|to|fill|stroke|divide)-(?:indigo|sky|green|rose|gray)-\d{2,3}\b/g), []);
});

test('skala teks & sudut resmi: tanpa text-[Npx] dan rounded-[..]', () => {
  assert.deepEqual(langgar(/\btext-\[\d+(?:\.\d+)?px\]/g), []);
  assert.deepEqual(langgar(/\brounded(?:-[a-z]+)?-\[[^\]]+\]/g), []);
});

test('bayangan resmi: tanpa shadow-[...] buatan', () => {
  assert.deepEqual(langgar(/(?<![\w-])shadow-\[[^\]]+\]/g), []);
});

test('bahasa: tanpa "Loading..." & istilah teknis di layar', () => {
  assert.deepEqual(langgar(/>\s*Loading(?: data)?\.\.\.\s*</g), []);
  assert.deepEqual(langgar(/>[^<>{}]*\b(?:Enrollment|Snapshot|Immutable|TENANT|SERVER-SIDE|student_enrollments|target_plans|audit_logs)\b[^<>{}]*</g, /\/\/|export /), []);
  assert.deepEqual(langgar(/(?:label|title|placeholder)="[^"]*\b(?:Enrollment|Snapshot|Immutable|Export|Import)\b[^"]*"/g), []);
});

test('komponen dasar tersedia di index.css (btn, field, card, badge, tabs, tabel-kartu)', () => {
  const css = read('index.css');
  for (const k of ['.btn ', '.btn-primary', '.btn-secondary', '.btn-icon-bahaya', '.menu-item ', '.field ', '.card ', '.judul-halaman', '.judul-bagian', '.badge ', '.tabs ', '.tab-aktif', '.tabel-kartu']) assert.ok(css.includes(k), k);
});

// UI v2 · ATURAN BAKU: 4 ukuran teks (12/14/16/20), tanpa bold tebal, sudut 8/12, kartu tanpa bayangan, tanpa ornamen.
const TOKEN = (nama: string) => new RegExp(`(?<=[\\s"'\`:])(?:[a-z0-9-]+:)*(?:${nama})(?=[\\s"'\`])`, 'g');

test('UI v2: skala teks baku (tanpa text-2xs, text-lg, text-3xl ke atas; text-2xl hanya angka kartu)', () => {
  assert.deepEqual(langgar(TOKEN('text-(?:2xs|lg|3xl|4xl|5xl)')), []);
  // Paket 37: angka utama kartu 24 px — selalu angka (tabular-nums), bukan judul
  const bukanAngka = FILES.flatMap((f) => read(f).split('\n').filter((b) => /\btext-2xl\b/.test(b) && !/tabular-nums/.test(b)).map((b) => `${f}: ${b.trim()}`));
  assert.deepEqual(bukanAngka, []);
});

test('UI v2: ketebalan huruf baku (tanpa font-bold/extrabold/black)', () => {
  assert.deepEqual(langgar(TOKEN('font-(?:bold|extrabold|black)')), []);
});

test('UI v2: sudut & bayangan baku (tanpa rounded-md/2xl/3xl, shadow-sm/md/2xl)', () => {
  assert.deepEqual(langgar(TOKEN('rounded(?:-[tblr])?-(?:md|2xl|3xl)')), []);
  assert.deepEqual(langgar(TOKEN('shadow-(?:2xs|xs|sm|md|2xl)')), []);
});

test('UI v2: tanpa ornamen (huruf kapital/tracking, efek melompat, gradasi)', () => {
  assert.deepEqual(langgar(TOKEN('(?:uppercase|tracking-(?:tighter|tight|wide|wider|widest))')), []);
  assert.deepEqual(langgar(/hover:-translate-y-[\w.]+|hover:scale-\d+|active:scale-[\w[\].]+/g), []);
  assert.deepEqual(langgar(/bg-gradient-to-\w+/g).filter((x) => !/Login\.tsx/.test(x)), []);
});

test('UI v2: konfirmasi selalu lewat jendela baku (tanpa window.confirm)', () => {
  assert.deepEqual(FILES.filter((f) => !/Konfirmasi\.tsx$/.test(f) && /window\.confirm\(/.test(read(f))), []);
});

test('pola Buku Absensi: semua tabel memakai kelas tabel, filter memakai panel-filter/kontrol', () => {
  // Tata letak cetak (kertas) bukan tabel layar: dikecualikan
  const tanpa = FILES.filter((f) => !/BukuAbsensiPage|SaaSPrimitives|CetakBukuAbsensi|TabelUrut\.tsx$/.test(f))
    .flatMap((f) => (read(f).match(/<table\b[^>]*>/g) || []).filter((t) => !/className="tabel\b/.test(t)).map((t) => `${f}: ${t}`));
  assert.deepEqual(tanpa, []);
  const css = read('index.css');
  for (const k of ['.panel-filter', '.grid-filter', '.kontrol ', '.kontrol-cari', '.kontrol-label', '.wadah-tabel']) assert.ok(css.includes(k), k);
  for (const f of ['pages/DataMaster/SantriPage.tsx', 'pages/DataMaster/HalaqahPage.tsx', 'pages/DataMaster/MusammiPage.tsx', 'pages/SetoranHarianPage.tsx', 'pages/UjianRaport/UjianBulananPage.tsx', 'pages/Laporan/TrenHistorisPage.tsx'])
    assert.match(read(f), /panel-filter/, f);
  assert.match(read('components/Sidebar.tsx'), /w-\[272px\]/);
});
