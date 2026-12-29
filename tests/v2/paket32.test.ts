/**
 * Paket 32 · penguji lewat jenis halaqah, Pemantauan per tahun ajaran, arsip isian bebas, tabel urut,
 * tab Statistik (rumus baru), filter Setoran, rubrik, dan cek sumber.
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, expectError, ID } from './helpers/db';
import { santriTanpaHalaqahUjian, jenisUntukUjian } from '../../lib/ujian';
import { nilaiSel, susunUrutan } from '../../components/ui/TabelUrut';
import { statistikPerPeriode, persenTerbaik, periodeTahun, saringRekap, perbandinganHalaqah, labelPeriodeStat } from '../../lib/statistikEvaluasi';
import type { PeriodRecap, EvaluationPeriod } from '../../lib/rekapAdapter';

let db: PGlite;
const read = (p: string) => fs.readFileSync(p, 'utf8');

before(async () => { db = await buildTestDb(); });

test('SQL: jenis halaqah punya sakelar ujian; fn_bisa_menguji hanya musammi\' halaqah ujian', async () => {
  assert.equal(await one(db, `select count(*)::int from information_schema.columns where table_name = 'halaqah_types' and column_name in ('ujian_bulanan', 'ujian_semester')`), 2);
  const tipe = await one<string>(db, `select halaqah_type_id from public.halaqah where id = ${ID.halaqah}`);
  const bisa = (jenis: string) => as(db, ID.musammi, () => one<boolean>(db, `select public.fn_bisa_menguji($1, ${ID.santri1}, ${ID.academicYear}, 'Ganjil', $2)`, [ID.org, jenis]));
  assert.equal(await bisa('bulanan'), true);
  await db.query(`update public.halaqah_types set ujian_bulanan = false where id = $1`, [tipe]);
  assert.equal(await bisa('bulanan'), false, 'musammi\' halaqah biasa tidak lagi menguji');
  assert.equal(await bisa('semester'), true, 'jenis yang sama masih dicentang untuk semester');
  await db.query(`update public.halaqah_types set ujian_bulanan = true where id = $1`, [tipe]);
  assert.equal(await as(db, ID.admin, () => one<boolean>(db, `select public.fn_bisa_menguji($1, ${ID.santri1}, ${ID.academicYear}, 'Ganjil', 'bulanan')`, [ID.org])), true, 'Admin selalu boleh');
});

test('SQL: Pemantauan Periode hanya halaqah utama tahun ajaran periode itu', async () => {
  await db.exec(`
    insert into public.academic_years(id, organization_id, name, is_active, active_semester) values (9002, '${ID.org}', 'Tahun Lalu', false, 'Ganjil') on conflict do nothing;
    insert into public.halaqah(id, organization_id, nama, musammi_id, marhalah, jenis, academic_year_id, marhalah_id) values
      (9281, '${ID.org}', 'Halaqah Tahun Lalu', ${9101}, 'MTW', 'Reguler', 9002, '${ID.marhalah}');
    insert into public.halaqah_types(id, organization_id, name, academic_year_id, is_utama, ujian_bulanan, is_active)
      values ('66666666-6666-6666-6666-666666666601', '${ID.org}', 'Halaqah Ujian', ${ID.academicYear}, false, true, true);
    insert into public.halaqah(id, organization_id, nama, musammi_id, marhalah, academic_year_id, halaqah_type_id, marhalah_id) values
      (9282, '${ID.org}', 'Halaqah Ujian A', 9101, 'MTW', ${ID.academicYear}, '66666666-6666-6666-6666-666666666601', '${ID.marhalah}');
  `);
  const per = await as(db, ID.admin, () => one<string>(db,
    `insert into public.evaluation_periods(organization_id, academic_year_id, name, start_date, end_date) values ($1, ${ID.academicYear}, 'Uji P32', '2026-11-01', '2026-11-30') returning id`, [ID.org]));
  const nama = (await as(db, ID.admin, () => db.query<{ halaqah_nama: string }>(`select halaqah_nama from public.rpc_status_periode($1)`, [per]))).rows.map((r) => r.halaqah_nama);
  assert.ok(nama.includes('Halaqah Uji'));
  assert.ok(!nama.includes('Halaqah Tahun Lalu'), 'halaqah tahun lain tidak tampil');
  assert.ok(!nama.includes('Halaqah Ujian A'), 'halaqah ujian tidak tampil');
});

test('SQL: isian bebas yang sudah dijawab tidak bisa dihapus (arsipkan saja); yang belum dijawab boleh', async () => {
  const fid = await as(db, ID.admin, () => one<string>(db,
    `insert into public.period_form_fields(organization_id, scope, label, field_type, options) values ($1, 'santri', 'Tajwid', 'choice', '[{"label":"lancar"},{"label":"belum"}]') returning id`, [ID.org]));
  const kosong = await as(db, ID.admin, () => one<string>(db,
    `insert into public.period_form_fields(organization_id, scope, label, field_type) values ($1, 'santri', 'Coba', 'text') returning id`, [ID.org]));
  const per = await one<string>(db, `select id from public.evaluation_periods where name = 'Uji P32'`);
  await db.query(`insert into public.period_recaps(organization_id, period_id, santri_id, halaqah_id, sumber, free_answers)
                  values ($1, $2, ${ID.santri1}, ${ID.halaqah}, 'rekap', jsonb_build_object($3::text, 'lancar'))`, [ID.org, per, fid]);
  const terjawab = (await as(db, ID.admin, () => db.query<{ rpc_isian_terjawab: string }>(`select * from public.rpc_isian_terjawab($1)`, [ID.org]))).rows.map((r) => Object.values(r)[0]);
  assert.ok(terjawab.includes(fid));
  assert.ok(!terjawab.includes(kosong));
  await as(db, ID.admin, () => expectError(db.query(`delete from public.period_form_fields where id = $1`, [fid]), /sudah punya jawaban/));
  await as(db, ID.admin, () => db.query(`update public.period_form_fields set is_active = false where id = $1`, [fid]));
  await as(db, ID.admin, () => db.query(`delete from public.period_form_fields where id = $1`, [kosong]));
  assert.equal(await one(db, `select is_active from public.period_form_fields where id = $1`, [fid]), false);
});

test('lib: santri tanpa halaqah ujian & jenis ujian', () => {
  const J = [{ id: 'a', ujian_bulanan: true }, { id: 'b', ujian_semester: true }];
  assert.deepEqual([...jenisUntukUjian(J, 'bulanan')], ['a']);
  const H = [{ id: 1, jenis_id: 'a', santri: [{ id: 1 }, { id: 2 }] }, { id: 2, jenis_id: 'b', santri: [{ id: 3 }] }];
  const S = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
  assert.deepEqual(santriTanpaHalaqahUjian(S, H, J, 'bulanan').map((s) => s.id), [3, 4]);
  assert.deepEqual(santriTanpaHalaqahUjian(S, H, [], 'bulanan'), [], 'belum ada jenis ujian → tidak ada keterangan');
});

test('lib: tabel urut membaca angka Indonesia, persen, pecahan, tanggal; kosong selalu di akhir', () => {
  assert.equal(nilaiSel('91,25'), 91.25);
  assert.equal(nilaiSel('1.234'), 1234);
  assert.equal(nilaiSel('86,81%'), 86.81);
  assert.equal(nilaiSel('0/8'), 0);
  assert.equal(nilaiSel('12 hal'), 12);
  assert.equal(nilaiSel('▼ 4,0'), -4);
  assert.equal(nilaiSel('-'), null);
  assert.ok((nilaiSel('23 Des 2026, 09.58') as number) > (nilaiSel('5 Nov 2026') as number));
  assert.equal(nilaiSel('Santri Satu'), 'santri satu');
  assert.deepEqual(susunUrutan([10, null, 2, 30], 'asc'), [2, 0, 3, 1]);
  assert.deepEqual(susunUrutan([10, null, 2, 30], 'desc'), [3, 0, 2, 1]);
  assert.deepEqual(susunUrutan(['HUL10', 'HUL2', 'HUL1'], 'asc'), [2, 1, 0], 'urutan alami');
});

test('lib: statistik hanya menghitung santri terekap, ziyadah 0 ikut, isian = persen santri, satu tahun ajaran', () => {
  const P: EvaluationPeriod[] = [
    { id: 'p0', academic_year_id: null, name: '2026-02', start_date: '2026-02-01', end_date: '2026-02-28', needs_review: false },
    { id: 'p1', academic_year_id: 2, name: 'Okt', start_date: '2026-10-01', end_date: '2026-10-31', needs_review: false },
    { id: 'p2', academic_year_id: 2, name: 'Nov', start_date: '2026-11-01', end_date: '2026-11-30', needs_review: false },
  ];
  const periods = periodeTahun(P, 2);
  assert.deepEqual(periods.map((p) => p.id), ['p1', 'p2'], 'periode tanpa tahun ajaran tidak ikut');
  const santri = new Map([1, 2, 3, 4].map((id) => [id, { id, nama: `S${id}`, marhalah: 'Ulya', kelas: id < 3 ? '1A' : '2A' }]));
  const r = (id: string, sid: number, x: Partial<PeriodRecap>): PeriodRecap => ({
    id, period_id: 'p2', santri_id: sid, halaqah_id: 10, form_id: null, ziyadah_pages: null, murojaah_pages: null, posisi_maju_surah: null, posisi_maju_ayah: null,
    posisi_mundur_surah: null, posisi_mundur_ayah: null, total_pages: null, total_juz: null, kelancaran: null, hadir_count: null, kehadiran_total: null,
    kehadiran_persen: null, sumber: 'rekap', overrides: {}, free_answers: {}, notes: null, ...x,
  });
  // santri 4 tidak terekap sama sekali → tidak boleh menyeret rata-rata ke bawah
  const recaps = [
    r('a', 1, { total_juz: 25, murojaah_pages: 200, ziyadah_pages: 10, hadir_count: 9, kehadiran_total: 10, free_answers: { f: 'lancar' } }),
    r('b', 2, { total_juz: 15, murojaah_pages: 100, ziyadah_pages: 0, hadir_count: 8, kehadiran_total: 10, free_answers: { f: 'cukup' } }),
    r('c', 3, { total_juz: 30, murojaah_pages: 600, ziyadah_pages: 0, hadir_count: 10, kehadiran_total: 10, free_answers: { f: 'cukup' } }),
  ];
  const isian = [{ id: 'f', label: 'Kualitas hafalan', opsi: ['lancar', 'cukup', 'hancur'] }];
  const target = [{ marhalah: 'Ulya', kelas: '1A', target_hafalan: 25 }, { marhalah: 'Ulya', kelas: '2A', target_hafalan: 30 }];
  const aturan = { Ulya: [{ min_capaian: 30, target: 30 }, { min_capaian: 10, target: 20 }, { min_capaian: 0, target: 10 }] };
  const t = statistikPerPeriode({ periods, recaps, santri, target, semester: 'Genap', aturan, isian });
  assert.equal(t.length, 1, 'periode tanpa rekap tidak tampil');
  const n = t[0];
  assert.equal(n.n, 3);
  assert.equal(n.hafalan_juz, 23.33);
  assert.equal(n.capaian_hafalan, 86.7, '(100 + 60 + 100) / 3');
  assert.equal(n.murojaah_juz, 15, '(10 + 5 + 30) / 3 juz');
  assert.equal(n.capaian_murojaah, 58.3, '(10/20 + 5/20 + 30/30) / 3');
  assert.equal(n.ziyadah, 5, 'ziyadah 0 ikut dihitung; santri khatam tidak ikut');
  assert.equal(n.kehadiran, 90);
  assert.equal(persenTerbaik(n, isian[0]), 33.3, '1 dari 3 santri lancar (bukan skor rata-rata)');
  const f = saringRekap(recaps, santri, { marhalah: 'all', kelas: '2A', halaqah: 'all', cari: '' });
  assert.deepEqual(f.map((x) => x.santri_id), [3]);
  const h = perbandinganHalaqah({ periode: periods[1], recaps, santri, target, semester: 'Genap', aturan, isian, namaHalaqah: new Map([[10, 'HUL010']]) });
  assert.equal(h[0].nama, 'HUL010');
  assert.equal(h[0].capaian_murojaah, 58.3);
  assert.deepEqual(labelPeriodeStat(periods).map((x) => x.pendek), ['Okt', 'Nov']);
});

test('sumber: halaman memakai fitur Paket 32', () => {
  assert.match(read('database/migrations/2026_12_29_01_paket32_ujian_isian.sql'), /h\.academic_year_id = v_per\.academic_year_id/);
  assert.match(read('lib/daftarMigrasi.ts'), /2026_12_29_01_paket32_ujian_isian\.sql/);
  const ref = read('components/ReferensiLembagaPanel.tsx');
  assert.match(ref, /ujian_bulanan: v/);
  assert.match(ref, /ujian_semester: v/);
  const nilai = read('pages/UjianRaport/PengaturanNilaiPage.tsx');
  assert.doesNotMatch(nilai, /Penguji Ujian/);
  assert.match(nilai, /Skala predikat/);
  assert.match(nilai, /Aturan nilai/);
  assert.match(read('pages/UjianRaport/UjianBulananPage.tsx'), /<SantriTanpaHalaqahUjian jenis="bulanan"/);
  assert.match(read('pages/UjianRaport/UjianSemesterPage.tsx'), /<SantriTanpaHalaqahUjian jenis="semester"/);
  const isian = read('components/evaluasi/IsianFormPanel.tsx');
  assert.match(isian, /Isian diarsipkan/);
  assert.match(isian, /Pulihkan/);
  assert.doesNotMatch(isian, /Jawaban yang sudah tersimpan tidak tampil lagi/);
  const setoran = read('pages/SetoranHarianPage.tsx');
  assert.match(setoran, /Filter lain/);
  assert.match(setoran, /lg:col-span-4/);
  assert.match(read('pages/Evaluasi/ProgresEvaluasiPage.tsx'), /<TabStatistik /);
  const stat = read('pages/Evaluasi/statistik/TabStatistik.tsx');
  for (const k of ['Grafik gabungan', 'Unduh grafik (PNG)', 'Perbandingan halaqah', 'Ziyadah per santri', 'Isian santri']) assert.ok(stat.includes(k), k);
  for (const f of ['pages/Laporan/mudir/BagianMudir.tsx', 'pages/Evaluasi/ProgresEvaluasiPage.tsx', 'pages/Pengaturan/telegram/TabRiwayat.tsx']) {
    assert.match(read(f), /<TabelUrut /, f);
  }
});
