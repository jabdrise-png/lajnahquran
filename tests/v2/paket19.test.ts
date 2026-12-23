/**
 * Paket 19 · Kelas Saya di lembaga hasil pindahan v1 (keadaan staging):
 *  tabel semesters tanpa tanggal, tanggal hanya di pengaturan SEMESTER_DATES_<id>, ada periode lama tanpa tahun ajaran.
 *  Dulu → "Belum ada rekap untuk kelas ini pada semester ini." walau rekap ada.
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, ID } from './helpers/db';
import { rentangSemester } from '../../lib/cakupanLaporan';
import { dataDariKelasSaya, keadaanKelas, type DataKelasSaya } from '../../lib/kelasSaya';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const KA = '55555555-5555-5555-5555-5555555555a9';
const P_OKT = '66666666-6666-6666-6666-666666666601';
const P_NOV = '66666666-6666-6666-6666-666666666602'; // periode lama tanpa tahun ajaran
const P_LAIN = '66666666-6666-6666-6666-666666666603'; // periode tanpa tahun di luar tahun ajaran
let db: PGlite;

before(async () => {
  db = await buildTestDb();
  await db.exec(`
    insert into public.master_kelas_relasi(id, organization_id, marhalah_id, nama_kelas) values ('${KA}', '${ID.org}', '${ID.marhalah}', '2A');
    insert into public.student_enrollments(organization_id, student_id, academic_year_id, kelas_id, marhalah_id, class_name, status)
      values ('${ID.org}', ${ID.santri1}, ${ID.academicYear}, '${KA}', '${ID.marhalah}', '2A', 'active'),
             ('${ID.org}', ${ID.santri2}, ${ID.academicYear}, '${KA}', '${ID.marhalah}', '2A', 'active');
    insert into public.wali_kelas(organization_id, nama, marhalah, kelas, academic_year_id, kelas_id, user_id)
      values ('${ID.org}', 'Ust. Wali 2A', 'Ulya', '2A', ${ID.academicYear}, '${KA}', '${ID.admin2}');
    insert into public.access_grants(user_id, organization_id, role, status) values ('${ID.admin2}', '${ID.org}', 'wali_kelas', 'active');
    -- keadaan data v1: semesters tanpa tanggal, tanggal hanya di pengaturan lama
    insert into public.semesters(organization_id, academic_year_id, name, is_active, status)
      values ('${ID.org}', ${ID.academicYear}, 'Ganjil', false, 'active'), ('${ID.org}', ${ID.academicYear}, 'Genap', false, 'active')
      on conflict (organization_id, academic_year_id, name) do update set start_date = null, end_date = null;
    update public.academic_years set start_date = null, ganjil_start_date = null, ganjil_end_date = null, genap_start_date = null, genap_end_date = null where id = ${ID.academicYear};
    insert into public.app_settings(organization_id, key, value)
      values ('${ID.org}', 'SEMESTER_DATES_${ID.academicYear}', '{"Ganjil":{"startDate":"2026-07-13","endDate":"2026-12-19"},"Genap":{"startDate":"2027-01-04","endDate":"2027-06-12"}}');
    insert into public.evaluation_periods(id, organization_id, academic_year_id, name, start_date, end_date)
      values ('${P_OKT}', '${ID.org}', ${ID.academicYear}, 'Oktober 2026', '2026-10-01', '2026-10-31'),
             ('${P_NOV}', '${ID.org}', null, 'November 2026', '2026-11-01', '2026-11-30'),
             ('${P_LAIN}', '${ID.org}', null, 'Maret 2025', '2025-03-01', '2025-03-31');
    insert into public.period_recaps(organization_id, period_id, santri_id, halaqah_id, ziyadah_pages, total_juz, sumber)
      values ('${ID.org}', '${P_OKT}', ${ID.santri1}, ${ID.halaqah}, 10, 3, 'rekap'),
             ('${ID.org}', '${P_NOV}', ${ID.santri1}, ${ID.halaqah}, 12, 3.5, 'rekap'),
             ('${ID.org}', '${P_LAIN}', ${ID.santri1}, ${ID.halaqah}, 9, 1, 'rekap');
  `);
});

test('keadaan v1 tereproduksi: tanggal dari tabel semesters saja kosong (penyebab layar "Belum ada rekap")', async () => {
  const baris = (await db.query<any>(`select academic_year_id, name, start_date, end_date from public.semesters where academic_year_id = $1`, [ID.academicYear])).rows;
  assert.equal(rentangSemester(baris, [], ID.academicYear, 'Ganjil').mulai, null);
});

test('tanggal_semester: tabel → pengaturan lama → kolom tahun ajaran', async () => {
  const t = await one<any>(db, `select to_jsonb(t) from public.tanggal_semester($1, $2, 'Ganjil') t`, [ID.org, ID.academicYear]);
  assert.deepEqual(t, { mulai: '2026-07-13', selesai: '2026-12-19' });
  await db.query(`update public.academic_years set genap_start_date = '2027-01-10', genap_end_date = '2027-06-01' where id = $1`, [ID.academicYear]);
  await db.query(`delete from public.app_settings where key = $1`, [`SEMESTER_DATES_${ID.academicYear}`]);
  assert.deepEqual(await one<any>(db, `select to_jsonb(t) from public.tanggal_semester($1, $2, 'Genap') t`, [ID.org, ID.academicYear]), { mulai: '2027-01-10', selesai: '2027-06-01' });
  await db.query(`update public.semesters set start_date = '2027-01-05', end_date = '2027-06-05' where academic_year_id = $1 and name = 'Genap'`, [ID.academicYear]);
  assert.deepEqual(await one<any>(db, `select to_jsonb(t) from public.tanggal_semester($1, $2, 'Genap') t`, [ID.org, ID.academicYear]), { mulai: '2027-01-05', selesai: '2027-06-05' });
  // kembalikan keadaan v1 untuk tes berikutnya
  await db.query(`update public.semesters set start_date = null, end_date = null where academic_year_id = $1`, [ID.academicYear]);
  await db.query(`update public.academic_years set genap_start_date = null, genap_end_date = null where id = $1`, [ID.academicYear]);
  await db.query(`insert into public.app_settings(organization_id, key, value) values ($1, $2, $3)`,
    [ID.org, `SEMESTER_DATES_${ID.academicYear}`, '{"Ganjil":{"startDate":"2026-07-13","endDate":"2026-12-19"},"Genap":{"startDate":"2027-01-04","endDate":"2027-06-12"}}']);
  // pengaturan rusak tidak membuat galat
  await db.query(`update public.app_settings set value = 'bukan json' where key = $1`, [`SEMESTER_DATES_${ID.academicYear}`]);
  assert.deepEqual(await one<any>(db, `select to_jsonb(t) from public.tanggal_semester($1, $2, 'Ganjil') t`, [ID.org, ID.academicYear]), { mulai: null, selesai: null });
  await db.query(`update public.app_settings set value = $2 where key = $1`, [`SEMESTER_DATES_${ID.academicYear}`, '{"Ganjil":{"startDate":"2026-07-13","endDate":"2026-12-19"},"Genap":{"startDate":"2027-01-04","endDate":"2027-06-12"}}']);
});

test('Kelas Saya (wali kelas sungguhan): semester bertanggal, periode lama ikut, rekap & santri tampil', async () => {
  const d = await as(db, ID.admin2, () => one<DataKelasSaya>(db, `select public.rpc_kelas_saya(null)`));
  assert.equal(d.wali?.kelas, '2A');
  const ganjil = d.semesters!.find((s) => s.name === 'Ganjil')!;
  assert.deepEqual([ganjil.start_date, ganjil.end_date], ['2026-07-13', '2026-12-19']);
  const ids = d.periode!.map((p) => p.id).sort();
  assert.deepEqual(ids, [P_OKT, P_NOV].sort(), 'periode tanpa tahun di dalam tahun ajaran ikut; yang di luar tidak');
  assert.deepEqual(d.recaps!.map((r) => r.period_id).sort(), [P_OKT, P_NOV].sort());

  const k = keadaanKelas(dataDariKelasSaya(d), '2026-12-13');
  assert.equal(k.semester, 'Ganjil');
  assert.equal(k.alasan, null);
  assert.ok(k.analisis);
  const ps = new Map(k.analisis!.perSantri.map((x) => [x.santri_id, x]));
  assert.ok(ps.get(ID.santri1)?.terekap, 'santri yang direkap');
  assert.equal(ps.get(ID.santri1)?.total_juz, 3.5);
  assert.ok(ps.has(ID.santri2), 'santri tanpa rekap tetap tampil (Belum direkap)');
  assert.equal(ps.get(ID.santri2)?.terekap, false);
  assert.deepEqual(k.tanpaHalaqah, []);
});

test('santri kelas yang belum masuk halaqah tetap tampil (bagian "Belum masuk halaqah")', async () => {
  await db.query(`update public.halaqah_student_memberships set status = 'ended', valid_to = '2026-01-01' where student_id = $1`, [ID.santri2]);
  await db.query(`delete from public.halaqah_student_memberships where student_id = $1`, [ID.santri2]);
  const d = await as(db, ID.admin2, () => one<DataKelasSaya>(db, `select public.rpc_kelas_saya(null)`));
  const k = keadaanKelas(dataDariKelasSaya(d), '2026-12-13');
  assert.ok(k.analisis);
  const semua = new Set([...k.analisis!.perSantri.map((x) => Number(x.santri_id)), ...k.tanpaHalaqah.map((x) => Number(x.id))]);
  assert.ok(semua.has(ID.santri1) && semua.has(ID.santri2), 'tidak ada santri kelas yang hilang dari layar');
  assert.match(read('pages/WaliKelas/KelasSayaPage.tsx'), /Belum masuk halaqah \(\{tanpaHalaqah\.length\}\)/);
});

test('pesan kosong menyebut sebab yang tepat', () => {
  const dasar = { wali: { id: 1, nama: 'W', kelas: '2A', marhalah: 'Ulya', kelas_id: KA }, tahun: { id: 1, name: 'T' } } as DataKelasSaya;
  assert.match(keadaanKelas(dataDariKelasSaya({ ...dasar, santri: [] })).alasan!.judul, /Belum ada santri/);
  const santri = [{ id: 1, nama: 'A', mulai: null, sampai: null }] as DataKelasSaya['santri'];
  assert.match(keadaanKelas(dataDariKelasSaya({ ...dasar, santri, semesters: [] })).alasan!.judul, /Tanggal semester belum diatur/);
  const semesters = [{ academic_year_id: 1, name: 'Ganjil', start_date: '2026-07-01', end_date: '2026-12-31' }] as DataKelasSaya['semesters'];
  assert.match(keadaanKelas(dataDariKelasSaya({ ...dasar, santri, semesters, periode: [] }), '2026-10-01').alasan!.judul, /Belum ada periode evaluasi di semester ganjil/i);
  const ui = read('pages/WaliKelas/KelasSayaPage.tsx');
  assert.doesNotMatch(ui, /Belum ada rekap untuk kelas ini pada semester ini/);
  assert.match(ui, /keadaanKelas\(/);
});

test('pindah kelas: awal riwayat pertama = awal Ganjil dari pengaturan lama (bukan H-1)', async () => {
  const KB = '55555555-5555-5555-5555-5555555555b9';
  await db.exec(`insert into public.master_kelas_relasi(id, organization_id, marhalah_id, nama_kelas) values ('${KB}', '${ID.org}', '${ID.marhalah}', '2B')`);
  await as(db, ID.admin, () => db.query(`select public.rpc_pindah_kelas($1::bigint, $2::uuid, $3::date, null, $4::bigint)`, [ID.santri2, KB, '2026-11-15', ID.academicYear]));
  const r = (await db.query<any>(`select class_name, berlaku_mulai::text m, berlaku_sampai::text s from public.riwayat_kelas_santri where student_id = $1 order by berlaku_mulai`, [ID.santri2])).rows;
  assert.deepEqual(r.map((x) => [x.class_name, x.m, x.s]), [['2A', '2026-07-13', '2026-11-14'], ['2B', '2026-11-15', null]]);
});

test('migrasi terdaftar; riwayat lama yang dimulai H-1 diperbaiki oleh migrasi', () => {
  assert.match(read('lib/daftarMigrasi.ts'), /2026_12_13_03_kelas_saya_tanggal_semester\.sql/);
  const sql = read('database/migrations/2026_12_13_03_kelas_saya_tanggal_semester.sql');
  assert.match(sql, /update public\.riwayat_kelas_santri r\s+set berlaku_mulai = public\.awal_tahun_ajaran/);
});

test('aktivasi undangan: status lama dikosongkan dan halaman dimuat ulang ke tujuan peran', () => {
  const src = read('pages/AcceptInvitePage.tsx');
  assert.match(src, /bersihkanCacheKonteks\(\);\s*if \(typeof window !== 'undefined' && window\.location\) window\.location\.replace\(tujuan\)/);
  assert.match(src, /activatedRole === 'wali_kelas' \? '\/app\/kelas-saya'/);
});
