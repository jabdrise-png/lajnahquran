/** Paket 24 (2026_12_23_03): materi Ujian Bulanan tanpa nilai + pemulihan dari v1; navbar "Lainnya". */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, expectError, ID } from './helpers/db';

let db: PGlite;
let periode: string;
const rows = async <T = any>(sql: string, p: any[] = []) => (await db.query<T>(sql, p)).rows;

before(async () => {
  db = await buildTestDb();
  periode = await as(db, ID.admin, () => one(db, `insert into public.monthly_exam_periods(organization_id, academic_year_id, semester, ke, label)
    values ($1, ${ID.academicYear}, 'Ganjil', 1, 'Desember') returning id`, [ID.org]));
});

test('materi disimpan tanpa nilai, bisa diubah, dan dihapus bila dikosongkan', async () => {
  const n = await as(db, ID.admin, () => one(db, `select public.rpc_simpan_materi_bulanan($1, $2::jsonb)`,
    [periode, JSON.stringify([{ santri_id: ID.santri1, materi: ' 30 ' }, { santri_id: ID.santri2, materi: 'Juz 29' }])]));
  assert.equal(n, 2);
  assert.deepEqual(await rows(`select santri_id::int s, materi_juz m, sumber from public.monthly_exam_materi where period_id = $1 order by santri_id`, [periode]),
    [{ s: ID.santri1, m: '30', sumber: 'aplikasi' }, { s: ID.santri2, m: 'Juz 29', sumber: 'aplikasi' }]);
  await as(db, ID.admin, () => db.query(`select public.rpc_simpan_materi_bulanan($1, $2::jsonb)`, [periode, JSON.stringify([{ santri_id: ID.santri1, materi: '28' }])]));
  assert.equal(await one(db, `select materi_juz from public.monthly_exam_materi where period_id = $1 and santri_id = $2`, [periode, ID.santri1]), '28');
  await as(db, ID.admin, () => db.query(`select public.rpc_simpan_materi_bulanan($1, $2::jsonb)`, [periode, JSON.stringify([{ santri_id: ID.santri2, materi: '' }])]));
  assert.equal(await one(db, `select count(*)::int from public.monthly_exam_materi where period_id = $1 and santri_id = $2`, [periode, ID.santri2]), 0);
});

test('tulis hanya lewat RPC; tanpa login ditolak; santri lembaga lain ditolak; anggota lembaga bisa membaca', async () => {
  await expectError(db.query(`select public.rpc_simpan_materi_bulanan($1, '[]'::jsonb)`, [periode]), /Unauthorized/);
  await as(db, ID.admin, () => expectError(db.query(`insert into public.monthly_exam_materi(organization_id, period_id, santri_id, materi_juz) values ($1, $2, $3, 'x')`,
    [ID.org, periode, ID.santri1]), /permission denied/));
  await as(db, ID.admin, () => expectError(db.query(`select public.rpc_simpan_materi_bulanan($1, $2::jsonb)`, [periode, JSON.stringify([{ santri_id: 987654, materi: '1' }])]), /Santri tidak ditemukan/));
  const dibaca = await as(db, ID.musammi, () => rows(`select materi_juz from public.monthly_exam_materi where period_id = $1`, [periode]));
  assert.ok(dibaca.length >= 1);
});

test('pemulihan v1: materi tanpa nilai ikut terbawa (periode dibuat bila perlu), yang bernilai dilewati, aman diulang', async () => {
  const legacy = `
    insert into public.ujian_bulanan(organization_id, santri_id, periode, materi_juz, nilai, academic_year_id, semester) values
      ('${ID.org}', ${ID.santri1}, 'ub_a', '30', 90, ${ID.academicYear}, 'Ganjil'),
      ('${ID.org}', ${ID.santri2}, 'ub_a', '29', null, ${ID.academicYear}, 'Ganjil'),
      ('${ID.org}', ${ID.santri2}, 'ub_b', '  ', null, ${ID.academicYear}, 'Ganjil'),
      ('${ID.org}', ${ID.santri1}, 'ub_c', 'Juz 1', null, ${ID.academicYear}, 'Genap');
  `;
  const ldb = await buildTestDb({ beforeMigrations: legacy });
  const q = async (sql: string) => (await ldb.query<any>(sql)).rows;
  const isi = await q(`select p.legacy_key k, p.semester sem, m.santri_id::int s, m.materi_juz m, m.sumber from public.monthly_exam_materi m
    join public.monthly_exam_periods p on p.id = m.period_id order by p.legacy_key`);
  assert.deepEqual(isi, [
    { k: 'ub_a', sem: 'Ganjil', s: ID.santri2, m: '29', sumber: 'migrasi' },
    { k: 'ub_c', sem: 'Genap', s: ID.santri1, m: 'Juz 1', sumber: 'migrasi' },
  ]);
  const ulang = (await ldb.query<any>(`select public.fn_pulihkan_materi_bulanan_lama() v`)).rows[0].v;
  assert.equal(ulang.materi, 0);
});

test('migrasi terdaftar; halaman Ujian Bulanan memuat & menyimpan materi; navbar "Lainnya"', () => {
  assert.match(fs.readFileSync('lib/daftarMigrasi.ts', 'utf8'), /2026_12_23_03_materi_ujian_bulanan\.sql/);
  assert.match(fs.readFileSync('database/migrations/README.md', 'utf8'), /2026_12_23_03_materi_ujian_bulanan\.sql/);
  const ub = fs.readFileSync('pages/UjianRaport/UjianBulananPage.tsx', 'utf8');
  assert.match(ub, /from\('monthly_exam_materi'\)/);
  assert.match(ub, /rpc\('rpc_simpan_materi_bulanan'/);
  assert.match(ub, /materiTersimpan\.get\(Number\(s\.id\)\)/);
  const lp = fs.readFileSync('pages/LandingPage.tsx', 'utf8');
  assert.match(lp, /halamanTambahan\.length > 1/);
  assert.match(lp, /"Lainnya"/);
  assert.match(lp, /flex-nowrap/);
  assert.doesNotMatch(lp, /hidden flex-1 flex-wrap justify-center/);
});
