/**
 * Paket 33 · Laporan Lembaga satu halaman + perbaikan Tahun Ajaran.
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, expectError, ID } from './helpers/db';
import {
  daftarBulan, labelBulan, kehadiranPerStatus, kehadiranMusammiBulanan, sebaranHafalan, pertumbuhanSantri, isianGabung,
  isianKelancaran, ringkasRekap, hitungTindakan, catatanLaporan, type DataLaporan, type KonteksLaporan,
} from '../../lib/laporanLembaga';
import type { EvaluationPeriod, PeriodFormField, PeriodRecap } from '../../lib/rekapAdapter';

const baca = (p: string) => fs.readFileSync(p, 'utf8');

const rekap = (o: Partial<PeriodRecap> & { santri_id: number; period_id: string }): PeriodRecap => ({
  id: `${o.period_id}-${o.santri_id}`, halaqah_id: 1, ziyadah_pages: null, murojaah_pages: null, total_juz: null,
  hadir_count: null, kehadiran_total: null, kelancaran: null, free_answers: {}, ...o,
} as unknown as PeriodRecap);
const santri = new Map([[1, { id: 1, nama: 'A', marhalah: 'Ulya', kelas: '1A' }], [2, { id: 2, nama: 'B', marhalah: 'Ulya', kelas: '1A' }]] as [number, any][]);

test('lib: daftar & label bulan', () => {
  assert.deepEqual(daftarBulan('2026-11-15', '2027-02-01'), ['2026-11', '2026-12', '2027-01', '2027-02']);
  assert.equal(labelBulan('2026-05'), 'Mei');
  assert.equal(labelBulan('2026-05', true), 'Mei 2026');
});

test('lib: kehadiran per status (persen dari semua catatan) & musammi\' per bulan', () => {
  const rows = [
    { bulan: '2026-11', halaqah_id: 1, marhalah: 'Ulya', kelas: '1A', status: 'hadir', jumlah: 8 },
    { bulan: '2026-11', halaqah_id: 1, marhalah: 'Ulya', kelas: '1A', status: 'Izin', jumlah: 2 },
    { bulan: '2026-11', halaqah_id: 2, marhalah: 'Wustha', kelas: '1A', status: 'alpa', jumlah: 50 },
    { bulan: '2026-10', halaqah_id: 1, marhalah: 'Ulya', kelas: '1A', status: 'sakit', jumlah: 4 },
  ];
  const st = [{ code: 'hadir', name: 'Hadir', sort_order: 1 }, { code: 'izin', name: 'Izin', sort_order: 2 }, { code: 'sakit', name: 'Sakit', sort_order: 3 }, { code: 'alpa', name: 'Alpa', sort_order: 4 }];
  const h = kehadiranPerStatus(rows, ['2026-10', '2026-11'], (r) => r.halaqah_id === 1, st);
  assert.equal(h.titik.length, 2);
  const nov = h.titik.find((x) => x.bulan === '2026-11')!;
  assert.equal(nov.hadir, 80); assert.equal(nov.izin, 20); assert.equal(nov.alpa, 0);
  assert.deepEqual(h.total, { hadir: 8, izin: 2, sakit: 4 });
  const m = kehadiranMusammiBulanan([
    { bulan: '2026-11', halaqah_id: 1, total: 10, hadir: 9, badal: 1 },
    { bulan: '2026-11', halaqah_id: 2, total: 10, hadir: 0, badal: 0 },
  ], ['2026-11'], new Set([1]));
  assert.equal(m.titik[0].hadir, 90);
  assert.deepEqual(m.perHalaqah.get(1), { t: 10, h: 9, b: 1 });
  assert.equal(m.perHalaqah.has(2), false);
});

test('lib: sebaran & pertumbuhan hafalan (rekap 0 juz / > 30 juz tidak dihitung)', () => {
  const rs = [
    rekap({ santri_id: 1, period_id: 'p1', total_juz: 4 }), rekap({ santri_id: 1, period_id: 'p2', total_juz: 6.5 }),
    rekap({ santri_id: 2, period_id: 'p1', total_juz: 0 }), rekap({ santri_id: 2, period_id: 'p2', total_juz: 30 }),
  ];
  assert.deepEqual(sebaranHafalan(rs, 'p1'), [2, 0, 0, 0, 0]);
  assert.deepEqual(sebaranHafalan(rs, 'p2'), [0, 1, 0, 0, 1]);
  const t = pertumbuhanSantri(rs, ['p1', 'p2'], santri, () => 'H1');
  assert.equal(t.length, 1, 'santri 2 (awal 0 juz) tidak dihitung');
  assert.deepEqual([t[0].santri_id, t[0].naik, t[0].khatam], [1, 2.5, false]);
  const t2 = pertumbuhanSantri([rekap({ santri_id: 1, period_id: 'p1', total_juz: 28 }), rekap({ santri_id: 1, period_id: 'p2', total_juz: 30 })], ['p1', 'p2'], santri, () => 'H1');
  assert.equal(t2[0].khatam, true);
  assert.equal(pertumbuhanSantri([rekap({ santri_id: 1, period_id: 'p1', total_juz: 17 }), rekap({ santri_id: 1, period_id: 'p2', total_juz: 48.5 })], ['p1', 'p2'], santri, () => 'H1').length, 0);
});

test('lib: isian berlabel sama digabung; kelancaran = isian "Kualitas hafalan"', () => {
  const fields = [
    { id: 'a', label: 'Kualitas hafalan', scope: 'santri', field_type: 'choice', is_active: true, sort_order: 1, options: [{ label: 'lancar' }, { label: 'cukup' }, { label: 'hancur' }] },
    { id: 'b', label: 'Kualitas Hafalan', scope: 'santri', field_type: 'choice', is_active: false, sort_order: 2, options: [{ label: 'Lancar' }] },
    { id: 'c', label: 'Catatan', scope: 'santri', field_type: 'text', is_active: true, sort_order: 3, options: [] },
  ] as unknown as PeriodFormField[];
  const rs = [rekap({ santri_id: 1, period_id: 'p1', free_answers: { b: 'Lancar' } }), rekap({ santri_id: 2, period_id: 'p1', free_answers: { a: 'hancur' } })];
  const g = isianGabung(fields, rs);
  assert.equal(g.length, 1); assert.deepEqual(g[0].ids, ['a', 'b']);
  assert.equal(isianKelancaran(g)?.kunci, 'kualitas hafalan');
  const per = { id: 'p1', start_date: '2026-11-01', end_date: '2026-11-30' } as EvaluationPeriod;
  const k: KonteksLaporan = { recaps: rs, santri, target: [], semester: () => 'Ganjil', aturan: null, isian: g, predikat: [] };
  assert.deepEqual(ringkasRekap(rs, per, k).isian['kualitas hafalan'], { lancar: 1, hancur: 1 });
});

test('lib: ziyadah tidak wajib, bulan tanpa data murojaah tidak dinilai', () => {
  const per = { id: 'p1', start_date: '2026-11-01', end_date: '2026-11-30' } as EvaluationPeriod;
  const aturan = [{ marhalah: '*', min_juz: 0, max_juz: 30, target_juz: 10 }] as any;
  const rs = [rekap({ santri_id: 1, period_id: 'p1', total_juz: 5, ziyadah_pages: 10 }), rekap({ santri_id: 2, period_id: 'p1', total_juz: 5 })];
  const a = ringkasRekap(rs, per, { recaps: rs, santri, target: [], semester: () => 'Ganjil', aturan, isian: [], predikat: [] });
  assert.equal(a.ziyadah_santri, 1); assert.equal(a.ziyadah_rata, 10, 'rata-rata di antara yang ziyadah saja');
  assert.equal(a.murojaah_memenuhi, null, 'tanpa data murojaah sama sekali: tidak dinilai');
  const rs2 = [rekap({ santri_id: 1, period_id: 'p1', total_juz: 5, murojaah_pages: 200 }), rekap({ santri_id: 2, period_id: 'p1', total_juz: 5 })];
  const b = ringkasRekap(rs2, per, { recaps: rs2, santri, target: [], semester: () => 'Ganjil', aturan, isian: [], predikat: [] });
  assert.equal(b.tidak_murojaah, 1);
});

test('lib: perlu tindakan tanpa "ziyadah"; catatan menyebut ziyadah tidak wajib', () => {
  const d = {
    isian: [], lama: null, isianDipindah: null, formBelum: 2,
    perhatian: [{ santri_id: 1, nama: 'A', kelas: '', halaqah: '', alasan: ['Tidak murojaah', 'Belum lulus ujian'] }, { santri_id: 2, nama: 'B', kelas: '', halaqah: '', alasan: ['Belum direkap'] }],
  } as unknown as DataLaporan;
  const t = hitungTindakan(d);
  assert.deepEqual(t.map((x) => [x.n, x.ke]), [[1, 'perhatian'], [1, 'perhatian'], [2, 'musammi'], [1, 'perhatian']]);
  assert.ok(t.every((x) => !/ziyadah/i.test(x.teks)));
  assert.ok(catatanLaporan().some((c) => /Ziyadah tidak wajib/.test(c)));
});

let db: PGlite;
before(async () => { db = await buildTestDb(); });

test('SQL: rpc_kehadiran_bulanan menjumlahkan per bulan × status; badal tidak dihitung hadir', async () => {
  await db.exec(`alter table public.attendance_records disable trigger user; alter table public.musammi_attendance_records disable trigger user;`);
  const ses = await one<string>(db, `insert into public.halaqah_sessions(organization_id, halaqah_id, session_date, session_slot) values ($1, ${ID.halaqah}, '2026-11-02', 'Shubuh') returning id`, [ID.org]);
  const ses2 = await one<string>(db, `insert into public.halaqah_sessions(organization_id, halaqah_id, session_date, session_slot) values ($1, ${ID.halaqah}, '2026-11-03', 'Shubuh') returning id`, [ID.org]);
  await db.query(`insert into public.attendance_records(organization_id, session_id, halaqah_id, santri_id, attendance_date, session_slot, status) values
    ($1, $2, ${ID.halaqah}, ${ID.santri1}, '2026-11-02', 'Shubuh', 'hadir'), ($1, $2, ${ID.halaqah}, ${ID.santri2}, '2026-11-02', 'Shubuh', 'izin'),
    ($1, $3, ${ID.halaqah}, ${ID.santri1}, '2026-11-03', 'Shubuh', 'Hadir')`, [ID.org, ses, ses2]);
  await db.query(`insert into public.musammi_attendance_records(organization_id, session_id, halaqah_id, musammi_id, attendance_date, session_slot, status, is_badal, badal_musammi_id) values
    ($1, $2, ${ID.halaqah}, ${ID.musammiRow}, '2026-11-02', 'Shubuh', 'hadir', false, null), ($1, $3, ${ID.halaqah}, ${ID.musammiRow}, '2026-11-03', 'Shubuh', 'hadir', true, ${ID.musammiRow})`, [ID.org, ses, ses2]);
  await db.exec(`alter table public.attendance_records enable trigger user; alter table public.musammi_attendance_records enable trigger user;`);
  const r = await as(db, ID.admin, () => one<any>(db, `select public.rpc_kehadiran_bulanan('2026-11-01', '2026-11-30')`));
  const hadir = r.santri.find((x: any) => x.status === 'hadir');
  assert.equal(hadir.jumlah, 2, 'status disatukan huruf kecil');
  assert.equal(hadir.bulan, '2026-11');
  assert.equal(r.santri.find((x: any) => x.status === 'izin').jumlah, 1);
  assert.deepEqual([r.musammi[0].total, r.musammi[0].hadir, r.musammi[0].badal], [2, 1, 1]);
  await expectError(as(db, ID.admin, () => db.query(`select public.rpc_kehadiran_bulanan('2026-01-01', '2027-03-01')`)), /Rentang tanggal tidak valid/);
  await expectError(db.query(`select public.rpc_kehadiran_bulanan('2026-11-01', '2026-11-30')`), /Akses ditolak/);
});

test('UI: laporan satu halaman, PDF baru, menu ⋮ lewat portal, Tahun Ajaran tanpa bingkai ganda', () => {
  const hal = baca('pages/Laporan/LaporanMudirPage.tsx');
  assert.match(hal, /rpc_kehadiran_bulanan/);
  assert.match(hal, /buatPdfLembaga/);
  assert.doesNotMatch(hal, /role="tablist"/, 'tidak lagi memakai tab');
  for (const b of ['Hafalan', 'Murojaah', 'Kehadiran', 'Musammi', 'Ujian', 'Isian', 'Perhatian']) assert.match(hal, new RegExp(`<Bagian${b} `)); // Paket 34: pintasan dihapus, bagian tetap
  const menu = baca('components/ActionDropdown.tsx');
  assert.match(menu, /createPortal\(/);
  const ta = baca('pages/DataMaster/TahunAjaranPage.tsx');
  assert.doesNotMatch(ta, /className="card flex flex-wrap items-center justify-between gap-3 p-2"/);
  assert.match(ta, /Belum ditutup/);
  assert.doesNotMatch(baca('pages/DataMaster/TahunAjaranPage.logika.tsx'), /s\/d \$\{endDate\}/);
  assert.match(baca('database/migrations/2026_12_30_01_paket33_laporan_lembaga.sql'), /grant execute on function public\.rpc_kehadiran_bulanan\(date, date\) to authenticated/);
});
