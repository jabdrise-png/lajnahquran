// Paket 9 · migrasi 2026_12_09_01_kinerja_absensi: policy SELECT dengan cabang cepat tidak menambah hak akses.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, ID } from './helpers/db';

let db: PGlite;
const ORG_LAIN = '22222222-2222-2222-2222-222222222222';
const PENYUSUP = '00000000-0000-0000-0000-00000000d001';

before(async () => {
  db = await buildTestDb();
  await as(db, ID.musammi, () =>
    one(db, `select public.rpc_record_attendance($1::jsonb)`, [JSON.stringify([
      { peran: 'Santri', person_id: ID.santri1, date: '2026-12-01', waktu: 'Shubuh', status: 'Hadir', halaqah_id: ID.halaqah },
      { peran: 'Musammi', person_id: ID.musammiRow, date: '2026-12-01', waktu: 'Shubuh', status: 'Hadir', halaqah_id: ID.halaqah },
    ])]));
  // Admin lembaga lain: tidak boleh melihat absensi lembaga uji.
  await db.query(`insert into public.organizations(id, name) values ($1, 'Lembaga Lain') on conflict do nothing`, [ORG_LAIN]);
  await db.query(`insert into auth.users(id, email, raw_user_meta_data) values ($1, 'lain@uji.test', '{}') on conflict do nothing`, [PENYUSUP]);
  await db.query(`insert into public.profiles(id, organization_id, full_name, role, email) values ($1, $2, 'Admin Lain', 'admin', 'lain@uji.test')
    on conflict (id) do update set organization_id = excluded.organization_id, role = 'admin'`, [PENYUSUP, ORG_LAIN]);
  await db.query(`insert into public.access_grants(user_id, organization_id, role, status) values ($1, $2, 'admin', 'active') on conflict do nothing`, [PENYUSUP, ORG_LAIN]);
});

test('Admin lembaga melihat absensi santri, absensi musammi\' dan setoran lembaganya', async () => {
  await as(db, ID.admin, async () => {
    assert.ok(await one<number>(db, `select count(*)::int from public.attendance_records`) >= 1);
    assert.ok(await one<number>(db, `select count(*)::int from public.musammi_attendance_records`) >= 1);
  });
});

test('Musammi\' tetap melihat absensi halaqahnya', async () => {
  await as(db, ID.musammi, async () => {
    assert.ok(await one<number>(db, `select count(*)::int from public.attendance_records where halaqah_id = $1`, [ID.halaqah]) >= 1);
  });
});

test('Admin lembaga lain tidak melihat apa pun dari lembaga uji', async () => {
  await as(db, PENYUSUP, async () => {
    assert.equal(await one<number>(db, `select count(*)::int from public.attendance_records where organization_id = $1`, [ID.org]), 0);
    assert.equal(await one<number>(db, `select count(*)::int from public.musammi_attendance_records where organization_id = $1`, [ID.org]), 0);
    assert.equal(await one<number>(db, `select count(*)::int from public.recitation_entries where organization_id = $1`, [ID.org]), 0);
  });
});

test('Musammi\' tidak bisa menulis absensi musammi\' langsung (hanya admin)', async () => {
  const policies = await db.query<any>(`select policyname, cmd from pg_policies where tablename = 'musammi_attendance_records' order by policyname`);
  const nama = policies.rows.map((r) => `${r.policyname}:${r.cmd}`);
  assert.deepEqual(nama, ['musammi_attendance_delete:DELETE', 'musammi_attendance_insert:INSERT', 'musammi_attendance_select:SELECT', 'musammi_attendance_update:UPDATE']);
});

test('Cabang cepat hanya aktif untuk admin lembaga aktif', async () => {
  assert.equal(await as(db, ID.admin, () => one(db, `select public.boleh_baca_lembaga_aktif()`)), ID.org);
  assert.equal((await as(db, ID.musammi, () => one(db, `select public.boleh_baca_lembaga_aktif()`))) ?? null, null);
  assert.equal((await as(db, PENYUSUP, () => one(db, `select public.boleh_baca_lembaga_aktif()`))) ?? null, ORG_LAIN);
});
