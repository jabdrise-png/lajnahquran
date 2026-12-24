/** Paket 25 (2026_12_23_04): materi Ujian Semester tanpa nilai + pemulihan dari v1; khoto kosong ≠ 0. */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, expectError, ID } from './helpers/db';

let db: PGlite;
const rows = async <T = any>(sql: string, p: any[] = []) => (await db.query<T>(sql, p)).rows;

before(async () => { db = await buildTestDb(); });

test('materi semester disimpan tanpa nilai, bisa diubah, dan dihapus bila dikosongkan', async () => {
  const n = await as(db, ID.admin, () => one(db, `select public.rpc_simpan_materi_semester($1, 'Ganjil', $2::jsonb)`,
    [ID.academicYear, JSON.stringify([{ santri_id: ID.santri1, materi: ' 1-5 ' }, { santri_id: ID.santri2, materi: '30' }])]));
  assert.equal(n, 2);
  assert.deepEqual(await rows(`select santri_id::int s, materi_juz m, sumber from public.semester_exam_materi where academic_year_id = $1 and semester = 'Ganjil' order by santri_id`, [ID.academicYear]),
    [{ s: ID.santri1, m: '1-5', sumber: 'aplikasi' }, { s: ID.santri2, m: '30', sumber: 'aplikasi' }]);
  await as(db, ID.admin, () => db.query(`select public.rpc_simpan_materi_semester($1, 'Ganjil', $2::jsonb)`, [ID.academicYear, JSON.stringify([{ santri_id: ID.santri1, materi: '1-3' }])]));
  assert.equal(await one(db, `select materi_juz from public.semester_exam_materi where academic_year_id = $1 and semester = 'Ganjil' and santri_id = $2`, [ID.academicYear, ID.santri1]), '1-3');
  // Semester lain terpisah
  await as(db, ID.admin, () => db.query(`select public.rpc_simpan_materi_semester($1, 'Genap', $2::jsonb)`, [ID.academicYear, JSON.stringify([{ santri_id: ID.santri1, materi: '6' }])]));
  assert.equal(await one(db, `select count(*)::int from public.semester_exam_materi where santri_id = $1`, [ID.santri1]), 2);
  await as(db, ID.admin, () => db.query(`select public.rpc_simpan_materi_semester($1, 'Ganjil', $2::jsonb)`, [ID.academicYear, JSON.stringify([{ santri_id: ID.santri2, materi: '' }])]));
  assert.equal(await one(db, `select count(*)::int from public.semester_exam_materi where santri_id = $1`, [ID.santri2]), 0);
});

test('tulis hanya lewat RPC; tanpa login ditolak; santri lembaga lain ditolak; semester tak valid ditolak', async () => {
  await expectError(db.query(`select public.rpc_simpan_materi_semester($1, 'Ganjil', '[]'::jsonb)`, [ID.academicYear]), /Unauthorized/);
  await as(db, ID.admin, () => expectError(db.query(`insert into public.semester_exam_materi(organization_id, academic_year_id, semester, santri_id, materi_juz) values ($1, $2, 'Ganjil', $3, 'x')`,
    [ID.org, ID.academicYear, ID.santri1]), /permission denied/));
  await as(db, ID.admin, () => expectError(db.query(`select public.rpc_simpan_materi_semester($1, 'Ganjil', $2::jsonb)`, [ID.academicYear, JSON.stringify([{ santri_id: 987654, materi: '1' }])]), /Santri tidak ditemukan/));
  await as(db, ID.admin, () => expectError(db.query(`select public.rpc_simpan_materi_semester($1, 'Pekan', '[]'::jsonb)`, [ID.academicYear]), /Semester tidak valid/));
  const dibaca = await as(db, ID.musammi, () => rows(`select materi_juz from public.semester_exam_materi`));
  assert.ok(dibaca.length >= 1);
});

test('pemulihan v1: materi tanpa nilai terbawa, yang bernilai/kosong dilewati, aman diulang', async () => {
  const legacy = `
    insert into public.ujian_semester(id, organization_id, santri_id, academic_year_id, semester, materi_juz, nilai_akhir) values
      (1, '${ID.org}', ${ID.santri1}, ${ID.academicYear}, 'Ganjil', '1-5', 88),
      (2, '${ID.org}', ${ID.santri2}, ${ID.academicYear}, 'Ganjil', '29-30', null),
      (3, '${ID.org}', ${ID.santri1}, ${ID.academicYear}, 'Genap', '  ', null),
      (4, '${ID.org}', ${ID.santri1}, ${ID.academicYear}, 'genap', 'Juz 6', null);
  `;
  const ldb = await buildTestDb({ beforeMigrations: legacy });
  const q = async (sql: string) => (await ldb.query<any>(sql)).rows;
  assert.deepEqual(await q(`select semester sem, santri_id::int s, materi_juz m, sumber from public.semester_exam_materi order by semester`), [
    { sem: 'Ganjil', s: ID.santri2, m: '29-30', sumber: 'migrasi' },
    { sem: 'Genap', s: ID.santri1, m: 'Juz 6', sumber: 'migrasi' },
  ]);
  const ulang = (await ldb.query<any>(`select public.fn_pulihkan_materi_semester_lama() v`)).rows[0].v;
  assert.equal(ulang.materi, 0);
});

test('migrasi terdaftar; halaman Ujian Semester memuat & menyimpan materi; khoto kosong tidak dianggap 0', () => {
  assert.match(fs.readFileSync('lib/daftarMigrasi.ts', 'utf8'), /2026_12_23_04_materi_ujian_semester\.sql/);
  assert.match(fs.readFileSync('database/migrations/README.md', 'utf8'), /2026_12_23_04_materi_ujian_semester\.sql/);
  const us = fs.readFileSync('pages/UjianRaport/UjianSemesterPage.tsx', 'utf8');
  assert.match(us, /from\('semester_exam_materi'\)/);
  assert.match(us, /rpc\('rpc_simpan_materi_semester'/);
  assert.match(us, /Simpan materi saja/);
  assert.match(us, /belumIsi\.length/);
  assert.match(us, /belum dinilai/);
  assert.doesNotMatch(us, /placeholder="0"/);
});
