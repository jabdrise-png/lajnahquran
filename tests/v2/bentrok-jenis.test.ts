/** Jadwal bentrok: santri hanya bentrok di halaqah SAMA jenis; musammi' tetap tanpa melihat jenis. */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, ID } from './helpers/db';
import { kunciJenisHalaqah } from '../../lib/referensiHalaqah';

let db: PGlite;
before(async () => { db = await buildTestDb(); });

const halaqah = (id: number, jenis: string, musammi: number | null) =>
  db.query(`insert into public.halaqah(id, organization_id, nama, musammi_id, marhalah, jenis, waktu, academic_year_id)
            values ($1, $2, $3, $4, 'X', $5, array['Isya'], $6)`, [id, ID.org, `H-${id}`, musammi, jenis, ID.academicYear]);
const anggota = (h: number, santri: number) =>
  db.query(`insert into public.halaqah_student_memberships(organization_id, academic_year_id, halaqah_id, student_id, valid_from)
            values ($1, $2, $3, $4, current_date)`, [ID.org, ID.academicYear, h, santri]);
const bentrok = () => as(db, ID.admin, () =>
  db.query<any>(`select jenis, orang_id::int id, halaqah_ids from public.rpc_jadwal_bentrok($1) where waktu = 'Isya' order by jenis`, [ID.org])
).then((r) => r.rows);

test('beda jenis di waktu yang sama: santri tidak bentrok', async () => {
  await halaqah(9501, 'Tahfidz', null);
  await halaqah(9502, 'Tahsin', null);
  await anggota(9501, ID.santri1);
  await anggota(9502, ID.santri1);
  assert.deepEqual(await bentrok(), []);
});

test('sama jenis (beda huruf besar/spasi): santri bentrok', async () => {
  await halaqah(9503, '  tahfidz ', null);
  await anggota(9503, ID.santri1);
  const r = await bentrok();
  assert.equal(r.length, 1);
  assert.equal(r[0].jenis, 'santri');
  assert.deepEqual(r[0].halaqah_ids.map(Number).sort(), [9501, 9503]);
});

test("musammi' di dua halaqah beda jenis tetap bentrok", async () => {
  await halaqah(9504, 'Tahfidz', ID.musammiRow);
  await halaqah(9505, 'Tahsin', ID.musammiRow);
  const r = (await bentrok()).filter((x: any) => x.jenis === 'musammi');
  assert.equal(r.length, 1);
});

test('kunci jenis di layar sama dengan server', () => {
  assert.equal(kunciJenisHalaqah({ jenis: '  Tahfidz ' }), kunciJenisHalaqah({ jenis: 'tahfidz' }));
  assert.notEqual(kunciJenisHalaqah({ jenis: 'Tahfidz' }), kunciJenisHalaqah({ jenis: 'Tahsin' }));
});

import { pesanErrorRamah } from '../../lib/ramahkanError';
test('pesan "fitur belum aktif" menyebut fungsi yang hilang', () => {
  assert.match(pesanErrorRamah({ message: 'function digest(bytea, unknown) does not exist', code: '42883' }), /fungsi digest tidak ditemukan/);
  assert.match(pesanErrorRamah({ message: 'Could not find the function public.rpc_x(p_a) in the schema cache', code: 'PGRST202' }), /fungsi rpc_x tidak ditemukan/);
});
