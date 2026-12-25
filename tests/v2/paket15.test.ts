/**
 * Paket 15 · Laporan Lembaga, perbaikan dasar (urutan 1):
 *  cakupan periode/semester/tahun + tahun ajaran, tanggal semester dari tabel semesters (nama dicocokkan persis),
 *  periode disaring per tahun ajaran, halaqah mengikuti tempat rekap dicatat per periode (halaqah lama/nonaktif ikut),
 *  laju "per bulan" = 26 hari halaqah, label grafik memakai judul periode.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  HARI_HALAQAH_SEBULAN, bulanSetara, labelPeriode, labelSumbu, periodeDalam, periodeTahun, rentangSemester, rentangTahun, judulHanyaTanggal,
} from '../../lib/cakupanLaporan';
import { analisisMudir } from '../../lib/analisisMudir';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const P = (id: string, name: string, start: string, end: string, tahun: number | null = 2) => ({ id, academic_year_id: tahun, name, start_date: start, end_date: end, needs_review: false });
const R = (period: string, santri: number, halaqah: number | null, x: Record<string, unknown>) => ({
  id: `${period}-${santri}`, period_id: period, santri_id: santri, halaqah_id: halaqah, form_id: null,
  ziyadah_pages: null, murojaah_pages: null, total_pages: null, total_juz: null, kelancaran: null,
  hadir_count: null, kehadiran_total: null, kehadiran_persen: null, posisi_maju_surah: null, posisi_maju_ayah: null,
  posisi_mundur_surah: null, posisi_mundur_ayah: null, sumber: 'harian', overrides: {}, free_answers: {}, notes: null, ...x,
  // Paket 30: setara bulan memakai hari halaqah; fixture lama = satu sesi per hari
  hari_halaqah: (x.hari_halaqah ?? x.kehadiran_total ?? null) as number | null,
});

test('tanggal semester: tabel semesters dicocokkan per nama; cadangan pengaturan lama; kosong → tanpa rentang', () => {
  const sem = [
    { academic_year_id: 2, name: 'Ganjil', start_date: '2026-07-01', end_date: '2026-12-31' },
    { academic_year_id: 2, name: 'Genap', start_date: null, end_date: null },
    { academic_year_id: 1, name: 'Genap', start_date: '2026-01-01', end_date: '2026-06-30' },
  ];
  const lama = [{ key: 'SEMESTER_DATES_2', value: JSON.stringify({ Genap: { startDate: '2027-01-01', endDate: '2027-06-30' } }) }];
  assert.deepEqual(rentangSemester(sem, [], 2, 'Ganjil'), { mulai: '2026-07-01', selesai: '2026-12-31', sumber: 'tabel_semester' });
  assert.deepEqual(rentangSemester(sem, lama, 2, 'Genap'), { mulai: '2027-01-01', selesai: '2027-06-30', sumber: 'pengaturan_lama' });
  assert.deepEqual(rentangSemester(sem, [], 2, 'Genap'), { mulai: null, selesai: null, sumber: null });
  assert.deepEqual(rentangSemester(sem, [], 3, 'Ganjil').sumber, null, 'tahun ajaran lain tidak terambil');
  const t = rentangTahun(rentangSemester(sem, [], 2, 'Ganjil'), rentangSemester(sem, lama, 2, 'Genap'));
  assert.deepEqual([t.mulai, t.selesai], ['2026-07-01', '2027-06-30']);
});

test('periode: disaring per tahun ajaran; periode perbatasan masuk semester tempat sebagian besar harinya', () => {
  const ps = [
    P('a', 'Juni 2026', '2026-06-01', '2026-06-30', 1),
    P('b', 'Juli 2026', '2026-07-01', '2026-07-31'),
    P('c', '25 Des – 10 Jan', '2026-12-25', '2027-01-10'),
    P('d', 'Januari 2027', '2027-01-11', '2027-01-31'),
    P('e', 'Tanpa tahun', '2026-08-01', '2026-08-31', null),
    { ...P('f', 'Perlu dicek', '2026-09-01', '2026-09-30'), needs_review: true },
  ];
  const rT = { mulai: '2026-07-01', selesai: '2027-06-30', sumber: 'tabel_semester' as const };
  assert.deepEqual(periodeTahun(ps, 2, rT).map((p) => p.id), ['b', 'c', 'd', 'e']);
  const ganjil = { mulai: '2026-07-01', selesai: '2026-12-31', sumber: 'tabel_semester' as const };
  const genap = { mulai: '2027-01-01', selesai: '2027-06-30', sumber: 'tabel_semester' as const };
  const th = periodeTahun(ps, 2, rT);
  assert.deepEqual(periodeDalam(th, ganjil).map((p) => p.id), ['b', 'e'], '25 Des–10 Jan lebih banyak di Januari');
  assert.deepEqual(periodeDalam(th, genap).map((p) => p.id), ['c', 'd']);
  assert.deepEqual(periodeDalam(th, { mulai: null, selesai: null, sumber: null }), []);
});

test('per bulan = 26 hari halaqah; tanpa jumlah sesi → panjang periode ÷ 30', () => {
  assert.equal(HARI_HALAQAH_SEBULAN, 26);
  assert.equal(bulanSetara({ kehadiran_total: 39, hari_halaqah: 13 }, undefined).b, 0.5);
  assert.equal(bulanSetara({ kehadiran_total: 78, hari_halaqah: 26 }, undefined).dariSesi, true);
  assert.equal(bulanSetara({ kehadiran_total: null }, { start_date: '2026-11-01', end_date: '2026-11-15' }).b, 0.5);
  // contoh di penjelasan: Desember 12 hari halaqah, 6 halaman → 13 halaman per bulan
  const ps = [P('des', 'Desember 2026', '2026-12-01', '2026-12-31')];
  const a = analisisMudir({
    jenis: 'bulanan', periode: ps as any, semuaPeriode: ps as any,
    recaps: [R('des', 1, 10, { ziyadah_pages: 6, hadir_count: 12, kehadiran_total: 12 })] as any, forms: [],
    halaqah: [{ id: 10, nama: 'H' }], santri: [{ id: 1, nama: 'A', marhalah: 'Ulya', kelas: '1' }],
    anggota: [{ halaqah_id: 10, student_id: 1, status: 'active', valid_from: '2026-07-01', valid_to: null }],
    target: [], semester: 'Ganjil', aturanMurojaah: null,
  } as any);
  assert.equal(a.kpi.ziyadah_per_santri, 13);
  assert.equal(a.kpi.ziyadah_total, 6, 'total halaman tetap apa adanya');
});

test('halaqah berganti di tengah semester: tiap periode dihitung di halaqah tempat rekapnya; halaqah lama ikut tampil', () => {
  const ps = [P('jul', 'Juli 2026', '2026-07-01', '2026-07-31'), P('agu', 'Agustus 2026', '2026-08-01', '2026-08-31'), P('sep', 'September 2026', '2026-09-01', '2026-09-30')];
  const halaqah = [
    { id: 1, nama: 'Lama A', musammi: { nama: 'Ust. A' }, is_active: false },
    { id: 2, nama: 'Baru B', musammi: { nama: 'Ust. B' } },
  ];
  const santri = [{ id: 7, nama: 'Zaid', marhalah: 'Ulya', kelas: '1' }, { id: 8, nama: 'Yusuf', marhalah: 'Ulya', kelas: '1' }];
  const recaps = [
    R('jul', 7, 1, { ziyadah_pages: 26, kehadiran_total: 26, hadir_count: 26 }),
    R('agu', 7, 1, { ziyadah_pages: 13, kehadiran_total: 26, hadir_count: 26 }),
    R('sep', 7, 2, { ziyadah_pages: 52, kehadiran_total: 26, hadir_count: 20 }),
    R('jul', 8, 1, { ziyadah_pages: 10, kehadiran_total: 26, hadir_count: 26 }),
    R('agu', 8, 1, { ziyadah_pages: 10, kehadiran_total: 26, hadir_count: 26 }),
    R('sep', 8, 1, { ziyadah_pages: 10, kehadiran_total: 26, hadir_count: 26 }),
  ];
  const a = analisisMudir({
    jenis: 'semester', periode: ps as any, semuaPeriode: ps as any, recaps: recaps as any, forms: [], halaqah, santri,
    anggota: [], target: [], semester: 'Ganjil', aturanMurojaah: null,
  } as any);
  const lama = a.perHalaqah.find((h) => h.halaqah === 'Lama A')!;
  const baru = a.perHalaqah.find((h) => h.halaqah === 'Baru B')!;
  assert.ok(lama && baru, 'halaqah lama (nonaktif) tetap tampil');
  assert.equal(lama.nonaktif, true);
  assert.deepEqual([lama.santri_aktif, lama.santri_pindah], [2, 1], 'Zaid pernah di Lama A lalu pindah');
  // Lama A: Zaid (26+13)/2 bln = 19,5; Yusuf 10 → rata-rata 14,8 (hanya masa di Lama A)
  assert.equal(lama.ziyadah_per_santri, 14.8);
  assert.equal(baru.ziyadah_per_santri, 52, 'Baru B: hanya September Zaid');
  assert.deepEqual([baru.santri_aktif, baru.santri_pindah], [1, 0]);
  assert.equal(a.perSantri.find((s) => s.nama === 'Zaid')!.halaqah, 'Baru B', 'posisi akhir santri');
  assert.equal(a.perHalaqah[a.perHalaqah.length - 1].halaqah, 'Lama A', 'halaqah nonaktif di bawah');
});

test('label periode dari judul lembaga; label sumbu pendek maks. 2 baris', () => {
  assert.equal(judulHanyaTanggal('30-11-2026'), true);
  assert.equal(judulHanyaTanggal('Muharram 1448'), false);
  assert.equal(labelPeriode({ name: '2026-11', start_date: '2026-11-01', end_date: '2026-11-30' }), 'November 2026');
  assert.equal(labelPeriode({ name: '', start_date: '2026-11-25', end_date: '2026-12-10' }), '25 Nov – 10 Des 2026');
  assert.deepEqual(labelSumbu('November 2026'), ['Nov 2026']);
  assert.deepEqual(labelSumbu('Pekan pertama Muharram'), ['Pekan pe…', 'Muharram']);
  assert.ok(labelSumbu('Pekan pertama Muharram').every((b) => b.length <= 10));
});

test('halaman: pilihan tahun ajaran & cakupan, rentang + sumber, peringatan tanggal semester; bug semester aktif', () => {
  const src = read('pages/Laporan/LaporanMudirPage.tsx');
  for (const x of ['Tahun ajaran', 'Laporan', 'Semester & tahun', 'Per periode', 'belum diatur', 'useRentangSemester', 'openArchivedYear', 'periodeTahun(', 'periodeDalam(', 'halaqahLain']) assert.ok(src.includes(x), x);
  assert.doesNotMatch(src, /periodeDalamRentang/);
  const muat = read('hooks/useSupabaseData.muat.tsx');
  assert.doesNotMatch(muat, /sem\.name === currSemName \|\| sem\.is_active === true/);
  const g = read('pages/Laporan/mudir/GrafikMudir.tsx');
  assert.ok(g.includes('TickPeriode') && g.includes('selangLabel'));
  assert.match(read('lib/analisisMudir.ts'), /26 hari halaqah|HARI_HALAQAH_SEBULAN/);
});
