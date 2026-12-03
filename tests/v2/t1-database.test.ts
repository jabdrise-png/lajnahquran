/**
 * Tahap 1 · jenis & waktu halaqah dari satu sumber (tabel referensi lembaga).
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, expectError, ID } from './helpers/db';

let db: PGlite;
const rows = async <T = any>(sql: string, params: any[] = []) => (await db.query<T>(sql, params)).rows;

before(async () => {
  // Kondisi produksi: jenis kembar beda huruf besar/kecil & spasi sebelum migrasi Tahap 1
  db = await buildTestDb({
    migrationFilter: (f) => f < '2026_12_04_01',
  });
  await db.exec(`
    insert into public.halaqah_types (organization_id, name, sort_order) values
      ('${ID.org}', 'reguler', 50), ('${ID.org}', 'Reguler ', 60), ('${ID.org}', 'Tahsin', 70)
    on conflict do nothing;
    insert into public.halaqah (id, organization_id, nama, musammi_id, marhalah, jenis, waktu, academic_year_id)
    values (9290, '${ID.org}', 'Halaqah Lama', ${ID.musammiRow}, 'MTW', ' reguler', array['Isya'], ${ID.academicYear});`);
  const { migrationFiles } = await import('./helpers/db');
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const root = path.join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
  for (const f of migrationFiles().filter((x) => x >= '2026_12_04_01')) {
    const sql = fs.readFileSync(path.join(root, 'database/migrations', f), 'utf8');
    await db.exec(sql);
    await db.exec(sql); // aman diulang
  }
});

test('migrasi: jenis kembar digabung dan setiap halaqah menunjuk ID jenis', async () => {
  const jenis = await rows(`select name from public.halaqah_types where organization_id = $1 and lower(name) = 'reguler'`, [ID.org]);
  assert.equal(jenis.length, 1);
  const h = await rows(`select h.id, h.jenis, t.name from public.halaqah h join public.halaqah_types t on t.id = h.halaqah_type_id
    where h.id in ($1, 9290) order by h.id`, [ID.halaqah]);
  assert.equal(h.length, 2);
  for (const r of h) assert.equal(r.jenis, r.name);
  assert.equal(h[0].jenis, h[1].jenis, 'Reguler dan " reguler" jadi satu jenis');
  assert.equal(await one(db, `select count(*)::int from public.halaqah where organization_id = $1 and halaqah_type_id is null`, [ID.org]), 0);
});

test('halaqah baru: jenis diketik beda huruf → memakai jenis yang ada; jenis baru → dibuat di referensi', async () => {
  await db.exec(`insert into public.halaqah (id, organization_id, nama, musammi_id, marhalah, jenis, waktu, academic_year_id)
    values (9291, '${ID.org}', 'Halaqah Tahsin', ${ID.musammiRow}, 'MTW', 'TAHSIN', array['shubuh', 'Shubuh'], ${ID.academicYear}),
           (9292, '${ID.org}', 'Halaqah Ujian', ${ID.musammiRow}, 'MTW', 'Ujian Semester', array['Dhuha'], ${ID.academicYear})`);
  const r = await rows(`select id, jenis, waktu from public.halaqah where id in (9291, 9292) order by id`);
  assert.equal(r[0].jenis, 'Tahsin');
  assert.deepEqual(r[0].waktu, ['Shubuh'], 'waktu dicocokkan ke kode referensi, tanpa duplikat');
  assert.equal(r[1].jenis, 'Ujian Semester');
  assert.equal(await one(db, `select count(*)::int from public.halaqah_types where organization_id = $1 and name = 'Ujian Semester'`, [ID.org]), 1);
  assert.equal(await one(db, `select count(*)::int from public.session_slots where organization_id = $1 and code = 'Dhuha'`, [ID.org]), 1,
    'waktu baru ikut masuk referensi waktu');
});

test('ganti nama jenis di referensi → semua halaqah ikut', async () => {
  await db.exec(`update public.halaqah_types set name = 'Tahsin Pagi' where organization_id = '${ID.org}' and name = 'Tahsin'`);
  assert.equal(await one(db, `select jenis from public.halaqah where id = 9291`), 'Tahsin Pagi');
});

test('jenis yang dipakai tidak bisa dihapus; gabung jenis hanya Admin dan memindahkan halaqah', async () => {
  const idDari = await one<string>(db, `select id from public.halaqah_types where organization_id = $1 and name = 'Ujian Semester'`, [ID.org]);
  const idKe = await one<string>(db, `select id from public.halaqah_types where organization_id = $1 and name = 'Tahsin Pagi'`, [ID.org]);
  await expectError(db.query(`delete from public.halaqah_types where id = $1`, [idDari]), /masih dipakai/);
  await as(db, ID.musammi, () => expectError(db.query(`select public.rpc_gabung_jenis_halaqah($1, $2)`, [idDari, idKe]), /hanya Admin/));
  await as(db, ID.admin, () => expectError(db.query(`select public.rpc_gabung_jenis_halaqah($1, $1)`, [idDari]), /berbeda/));
  const hasil = await as(db, ID.admin, () => one<any>(db, `select public.rpc_gabung_jenis_halaqah($1, $2)`, [idDari, idKe]));
  assert.equal(hasil.halaqah_dipindah, 1);
  assert.equal(await one(db, `select jenis from public.halaqah where id = 9292`), 'Tahsin Pagi');
  assert.equal(await one(db, `select count(*)::int from public.halaqah_types where id = $1`, [idDari]), 0);
  assert.equal(await one(db, `select count(*)::int from public.audit_logs where action = 'jenis_halaqah.gabung'`), 1);
});

test('nama jenis unik tanpa membedakan huruf besar/kecil', async () => {
  await expectError(db.query(`insert into public.halaqah_types (organization_id, name) values ($1, 'tahsin pagi')`, [ID.org]), /unik|duplicate|unique/i);
});

test('santri boleh di dua halaqah berjenis beda; bentrok hanya bila waktunya sama', async () => {
  await db.exec(`insert into public.halaqah_student_memberships (organization_id, academic_year_id, halaqah_id, student_id, valid_from, status)
    values ('${ID.org}', ${ID.academicYear}, 9292, ${ID.santri1}, current_date, 'active') on conflict do nothing`);
  const bentrok = await as(db, ID.admin, () => rows(`select * from public.rpc_jadwal_bentrok($1) where jenis = 'santri'`, [ID.org]));
  assert.equal(bentrok.filter((b) => Number(b.orang_id) === ID.santri1).length, 0, 'Dhuha vs Shubuh/Ashar: tidak bentrok');
});
