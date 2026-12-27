/**
 * Posisi hafalan dua ujung: sisi ditetapkan server, belakang = satu surat per setoran,
 * posisi dari seluruh setoran per sisi. Diuji di PostgreSQL memori (PGlite).
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTestDb, as, expectError, ID } from './helpers/db';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');

let db: PGlite;

const submit = (santri: number, date: string, s1: number, a1: number, s2: number, a2: number) =>
  db.query<any>(
    `select public.rpc_submit_recitation_entry(p_santri_id => $1, p_halaqah_id => $7, p_recitation_date => $2::date,
       p_session_slot => 'Shubuh', p_kind => 'ziyadah', p_surah_start_no => $3, p_ayah_start => $4, p_surah_end_no => $5, p_ayah_end => $6,
       p_calculated_pages => 0, p_minor_mistakes => 0, p_major_mistakes => 0, p_predicate => null) as r`,
    [santri, date, s1, a1, s2, a2, ID.halaqah]
  ).then((r) => r.rows[0].r);

const posisi = async (santri: number) =>
  (await db.query<any>(`select public.fn_posisi_hafalan($1, $2, null, null) as p`, [ID.org, santri])).rows[0].p;
const sisiTerakhir = async (santri: number) =>
  (await db.query<any>(`select sisi from public.recitation_entries where santri_id = $1 order by recitation_date desc, created_at desc limit 1`, [santri])).rows[0].sisi;

before(async () => { db = await buildTestDb(); });

test('belakang: surat turun, ayat naik; surat berikutnya mulai ayat 1', async () => {
  await as(db, ID.admin, async () => {
    await submit(ID.santri1, '2026-09-01', 114, 1, 114, 6);
    assert.equal(await sisiTerakhir(ID.santri1), 'belakang');
    await submit(ID.santri1, '2026-09-02', 113, 1, 113, 5);   // lanjut surat sebelumnya
    assert.equal(await sisiTerakhir(ID.santri1), 'belakang');
    await submit(ID.santri1, '2026-09-03', 112, 1, 112, 2);
  });
  const p = await posisi(ID.santri1);
  assert.deepEqual([p.mundur_surah, p.mundur_ayah, p.maju_surah], [112, 2, null]);
});

test('belakang lintas surat harus urutan baca (turun); depan boleh lintas surat naik', async () => {
  await as(db, ID.admin, async () => {
    await expectError(submit(ID.santri1, '2026-09-04', 111, 1, 112, 2), /urutan baca/);
    await submit(ID.santri2, '2026-09-04', 1, 1, 2, 5);
    assert.equal(await sisiTerakhir(ID.santri2), 'depan');
  });
  const p = await posisi(ID.santri2);
  assert.deepEqual([p.maju_surah, p.maju_ayah, p.mundur_surah], [2, 5, null]);
});

test('dua ujung pada satu santri: tiap sisi lanjut dari titiknya sendiri', async () => {
  await as(db, ID.admin, async () => {
    await submit(ID.santri2, '2026-09-05', 114, 1, 114, 6);   // mulai dari belakang
    assert.equal(await sisiTerakhir(ID.santri2), 'belakang');
    await submit(ID.santri2, '2026-09-06', 2, 6, 2, 20);      // lanjut depan
    assert.equal(await sisiTerakhir(ID.santri2), 'depan');
  });
  const p = await posisi(ID.santri2);
  assert.deepEqual([p.maju_surah, p.maju_ayah, p.mundur_surah, p.mundur_ayah], [2, 20, 114, 6]);
});

test('setoran yang salah urut tidak memundurkan posisi (idempoten)', async () => {
  await as(db, ID.admin, async () => { await submit(ID.santri2, '2026-09-07', 2, 6, 2, 10); });
  const p = await posisi(ID.santri2);
  assert.deepEqual([p.maju_surah, p.maju_ayah], [2, 20]);
});

const posisiRpc = (santri: number) =>
  db.query<any>(`select public.rpc_posisi_hafalan($1) as p`, [santri]).then((r) => r.rows[0].p);

test("rpc_posisi_hafalan: musammi' boleh untuk santri halaqahnya, ditolak untuk santri lain", async () => {
  const p = await as(db, ID.musammi, () => posisiRpc(ID.santri2));
  assert.equal(p.maju_surah, 2);
  await db.query(`insert into public.santri(id, organization_id, nama, marhalah, kelas, kode, marhalah_id)
                  values (9399, $1, 'Santri Luar', 'x', '7A', 'S-099', $2)`, [ID.org, ID.marhalah]);
  await as(db, ID.musammi, () => expectError(posisiRpc(9399), /Akses ditolak/));
  await expectError(posisiRpc(ID.santri2), /Autentikasi/);
});

test('Rasib dan murojaah tidak punya sisi dan tidak menggeser posisi', async () => {
  const sebelum = await posisi(ID.santri1);
  await as(db, ID.admin, async () => {
    await db.query(`select public.rpc_submit_recitation_entry(p_santri_id => $1, p_halaqah_id => $2, p_recitation_date => '2026-09-10'::date,
       p_session_slot => 'Shubuh', p_kind => 'ziyadah', p_surah_start_no => 111, p_ayah_start => 1, p_surah_end_no => 111, p_ayah_end => 5,
       p_minor_mistakes => 0, p_major_mistakes => 5)`, [ID.santri1, ID.halaqah]);
    assert.equal(await sisiTerakhir(ID.santri1), null, 'Rasib');
    await db.query(`select public.rpc_submit_recitation_entry(p_santri_id => $1, p_halaqah_id => $2, p_recitation_date => '2026-09-11'::date,
       p_session_slot => 'Shubuh', p_kind => 'murojaah', p_surah_start_no => 78, p_ayah_start => 1, p_surah_end_no => 80, p_ayah_end => 10)`, [ID.santri1, ID.halaqah]);
    assert.equal(await sisiTerakhir(ID.santri1), null, 'murojaah');
  });
  assert.deepEqual(await posisi(ID.santri1), sebelum);
});

test('koreksi & pembatalan Admin: sisi dihitung ulang, posisi ikut kembali', async () => {
  const r = await as(db, ID.admin, () => submit(ID.santri1, '2026-09-12', 111, 1, 111, 5));
  assert.deepEqual([(await posisi(ID.santri1)).mundur_surah, (await posisi(ID.santri1)).mundur_ayah], [111, 5]);
  await as(db, ID.admin, () => db.query(`select public.rpc_submit_recitation_entry(p_santri_id => $1, p_halaqah_id => $2, p_recitation_date => '2026-09-12'::date,
       p_session_slot => 'Shubuh', p_kind => 'ziyadah', p_surah_start_no => 111, p_ayah_start => 1, p_surah_end_no => 111, p_ayah_end => 3,
       p_existing_entry_id => $3::uuid, p_reason => 'Salah ketik ayat')`, [ID.santri1, ID.halaqah, r.id]));
  let p = await posisi(ID.santri1);
  assert.deepEqual([p.mundur_surah, p.mundur_ayah], [111, 3], 'koreksi');
  await as(db, ID.admin, () => db.query(`select public.rpc_review_recitation_entry($1::uuid, 'voided', 'Salah pilih santri')`, [r.id]));
  p = await posisi(ID.santri1);
  assert.deepEqual([p.mundur_surah, p.mundur_ayah], [112, 2], 'dibatalkan');
});

test('posisi awal dari rekap periode (hasil migrasi) menjadi titik lanjut', async () => {
  await db.query(`insert into public.santri(id, organization_id, nama, marhalah, kelas, kode, marhalah_id)
                  values (9398, $1, 'Santri Lama', 'x', '7A', 'S-098', $2)`, [ID.org, ID.marhalah]);
  const per = (await db.query<any>(`insert into public.evaluation_periods(organization_id, academic_year_id, name, start_date, end_date)
     values ($1, $2, 'Agustus', '2026-08-01', '2026-08-31') returning id`, [ID.org, ID.academicYear])).rows[0].id;
  await db.query(`insert into public.period_recaps(organization_id, period_id, santri_id, sumber, posisi_mundur_surah, posisi_mundur_ayah)
     values ($1, $2, 9398, 'migrasi', 18, 110)`, [ID.org, per]);
  const p = await posisi(9398);
  assert.deepEqual([p.mundur_surah, p.mundur_ayah], [18, 110]);
  // Trigger menetapkan sisi belakang untuk Al-Isra' ayat 1 (lanjut setelah Al-Kahf selesai)
  const sisi = (await db.query<any>(`select public.fn_sisi_dari_posisi(17, 1, 17, 10, null, null, 18, 110) as s`)).rows[0].s;
  assert.equal(sisi, 'belakang');
});

test('belakang lintas surat urutan baca: An-Nas 1 -> Al-Kafirun 3, lalu lanjut Al-Kafirun 4', async () => {
  await db.query(`insert into public.santri(id, organization_id, nama, marhalah, kelas, kode, marhalah_id)
                  values (9397, $1, 'Santri Juz 30', 'x', '7A', 'S-097', $2)`, [ID.org, ID.marhalah]);
  await db.query(`insert into public.halaqah_student_memberships(organization_id, halaqah_id, student_id, valid_from, status)
                  values ($1, $2, 9397, '2026-01-01', 'active')`, [ID.org, ID.halaqah]).catch(() => null);
  const r = await as(db, ID.admin, () => submit(9397, '2026-09-01', 114, 1, 109, 3));
  const e = (await db.query<any>(`select surah_start_no, ayah_start, surah_end_no, ayah_end, sisi, calculated_pages::float p
                                   from public.recitation_entries where id = $1`, [r.id])).rows[0];
  assert.deepEqual([e.surah_start_no, e.ayah_start, e.surah_end_no, e.ayah_end, e.sisi], [114, 1, 109, 3, 'belakang'], 'disimpan urutan baca');
  const harap = (await db.query<any>(`select (public.fn_hitung_halaman(109,1,109,3) + public.fn_hitung_halaman(110,1,114,6))::float h`)).rows[0].h;
  assert.equal(e.p, harap, 'halaman: Al-Kafirun 1-3 + An-Nasr..An-Nas');
  let p = await posisi(9397);
  assert.deepEqual([p.mundur_surah, p.mundur_ayah], [109, 3]);
  await as(db, ID.admin, () => submit(9397, '2026-09-02', 109, 4, 108, 3));   // Al-Kafirun 4 -> Al-Kautsar 3
  p = await posisi(9397);
  assert.deepEqual([p.mundur_surah, p.mundur_ayah], [108, 3]);
  assert.equal(await sisiTerakhir(9397), 'belakang');
});

test('migrasi: sisi setoran lama dihitung dari posisi rekap hasil migrasi v1', async () => {
  // Paket 29 mendefinisikan ulang rpc_submit_recitation_entry (butuh fn_halaman_setoran dari 2026_12_06_01)
  const db2 = await buildTestDb({ migrationFilter: (f) => !f.startsWith('2026_12_06_01') && !f.startsWith('2026_12_24_04') && f < '2026_12_27_01' });
  const per = (await db2.query<any>(`insert into public.evaluation_periods(organization_id, academic_year_id, name, start_date, end_date)
     values ($1, $2, 'Agustus', '2026-08-01', '2026-08-31') returning id`, [ID.org, ID.academicYear])).rows[0].id;
  await db2.query(`insert into public.period_recaps(organization_id, period_id, santri_id, sumber, posisi_mundur_surah, posisi_mundur_ayah)
     values ($1, $2, $3, 'migrasi', 18, 110)`, [ID.org, per, ID.santri1]);
  await as(db2, ID.admin, () => db2.query(`select public.rpc_submit_recitation_entry(p_santri_id => $1, p_halaqah_id => $2, p_recitation_date => '2026-09-02'::date,
     p_session_slot => 'Shubuh', p_kind => 'ziyadah', p_surah_start_no => 17, p_ayah_start => 1, p_surah_end_no => 17, p_ayah_end => 10)`, [ID.santri1, ID.halaqah]));
  await db2.exec(readFileSync(join(ROOT, 'database/migrations/2026_12_06_01_sisi_hafalan.sql'), 'utf8'));
  const s = (await db2.query<any>(`select sisi from public.recitation_entries where santri_id = $1`, [ID.santri1])).rows[0].sisi;
  assert.equal(s, 'belakang', "Al-Isra' 1-10 setelah Al-Kahf selesai = belakang");
  const p = (await db2.query<any>(`select public.fn_posisi_hafalan($1, $2, null, null) as p`, [ID.org, ID.santri1])).rows[0].p;
  assert.deepEqual([p.mundur_surah, p.mundur_ayah], [17, 10]);
});
