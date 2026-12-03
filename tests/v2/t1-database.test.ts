/**
 * Tahap 1 · jenis halaqah per tahun ajaran & waktu halaqah dari satu sumber (tabel referensi lembaga).
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, expectError, ID, migrationFiles } from './helpers/db';

let db: PGlite;
const rows = async <T = any>(sql: string, params: any[] = []) => (await db.query<T>(sql, params)).rows;
const root = path.join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const TAHUN_BARU = 9002;

before(async () => {
  // Kondisi produksi sebelum Tahap 1: jenis tanpa tahun ajaran, kembar beda huruf/spasi, jenis kosong,
  // dan jenis yang sama dipakai halaqah dua tahun ajaran.
  db = await buildTestDb({ migrationFilter: (f) => f < '2026_12_04_01' });
  await db.exec(`
    insert into public.academic_years (id, organization_id, name, active_semester) values (${TAHUN_BARU}, '${ID.org}', '2027/2028', 'Ganjil')
      on conflict do nothing;
    insert into public.halaqah_types (organization_id, name, sort_order) values
      ('${ID.org}', 'reguler', 50), ('${ID.org}', 'Reguler ', 60), ('${ID.org}', 'Tahsin', 70), ('${ID.org}', 'Kosong', 80)
    on conflict do nothing;
    insert into public.halaqah (id, organization_id, nama, musammi_id, marhalah, jenis, waktu, academic_year_id) values
      (9290, '${ID.org}', 'Halaqah Lama', ${ID.musammiRow}, 'MTW', ' reguler', array['Isya'], ${ID.academicYear}),
      (9293, '${ID.org}', 'Halaqah Tahun Baru', ${ID.musammiRow}, 'MTW', 'Reguler', array['Shubuh'], ${TAHUN_BARU});`);
  for (const f of migrationFiles().filter((x) => x >= '2026_12_04_01')) {
    const sql = fs.readFileSync(path.join(root, 'database/migrations', f), 'utf8');
    await db.exec(sql);
    await db.exec(sql); // aman diulang
  }
});

test('migrasi: jenis per tahun ajaran, kembar disatukan, jenis tak terpakai dihapus', async () => {
  const jenis = await rows(`select name, academic_year_id::int as tahun from public.halaqah_types where organization_id = $1 order by tahun, name`, [ID.org]);
  assert.deepEqual(jenis.map((j) => `${j.tahun}:${j.name}`), [`${ID.academicYear}:Reguler`, `${TAHUN_BARU}:Reguler`].sort((a, b) => a.localeCompare(b)),
    '"Tahsin" & "Kosong" (tidak dipakai) dihapus; "Reguler" ada di tiap tahun ajaran secara terpisah');
  const h = await rows(`select h.id, h.jenis, t.name, t.academic_year_id::int as tahun, h.academic_year_id::int as h_tahun
    from public.halaqah h join public.halaqah_types t on t.id = h.halaqah_type_id order by h.id`);
  assert.equal(h.length, 3);
  for (const r of h) { assert.equal(r.jenis, r.name); assert.equal(r.tahun, r.h_tahun, 'jenis sesuai tahun ajaran halaqah'); }
  assert.equal(await one(db, `select count(*)::int from public.halaqah where halaqah_type_id is null and coalesce(btrim(jenis), '') <> ''`), 0);
});

test('halaqah baru: jenis diketik beda huruf → jenis tahun itu; jenis baru → dibuat di tahun ajaran halaqah', async () => {
  await db.exec(`insert into public.halaqah (id, organization_id, nama, musammi_id, marhalah, jenis, waktu, academic_year_id)
    values (9291, '${ID.org}', 'Halaqah Reguler 2', ${ID.musammiRow}, 'MTW', 'REGULER', array['shubuh', 'Shubuh'], ${ID.academicYear}),
           (9292, '${ID.org}', 'Halaqah Ujian', ${ID.musammiRow}, 'MTW', 'Ujian Semester', array['Dhuha'], ${TAHUN_BARU})`);
  const r = await rows(`select id, jenis, waktu from public.halaqah where id in (9291, 9292) order by id`);
  assert.equal(r[0].jenis, 'Reguler');
  assert.deepEqual(r[0].waktu, ['Shubuh'], 'waktu dicocokkan ke kode referensi, tanpa duplikat');
  assert.equal(await one(db, `select academic_year_id::int from public.halaqah_types where organization_id = $1 and name = 'Ujian Semester'`, [ID.org]), TAHUN_BARU);
  assert.equal(await one(db, `select count(*)::int from public.session_slots where organization_id = $1 and code = 'Dhuha'`, [ID.org]), 1,
    'waktu baru ikut masuk referensi waktu');
});

test('nama jenis unik per tahun ajaran (tanpa beda huruf), boleh sama di tahun lain', async () => {
  await expectError(db.query(`insert into public.halaqah_types (organization_id, academic_year_id, name) values ($1, $2, 'reguler')`, [ID.org, ID.academicYear]), /duplicate|unique/i);
  await db.query(`insert into public.halaqah_types (organization_id, academic_year_id, name) values ($1, $2, 'Tahfidz Intensif')`, [ID.org, ID.academicYear]);
});

test('ganti nama jenis → semua halaqahnya ikut, tahun ajaran lain tidak terpengaruh', async () => {
  await db.exec(`update public.halaqah_types set name = 'Reguler Pagi' where organization_id = '${ID.org}' and academic_year_id = ${ID.academicYear} and name = 'Reguler'`);
  assert.equal(await one(db, `select jenis from public.halaqah where id = 9291`), 'Reguler Pagi');
  assert.equal(await one(db, `select jenis from public.halaqah where id = 9293`), 'Reguler');
});

test('pindah tahun ajaran → halaqah memakai jenis di tahun barunya', async () => {
  await db.exec(`update public.halaqah set academic_year_id = ${TAHUN_BARU} where id = 9291`);
  const t = await rows(`select t.academic_year_id::int as tahun, t.name from public.halaqah h join public.halaqah_types t on t.id = h.halaqah_type_id where h.id = 9291`);
  assert.deepEqual([t[0].tahun, t[0].name], [TAHUN_BARU, 'Reguler Pagi']);
  await db.exec(`update public.halaqah set academic_year_id = ${ID.academicYear} where id = 9291`);
});

test('jenis yang dipakai tidak bisa dihapus; fitur gabung tidak ada lagi', async () => {
  const id = await one<string>(db, `select id from public.halaqah_types where organization_id = $1 and name = 'Ujian Semester'`, [ID.org]);
  await expectError(db.query(`delete from public.halaqah_types where id = $1`, [id]), /masih dipakai/);
  assert.equal(await one(db, `select count(*)::int from pg_proc where proname = 'rpc_gabung_jenis_halaqah'`), 0);
});

test('salin jenis dari tahun ajaran sebelumnya: hanya Admin', async () => {
  const TAHUN_3 = 9003;
  await db.exec(`insert into public.academic_years (id, organization_id, name, active_semester) values (${TAHUN_3}, '${ID.org}', '2028/2029', 'Ganjil') on conflict do nothing`);
  await as(db, ID.musammi, () => expectError(db.query(`select public.rpc_salin_jenis_halaqah(${TAHUN_3})`), /hanya Admin/));
  const n = await as(db, ID.admin, () => one<number>(db, `select public.rpc_salin_jenis_halaqah(${TAHUN_3})`));
  const nama = await rows(`select name from public.halaqah_types where academic_year_id = ${TAHUN_3} order by name`);
  assert.equal(n, nama.length);
  assert.deepEqual(nama.map((x) => x.name), ['Reguler', 'Reguler Pagi', 'Ujian Semester'], 'disalin dari tahun ajaran terakhir sebelumnya (2027/2028)');
});

test('santri boleh di dua halaqah berjenis beda; bentrok hanya bila waktunya sama', async () => {
  await db.exec(`insert into public.halaqah_student_memberships (organization_id, academic_year_id, halaqah_id, student_id, valid_from, status)
    values ('${ID.org}', ${ID.academicYear}, 9291, ${ID.santri1}, current_date, 'active') on conflict do nothing`);
  await db.exec(`update public.halaqah set waktu = array['Isya'] where id = 9291`);
  const bentrok = await as(db, ID.admin, () => rows(`select * from public.rpc_jadwal_bentrok($1) where jenis = 'santri'`, [ID.org]));
  assert.equal(bentrok.filter((b) => Number(b.orang_id) === ID.santri1).length, 0, 'Isya vs Shubuh/Ashar: tidak bentrok');
});

test('lembaga baru: nilai bawaan tetap jalan tanpa jenis halaqah tanpa tahun ajaran', async () => {
  await db.exec(`insert into public.organizations (id, name) values ('22222222-2222-2222-2222-222222222222', 'Lembaga Baru')`);
  assert.ok(await one<number>(db, `select count(*)::int from public.session_slots where organization_id = '22222222-2222-2222-2222-222222222222'`) > 0);
  assert.equal(await one(db, `select count(*)::int from public.halaqah_types where organization_id = '22222222-2222-2222-2222-222222222222'`), 0);
});
