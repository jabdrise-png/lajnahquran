/** Jadwal bentrok: santri & musammi' hanya bentrok di halaqah SAMA jenis (2026_12_07_01). */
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

test("musammi' di dua halaqah beda jenis tidak bentrok; sama jenis bentrok", async () => {
  await halaqah(9504, 'Tahfidz', ID.musammiRow);
  await halaqah(9505, 'Tahsin', ID.musammiRow);
  assert.equal((await bentrok()).filter((x: any) => x.jenis === 'musammi').length, 0);
  await halaqah(9506, 'tahfidz', ID.musammiRow);
  const r = (await bentrok()).filter((x: any) => x.jenis === 'musammi');
  assert.equal(r.length, 1);
  assert.deepEqual(r[0].halaqah_ids.map(Number).sort(), [9504, 9506]);
});

test('santri di halaqah utama & ujian: halaqah utama yang dipakai, walau ujian ditambahkan belakangan', async () => {
  const tipe = async (nama: string) => (await db.query<any>(
    `insert into public.halaqah_types(organization_id, name, academic_year_id) values ($1, $2, $3)
     on conflict do nothing returning id, is_utama`, [ID.org, nama, ID.academicYear])).rows[0];
  const utama = await tipe('Halaqah Utama Uji');
  const ujian = await tipe('Halaqah Ujian Uji');
  assert.equal(utama.is_utama, true);
  // Jenis baru bernama "ujian" diatur Admin sebagai bukan utama
  await db.query(`update public.halaqah_types set is_utama = false where id = $1`, [ujian.id]);
  await db.query(`insert into public.halaqah(id, organization_id, nama, marhalah, jenis, halaqah_type_id, waktu, academic_year_id)
                  values (9601, $1, 'HUL-U', 'X', 'Halaqah Utama Uji', $2, array['Ashar'], $4),
                         (9602, $1, 'HUB-U', 'X', 'Halaqah Ujian Uji', $3, array['Ashar'], $4)`, [ID.org, utama.id, ujian.id, ID.academicYear]);
  await db.query(`insert into public.halaqah_student_memberships(organization_id, academic_year_id, halaqah_id, student_id, valid_from, created_at)
                  values ($1, $2, 9601, $3, current_date - 10, now() - interval '1 day'), ($1, $2, 9602, $3, current_date, now())`,
    [ID.org, ID.academicYear, ID.santri2]);
  const h = await db.query<any>(`select public.fn_halaqah_santri_pada($1, $2, current_date) as h`, [ID.org, ID.santri2]);
  assert.equal(Number(h.rows[0].h), 9601);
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
