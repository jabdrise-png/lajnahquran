/**
 * Tahap 2 · santri non-aktif otomatis keluar dari keanggotaan halaqah dan tidak ikut jadwal bentrok.
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, ID, migrationFiles } from './helpers/db';

let db: PGlite;
const rows = async <T = any>(sql: string, params: any[] = []) => (await db.query<T>(sql, params)).rows;
const root = path.join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');

before(async () => {
  db = await buildTestDb({ migrationFilter: (f) => f < '2026_12_04_02' });
  // Kondisi lama: santri sudah non-aktif tetapi keanggotaannya masih berjalan.
  await db.exec(`insert into public.halaqah_student_memberships (organization_id, academic_year_id, halaqah_id, student_id, valid_from, status)
    values ('${ID.org}', ${ID.academicYear}, ${ID.halaqah}, ${ID.santri1}, current_date - 10, 'active') on conflict do nothing`);
  await db.exec(`update public.santri set status = 'non-aktif' where id = ${ID.santri1}`);
  for (const f of migrationFiles().filter((x) => x >= '2026_12_04_02')) {
    const sql = fs.readFileSync(path.join(root, 'database/migrations', f), 'utf8');
    await db.exec(sql);
    await db.exec(sql); // aman diulang
  }
});

test('pembersihan satu kali: keanggotaan santri non-aktif ditutup', async () => {
  const r = await rows(`select status from public.halaqah_student_memberships where student_id = ${ID.santri1} and halaqah_id = ${ID.halaqah}`);
  assert.ok(r.length > 0);
  assert.ok(r.every((x) => x.status === 'removed'));
});

test('mengubah santri menjadi non-aktif menutup keanggotaan yang berjalan, riwayat tetap ada', async () => {
  await db.exec(`update public.santri set status = 'active' where id = ${ID.santri1}`);
  await db.exec(`insert into public.halaqah_student_memberships (organization_id, academic_year_id, halaqah_id, student_id, valid_from, status)
    values ('${ID.org}', ${ID.academicYear}, ${ID.halaqah}, ${ID.santri1}, current_date, 'active')`);
  await db.exec(`update public.santri set status = 'non-aktif' where id = ${ID.santri1}`);
  const aktif = await rows(`select 1 from public.halaqah_student_memberships where student_id = ${ID.santri1} and status = 'active'`);
  assert.equal(aktif.length, 0);
  const total = await rows(`select 1 from public.halaqah_student_memberships where student_id = ${ID.santri1}`);
  assert.ok(total.length >= 1, 'riwayat tidak dihapus');
});

test('rpc_jadwal_bentrok berjalan dan tidak memuat santri non-aktif', async () => {
  const b = await as(db, ID.admin, () => rows(`select * from public.rpc_jadwal_bentrok($1) where jenis = 'santri'`, [ID.org]));
  assert.equal(b.filter((x) => Number(x.orang_id) === ID.santri1).length, 0);
});
