/**
 * Cek ulang: predikat per halaman, kenaikan kelas (marhalah apa adanya, non-aktif), mutasi hanya ke halaqah aktif.
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, ID, expectError } from './helpers/db';
import { hitungPredikat, type FluencyRule } from '../../lib/kelancaran';

let db: PGlite;
const rows = async <T = any>(sql: string, params: any[] = []) => (await db.query<T>(sql, params)).rows;

before(async () => {
  db = await buildTestDb();
  await db.exec(`
    insert into public.halaqah (id, organization_id, nama, musammi_id, marhalah, jenis, waktu, academic_year_id, is_active, is_archived) values
      (9295, '${ID.org}', 'Halaqah Tujuan', ${ID.musammiRow}, 'MTW', 'Reguler', array['Isya'], ${ID.academicYear}, true, false),
      (9296, '${ID.org}', 'Halaqah Arsip', ${ID.musammiRow}, 'MTW', 'Reguler', array['Isya'], ${ID.academicYear}, false, true)
    on conflict do nothing;`);
});

test('predikat kelancaran: batas berlaku per halaman (server = layar)', async () => {
  const pred = async (k: number, s: number, p: number) => (await rows(`select * from public.fn_predikat_kelancaran($1, $2, $3, $4)`, [ID.org, k, s, p]))[0];
  assert.equal((await pred(2, 0, 1)).predicate, 'Maqbul', '1 halaman, 2 kabir = Maqbul');
  const lima = await pred(2, 0, 5);
  assert.notEqual(lima.predicate, 'Maqbul', '5 halaman, 2 kabir belum Maqbul');
  assert.equal(lima.is_repeat, false);
  assert.equal((await pred(3, 0, 1)).is_repeat, true, '1 halaman, 3 kabir = ulang');
  assert.equal((await pred(3, 0, 2)).is_repeat, false, '2 halaman, 3 kabir masih lulus');
  const rules = await rows<FluencyRule>(`select predicate, sort_order, max_major, max_minor, is_repeat, is_active from public.fluency_rules where organization_id = $1`, [ID.org]);
  for (const p of [0.4, 1, 1.5, 2, 5]) for (const k of [0, 1, 2, 3, 6, 11]) for (const s of [0, 3, 6, 12]) {
    const sv = await pred(k, s, p);
    assert.deepEqual(hitungPredikat(rules, k, s, p), { predicate: sv.predicate, isRepeat: sv.is_repeat }, `k${k} s${s} p${p}`);
  }
});

test('setoran memakai jumlah halaman hasil hitungan server untuk predikat', async () => {
  const r = await as(db, ID.admin, () => db.query<any>(
    `select public.rpc_submit_recitation_entry(p_santri_id => $1, p_halaqah_id => ${ID.halaqah}, p_recitation_date => current_date,
       p_session_slot => 'Shubuh', p_kind => 'ziyadah', p_surah_start_no => 2, p_ayah_start => 1, p_surah_end_no => 2, p_ayah_end => 60,
       p_minor_mistakes => 0, p_major_mistakes => 3) as r`, [ID.santri1]).then((x) => x.rows[0].r));
  assert.ok(Number(r.calculated_pages) >= 2, 'beberapa halaman');
  assert.equal(r.is_repeat, false, '3 kabir dalam beberapa halaman tidak lagi Rasib');
});

test('mutasi: tujuan arsip ditolak; hari terakhir di halaqah asal = sehari sebelum tanggal efektif', async () => {
  await db.exec(`insert into public.halaqah_student_memberships (organization_id, academic_year_id, halaqah_id, student_id, valid_from, status)
    values ('${ID.org}', ${ID.academicYear}, ${ID.halaqah}, ${ID.santri2}, date '2026-01-01', 'active') on conflict do nothing`);
  await as(db, ID.admin, () => expectError(
    db.query(`select public.rpc_mutate_halaqah_student(${ID.santri2}, ${ID.halaqah}, 9296, date '2026-03-01', 'mutasi')`), /tidak aktif/));
  await as(db, ID.admin, () => db.query(`select public.rpc_mutate_halaqah_student(${ID.santri2}, ${ID.halaqah}, 9295, date '2026-03-01', 'mutasi')`));
  const lama = (await rows(`select valid_to::text as v, status from public.halaqah_student_memberships where student_id = ${ID.santri2} and halaqah_id = ${ID.halaqah} order by valid_from desc limit 1`))[0];
  assert.deepEqual([lama.v, lama.status], ['2026-02-28', 'transferred']);
  const baru = (await rows(`select valid_from::text as v, status from public.halaqah_student_memberships where student_id = ${ID.santri2} and halaqah_id = 9295`))[0];
  assert.deepEqual([baru.v, baru.status], ['2026-03-01', 'active']);
});

test('kenaikan kelas: nama marhalah lembaga disimpan apa adanya; lulus → non-aktif & keluar halaqah', async () => {
  await db.exec(`insert into public.academic_years (id, organization_id, name, active_semester, is_active) values (9003, '${ID.org}', '2027/2028', 'Ganjil', false) on conflict do nothing`);
  await as(db, ID.admin, () => db.query(`select public.rpc_promote_or_graduate_students(${ID.academicYear}, 9003, array[${ID.santri1}]::bigint[], 'promoted', 'Tahfidz Lanjutan', 'TL-1')`));
  const e = (await rows(`select marhalah, kelas from public.student_enrollments where student_id = ${ID.santri1} and academic_year_id = 9003`))[0];
  assert.deepEqual([e.marhalah, e.kelas], ['Tahfidz Lanjutan', 'TL-1']);
  await as(db, ID.admin, () => db.query(`select public.rpc_promote_or_graduate_students(${ID.academicYear}, null, array[${ID.santri2}]::bigint[], 'graduated')`));
  const s = (await rows(`select status from public.santri where id = ${ID.santri2}`))[0];
  assert.equal(s.status, 'non-aktif');
  const aktif = await rows(`select 1 from public.halaqah_student_memberships where student_id = ${ID.santri2} and status = 'active'`);
  assert.equal(aktif.length, 0);
});
