/**
 * Paket 7 (2026_12_08_01): Superadmin menghapus lembaga kosong; lembaga berisi data ditolak.
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, expectError, ID } from './helpers/db';

let db: PGlite;
before(async () => { db = await buildTestDb(); });

test('lembaga kosong terhapus beserta rujukannya; profil dilepas; tercatat di audit', async () => {
  const org = await one<string>(db, `insert into public.organizations (name) values ('Ma''had Baru') returning id`);
  await db.query(`insert into public.app_settings (organization_id, key, value) values ($1, 'X', 'y')`, [org]);
  await db.query(`update public.profiles set organization_id = $1 where id = $2`, [org, ID.musammi]);
  const r = await as(db, ID.superadmin, () => db.query<any>(`select public.rpc_hapus_lembaga_kosong($1::uuid, 'sisa uji coba') as h`, [org]));
  assert.equal(r.rows[0].h.nama, "Ma'had Baru");
  assert.equal(await one<number>(db, `select count(*)::int n from public.organizations where id = $1`, [org]), 0);
  assert.equal(await one<number>(db, `select count(*)::int n from public.app_settings where organization_id = $1`, [org]), 0);
  assert.equal((await one<string | null>(db, `select organization_id from public.profiles where id = $1`, [ID.musammi])) ?? null, null);
  assert.equal(await one<string>(db, `select reason from public.audit_logs where action = 'tenant.deleted' order by created_at desc limit 1`), 'sisa uji coba');
  // kembalikan profil uji
  await db.query(`update public.profiles set organization_id = $1 where id = $2`, [ID.org, ID.musammi]);
});

test('lembaga berisi data ditolak; Admin tidak boleh menghapus', async () => {
  await as(db, ID.superadmin, () => expectError(db.query(`select public.rpc_hapus_lembaga_kosong($1::uuid, null)`, [ID.org]), /tidak kosong/));
  assert.equal(await one<number>(db, `select count(*)::int n from public.organizations where id = $1`, [ID.org]), 1);
  await as(db, ID.admin, () => expectError(db.query(`select public.rpc_hapus_lembaga_kosong($1::uuid, null)`, [ID.org]), /Superadmin/));
});
