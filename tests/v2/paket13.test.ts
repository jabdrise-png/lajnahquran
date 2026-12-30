/**
 * Paket 13 · Laporan Mudir untuk keputusan: penyebut santri aktif, kosong ≠ 0, per santri per bulan,
 * target hafalan & murojaah, pembanding periode lalu, daftar perhatian, kelengkapan, kesimpulan, PDF bergrafik.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  analisisMudir, santriDiharapkan, targetHafalanSantri, targetMurojaahSantri, labelPeriode, rekapBerisi,
} from '../../lib/analisisMudir';
import { buatPdfMudir } from '../../lib/laporanMudirPdf';
import { RAMP_KELANCARAN, warnaKelancaran } from '../../lib/warnaMudir';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

const NAMA: Record<string, string> = { sep: 'September 2026', okt: 'Oktober 2026' };
const P = (id: string, start: string, end: string) => ({ id, academic_year_id: 1, name: NAMA[id] ?? id, start_date: start, end_date: end, needs_review: false });
const R = (period: string, santri: number, halaqah: number, x: Record<string, unknown>) => ({
  id: `${period}-${santri}`, period_id: period, santri_id: santri, halaqah_id: halaqah, form_id: null,
  ziyadah_pages: null, murojaah_pages: null, total_pages: null, total_juz: null, kelancaran: null,
  hadir_count: null, kehadiran_total: null, kehadiran_persen: null, posisi_maju_surah: null, posisi_maju_ayah: null,
  posisi_mundur_surah: null, posisi_mundur_ayah: null, sumber: 'harian', overrides: {}, free_answers: {}, notes: null, ...x,
  // Paket 30: setara bulan memakai hari halaqah; fixture lama = satu sesi per hari
  hari_halaqah: (x.hari_halaqah ?? x.kehadiran_total ?? null) as number | null,
});
const F = (period: string, halaqah: number, status: string) => ({ id: `f-${period}-${halaqah}`, period_id: period, halaqah_id: halaqah, status, recording_mode: 'harian', activity_answers: {} });

const periode = [P('sep', '2026-09-01', '2026-09-30'), P('okt', '2026-10-01', '2026-10-31')];
const halaqah = [{ id: 10, nama: 'Abu Bakar', musammi: { nama: 'Ust. A' } }, { id: 11, nama: 'Umar', musammi: { nama: 'Ust. B' } }];
const santri = [
  { id: 1, nama: 'Ahmad', kode: 'S1', marhalah: 'Ulya', kelas: '1A' },
  { id: 2, nama: 'Budi', kode: 'S2', marhalah: 'Ulya', kelas: '1A' },
  { id: 3, nama: 'Chandra', kode: 'S3', marhalah: 'Ulya', kelas: '1B' },
  { id: 4, nama: 'Dani', kode: 'S4', marhalah: 'Ulya', kelas: '1B' },
  { id: 5, nama: 'Eko', kode: 'S5', marhalah: 'Ulya', kelas: '1B' },
];
const anggota = [
  { halaqah_id: 10, student_id: 1, status: 'active', valid_from: '2026-07-01', valid_to: null },
  { halaqah_id: 10, student_id: 2, status: 'active', valid_from: '2026-07-01', valid_to: null },
  { halaqah_id: 11, student_id: 3, status: 'active', valid_from: '2026-07-01', valid_to: null },
  { halaqah_id: 11, student_id: 4, status: 'active', valid_from: '2026-07-01', valid_to: null },
  // Eko pindah dari Abu Bakar ke Umar di pertengahan Oktober
  { halaqah_id: 10, student_id: 5, status: 'transferred', valid_from: '2026-07-01', valid_to: '2026-10-14' },
  { halaqah_id: 11, student_id: 5, status: 'active', valid_from: '2026-10-15', valid_to: null },
];
const recaps = [
  R('sep', 1, 10, { ziyadah_pages: 10, murojaah_pages: 200, total_juz: 9, hadir_count: 18, kehadiran_total: 20 }),
  R('sep', 2, 10, { ziyadah_pages: 10, murojaah_pages: 100, total_juz: 4, hadir_count: 20, kehadiran_total: 20 }),
  R('sep', 3, 11, { ziyadah_pages: 4, murojaah_pages: 100, total_juz: 30, hadir_count: 10, kehadiran_total: 20 }),
  R('okt', 1, 10, { ziyadah_pages: 12, murojaah_pages: 220, total_juz: 10, hadir_count: 19, kehadiran_total: 20, kelancaran: 'Mumtaz' }),
  R('okt', 2, 10, { ziyadah_pages: null, murojaah_pages: 100, total_juz: 4.5, hadir_count: 12, kehadiran_total: 20, kelancaran: 'jayyid' }),
  R('okt', 3, 11, { ziyadah_pages: 0, murojaah_pages: 400, total_juz: 30, hadir_count: 20, kehadiran_total: 20 }),
  R('okt', 5, 11, { ziyadah_pages: 0, murojaah_pages: 60, total_juz: 2, hadir_count: 15, kehadiran_total: 20 }),
  // Dani (4) tidak punya rekap Oktober
];
const forms = [F('okt', 10, 'submitted'), F('okt', 11, 'draft'), F('sep', 10, 'submitted'), F('sep', 11, 'submitted')];
const target = [{ semester: 'Ganjil', marhalah: 'Ulya', kelas: '1A', target_hafalan: 10 }, { semester: 'Ganjil', marhalah: 'Ulya', kelas: '1B', target_hafalan: 5 }, { semester: 'Genap', marhalah: 'Ulya', kelas: '1A', target_hafalan: 20 }];
const aturanMurojaah = { Ulya: [{ min_capaian: 30, target: 20 }, { min_capaian: 0, target: 5 }] };
const percobaan = [
  { id: 'u1', santri_id: 1, exam_type: 'monthly', academic_year_id: 1, semester_name: 'Ganjil', period_id: 'pu1', attempt_no: 1, is_remedial: false, materi_juz: null, juz_scores: [], final_score: 60, predikat: null, passed: false, notes: null, status: 'valid' },
  { id: 'u2', santri_id: 1, exam_type: 'monthly', academic_year_id: 1, semester_name: 'Ganjil', period_id: 'pu1', attempt_no: 2, is_remedial: true, materi_juz: null, juz_scores: [], final_score: 80, predikat: null, passed: true, notes: null, status: 'valid' },
  { id: 'u3', santri_id: 2, exam_type: 'monthly', academic_year_id: 1, semester_name: 'Ganjil', period_id: 'pu1', attempt_no: 1, is_remedial: false, materi_juz: null, juz_scores: [], final_score: 65, predikat: null, passed: null, notes: null, status: 'valid' },
  { id: 'u4', santri_id: 3, exam_type: 'monthly', academic_year_id: 1, semester_name: 'Ganjil', period_id: 'pu1', attempt_no: 1, is_remedial: false, materi_juz: null, juz_scores: [], final_score: 99, predikat: null, passed: true, notes: null, status: 'voided' },
] as any[];

const jalankan = (extra: Record<string, unknown> = {}) => analisisMudir({
  jenis: 'bulanan', periode: [periode[1]] as any, semuaPeriode: periode as any, recaps: recaps as any, forms: forms as any,
  halaqah, santri, anggota, target, semester: 'Ganjil', aturanMurojaah,
  urutanKelancaran: ['Mumtaz', 'Jayyid Jiddan', 'Jayyid', 'Maqbul', 'Rasib'],
  ujian: { percobaan, periodeUjian: [{ id: 'pu1', ke: 1, label: 'Ujian 1', semester: 'Ganjil' }], kkm: 70, semester: 'Ganjil' },
  kehadiranMusammi: [{ halaqah_id: 10, total: 20, hadir: 20, badal: 0 }, { halaqah_id: 11, total: 20, hadir: 16, badal: 4 }],
  ...extra,
} as any);

test('penyebut = santri yang seharusnya ada (keanggotaan), bukan hanya yang punya rekap', () => {
  const a = jalankan();
  assert.equal(a.kpi.santri_aktif, 5, 'Dani tanpa rekap tetap terhitung');
  assert.equal(a.kpi.santri_terekap, 4);
  assert.equal(a.kelengkapan.santri_tanpa_rekap, 1);
  assert.equal(a.kpi.kelengkapan, 80);
  const dani = a.perSantri.find((s) => s.nama === 'Dani')!;
  assert.deepEqual([dani.terekap, dani.halaqah, dani.alasan], [false, 'Umar', ['Belum ada rekap']]);
  // Eko pindah: ikut halaqah rekap terakhir (Umar)
  assert.equal(a.perSantri.find((s) => s.nama === 'Eko')!.halaqah, 'Umar');
  const harap = santriDiharapkan('2026-10-01', '2026-10-31', anggota, halaqah, new Set([1, 2, 3, 4, 5]));
  assert.equal(harap.get(5), 11, 'keanggotaan terbaru yang beririsan');
});

test('kosong ≠ 0; ziyadah dibandingkan per santri per bulan; santri khatam tidak menurunkan rata-rata', () => {
  const a = jalankan();
  const budi = a.perSantri.find((s) => s.nama === 'Budi')!;
  assert.equal(budi.ziyadah, null, 'ziyadah belum diisi tetap kosong');
  assert.ok(!budi.alasan.includes('Ziyadah 0'));
  const chandra = a.perSantri.find((s) => s.nama === 'Chandra')!;
  assert.ok(!chandra.alasan.includes('Ziyadah 0'), 'santri 30 juz tidak ditandai ziyadah 0');
  assert.equal(chandra.ziyadah_per_bulan, null);
  assert.ok(a.perSantri.find((s) => s.nama === 'Eko')!.alasan.includes('Ziyadah 0'));
  // rata-rata dari Ahmad 12 & Eko 0 (Budi kosong, Chandra khatam), disetarakan: 20 hari halaqah → ×26/20
  assert.equal(a.kpi.ziyadah_per_santri, 7.8);
  assert.equal(a.kelengkapan.ziyadah_kosong, 2, 'Budi kosong + Dani tanpa rekap');
});

test('target hafalan (semester aktif) & target murojaah bulanan menurut capaian', () => {
  assert.equal(targetHafalanSantri(santri[0], target, 'Ganjil'), 10);
  assert.equal(targetHafalanSantri(santri[0], target, 'Genap'), 20);
  assert.equal(targetHafalanSantri({ id: 9, nama: 'X', marhalah: 'Wustha', kelas: '1A' }, target, 'Ganjil'), null);
  assert.equal(targetMurojaahSantri('ulya', 30, aturanMurojaah), 20);
  assert.equal(targetMurojaahSantri('Ulya', 4, aturanMurojaah), 5);
  assert.equal(targetMurojaahSantri('Ulya', 4, null), null);
  const a = jalankan();
  assert.deepEqual([a.kpi.target_hafalan_tercapai, a.kpi.target_hafalan_dinilai], [2, 4], 'Ahmad 10/10 & Chandra 30/5');
  // murojaah juz/bln: Ahmad 11 ≥5, Budi 5 ≥5, Chandra 20 ≥20, Eko 3 <5
  assert.deepEqual([a.kpi.murojaah_memenuhi, a.kpi.murojaah_dinilai], [3, 4]);
  assert.ok(a.perSantri.find((s) => s.nama === 'Eko')!.alasan.includes('Murojaah di bawah target'));
});

test('pembanding periode lalu: kelompok santri yang sama; delta per halaqah', () => {
  const a = jalankan();
  assert.equal(a.labelLalu, 'September 2026');
  assert.equal(a.kpiLalu!.ziyadah_per_santri, 13, 'Sep: Ahmad 10, Budi 10 (Chandra khatam) × 26/20 hari halaqah');
  const ab = a.perHalaqah.find((h) => h.halaqah === 'Abu Bakar')!;
  assert.equal(ab.selisih_ziyadah, 2.6, 'Abu Bakar: (Okt 12 − Sep 10) × 26/20');
  assert.deepEqual(a.tren.map((t) => t.label), ['September 2026', 'Oktober 2026']);
  assert.match(a.kesimpulan.join(' '), /turun 40% dari September 2026/);
});

test('per halaqah: kehadiran musammi\', form, ujian (nilai tertinggi, batal tidak dihitung), kelancaran', () => {
  const a = jalankan();
  const umar = a.perHalaqah.find((h) => h.halaqah === 'Umar')!;
  assert.deepEqual([umar.santri_aktif, umar.santri_terekap, umar.kehadiran_musammi, umar.badal, umar.form_terkirim, umar.form_diharapkan], [3, 2, 80, 4, 0, 1]);
  assert.ok(umar.alasan.includes('Form belum terkirim'));
  // Paket 14: tanpa ambang — alasan halaqah hanya fakta
  assert.ok(umar.alasan.includes('1 santri belum direkap') && umar.alasan.includes('1 santri ziyadah 0'));
  assert.ok(!umar.alasan.some((x) => /musammi'|<|ambang/i.test(x)), 'tidak ada alasan berbasis ambang');
  const ab = a.perHalaqah.find((h) => h.halaqah === 'Abu Bakar')!;
  assert.deepEqual([ab.ujian_n, ab.ujian_rata, ab.ujian_lulus_persen], [2, 72.5, 50], 'Ahmad 80 (remedial tertinggi), Budi 65 < KKM');
  assert.deepEqual(ab.kelancaran, { Mumtaz: 1, Jayyid: 1 }, 'label kelancaran diseragamkan');
  assert.deepEqual(a.ujian!.perPeriode, [{ ke: 1, label: 'Ujian 1', n: 2, rata: 72.5, lulus_persen: 50 }]);
  assert.equal(a.kpi.kehadiran_musammi, 90);
});

test('daftar perhatian berurut menurut beratnya; murojaah saja tidak memasukkan santri ke daftar; tanpa ambang', () => {
  const a = jalankan();
  const nama = a.perhatian.santri.map((s) => s.nama);
  assert.ok(nama.includes('Dani') && nama.includes('Eko') && nama.includes('Budi'));
  assert.ok(!nama.includes('Chandra'));
  assert.deepEqual(nama.slice(0, 2).sort(), ['Dani', 'Eko'], 'belum direkap & ziyadah 0 di urutan teratas');
  assert.ok(!a.perhatian.santri.some((x) => x.alasan.some((y) => /Kehadiran </.test(y))), 'tanpa ambang kehadiran');
  assert.ok(a.perhatian.halaqah.some((h) => h.halaqah === 'Umar'));
  assert.ok(a.kesimpulan.some((k) => /^Data terisi 80%/.test(k)));
});

test('semester: periode berjalan tidak membuat semua santri "belum ada rekap"', () => {
  const a = jalankan({ jenis: 'semester', periode });
  const dani = a.perSantri.find((s) => s.nama === 'Dani')!;
  assert.deepEqual(dani.alasan, ['Belum ada rekap'], 'Dani tidak pernah direkap');
  assert.equal(a.kpiLalu, null);
  // Ahmad: 22 halaman dalam 40 hari halaqah → 22 ÷ 40 × 26 = 14,3 per bulan
  assert.equal(a.perSantri.find((s) => s.nama === 'Ahmad')!.ziyadah_per_bulan, 14.3);
});

test('bantu: label periode, rekap berisi, warna kelancaran', () => {
  // judul berupa tanggal saja → nama bulan; judul buatan lembaga dipakai apa adanya
  assert.equal(labelPeriode({ name: '30-11-2026', start_date: '2026-11-01', end_date: '2026-11-30' }), 'November 2026');
  assert.equal(labelPeriode({ name: '2025-04', start_date: '2025-04-07', end_date: '2025-04-20' }), '7–20 Apr 2025');
  assert.equal(labelPeriode({ name: 'Pekan 1 Muharram', start_date: '2026-07-01', end_date: '2026-07-07' }), 'Pekan 1 Muharram');
  assert.equal(labelPeriode({ name: 'Semester', start_date: '2026-07-01', end_date: '2026-12-31' }), 'Semester');
  assert.equal(rekapBerisi({ ziyadah_pages: null, murojaah_pages: null, total_juz: null, kehadiran_persen: null, hadir_count: null }), false);
  assert.equal(rekapBerisi({ ziyadah_pages: 0, murojaah_pages: null, total_juz: null, kehadiran_persen: null, hadir_count: null }), true);
  assert.equal(warnaKelancaran('mumtaz', ['Mumtaz', 'Jayyid']), RAMP_KELANCARAN[0]);
});

test('PDF bergrafik: halaman ringkasan + grafik + perhatian + tabel', () => {
  const a = jalankan();
  const doc = buatPdfMudir({ lembaga: 'Lajnah Uji', judul: 'Laporan Bulanan', subjudul: 'Okt 2026', analisis: a, rincianSantri: true, catatan: ['catatan'], semester: 'Ganjil' });
  assert.ok(doc.getNumberOfPages() >= 3);
  const teks = new TextDecoder('latin1').decode(new Uint8Array(doc.output('arraybuffer')));
  assert.equal(teks.slice(0, 5), '%PDF-');
  for (const s of ['Kesimpulan', 'Tren', 'Daftar perhatian', 'Perbandingan halaqah']) assert.ok(teks.includes(s), s);
});

test('layar memakai analisis & grafik; RPC kehadiran musammi\' terdaftar', () => {
  const hal = read('pages/Laporan/LaporanMudirPage.tsx');
  assert.match(hal, /seriLaporan\(/); // Paket 33: hitungan baru di lib/laporanLembaga.ts
  assert.match(hal, /rpc_kehadiran_bulanan/);
  assert.match(read('pages/Laporan/mudir/GrafikMudir.tsx'), /from 'recharts'/);
  const sql = read('database/migrations/2026_12_10_01_laporan_mudir.sql');
  assert.match(sql, /security definer/);
  assert.match(sql, /grant execute on function public\.rpc_kehadiran_musammi\(date, date\) to authenticated/);
});
