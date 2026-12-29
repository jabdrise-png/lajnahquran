/**
 * Paket 32 (lanjutan) · form setoran: sisi dipilih musammi', ziyadah "mengulang",
 * jenis setoran tanpa rentang Al-Qur'an.
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, expectError, ID } from './helpers/db';
import { sebelumMulai } from '../../lib/arahHafalan';
import { recitationToSetoranRow } from '../../lib/v2Adapter';

let db: PGlite;
before(async () => { db = await buildTestDb(); });

let n = 0;
const simpan = (santri: number, tgl: string, kind: string, r: [number, number, number, number] | null, extra: Record<string, unknown> = {}) =>
  as(db, ID.admin, () => db.query<any>(
    `select public.rpc_submit_recitation_entry(p_santri_id => $1, p_halaqah_id => ${ID.halaqah}, p_recitation_date => $2::date,
       p_session_slot => 'Shubuh', p_kind => $3, p_surah_start_no => $4, p_ayah_start => $5, p_surah_end_no => $6, p_ayah_end => $7,
       p_notes => $8, p_sisi => $9, p_mengulang => $10, p_idempotency_key => $11) as r`,
    [santri, tgl, kind, r?.[0] ?? null, r?.[1] ?? null, r?.[2] ?? null, r?.[3] ?? null,
      (extra.notes as string) ?? null, (extra.sisi as string) ?? null, Boolean(extra.mengulang), `uji32_${++n}`],
  ).then((x) => x.rows[0].r));
const posisi = (santri: number) => as(db, ID.admin, () => one<any>(db, `select public.rpc_posisi_hafalan($1)`, [santri]));
const baris = (id: string) => one<any>(db, `select row_to_json(e) from public.recitation_entries e where id = $1`, [id]);

test('SQL: sisi pilihan musammi\' dipakai apa adanya', async () => {
  // Al-Mulk 1-10: tanpa pilihan server menebak; dengan pilihan "depan" dipakai apa adanya
  const r = await simpan(ID.santri1, '2026-12-01', 'ziyadah', [67, 1, 67, 10], { sisi: 'depan' });
  assert.equal((await baris(r.id)).sisi, 'depan');
  const p = await posisi(ID.santri1);
  assert.equal(p.maju_surah, 67); assert.equal(p.maju_ayah, 10);
  const r2 = await simpan(ID.santri1, '2026-12-02', 'ziyadah', [114, 1, 114, 6], { sisi: 'belakang' });
  assert.equal((await baris(r2.id)).sisi, 'belakang');
  await expectError(simpan(ID.santri1, '2026-12-03', 'ziyadah', [3, 1, 2, 5], { sisi: 'depan' }), /Hafalan depan/);
});

test('SQL: ziyadah mengulang tidak menambah hafalan, tidak menggeser posisi, bukan murojaah', async () => {
  const sebelum = await posisi(ID.santri1);
  const r = await simpan(ID.santri1, '2026-12-04', 'ziyadah', [67, 1, 67, 8], { sisi: 'depan', mengulang: true });
  const e = await baris(r.id);
  assert.equal(e.mengulang, true);
  assert.equal(e.sisi, null, 'setoran mengulang tidak punya sisi');
  assert.ok(Number(e.calculated_pages) > 0, 'halaman tetap tercatat di setoran itu');
  assert.equal(r.mengulang, true);
  assert.deepEqual(await posisi(ID.santri1), sebelum, 'posisi tidak bergeser');
  const per = await as(db, ID.admin, () => one<string>(db,
    `insert into public.evaluation_periods(organization_id, academic_year_id, name, start_date, end_date) values ($1, ${ID.academicYear}, 'Des P32', '2026-12-01', '2026-12-31') returning id`, [ID.org]));
  const rek = await one<any>(db, `select public.fn_hitung_rekap_santri($1, ${ID.santri1})`, [per]);
  const z = Number(await one(db, `select sum(calculated_pages) from public.recitation_entries where santri_id = ${ID.santri1} and kind = 'ziyadah' and not mengulang and recitation_date between '2026-12-01' and '2026-12-31'`));
  assert.equal(Number(rek.ziyadah_pages), z, 'ziyadah rekap tanpa setoran mengulang');
  assert.equal(Number(rek.murojaah_pages ?? 0), 0, 'mengulang tidak dihitung murojaah');
  // mengulang pada jenis yang bukan ziyadah diabaikan
  const m = await simpan(ID.santri1, '2026-12-05', 'murojaah', [78, 1, 78, 20], { mengulang: true });
  assert.equal((await baris(m.id)).mengulang, false);
});

test('SQL: jenis tanpa rentang — catatan wajib, tanpa surat, khoto & predikat', async () => {
  await as(db, ID.admin, () => db.query(`insert into public.recitation_kinds(organization_id, code, name, adds_memorization, counts_as_murojaah, tanpa_rentang, sort_order)
    values ($1, 'iqro', 'Iqro''', false, false, true, 20)`, [ID.org]));
  await expectError(as(db, ID.admin, () => db.query(`update public.recitation_kinds set counts_as_murojaah = true where organization_id = $1 and code = 'iqro'`, [ID.org])), /tanpa_rentang_check/);
  await expectError(simpan(ID.santri2, '2026-12-06', 'iqro', null), /Isi catatan setoran/);
  const r = await simpan(ID.santri2, '2026-12-06', 'iqro', null, { notes: ' Iqro 3 hal. 12-15 ' });
  const e = await baris(r.id);
  assert.equal(e.surah_start_no, null); assert.equal(e.predicate, null); assert.equal(Number(e.calculated_pages), 0);
  assert.equal(e.notes, 'Iqro 3 hal. 12-15'); assert.equal(e.is_repeat, false);
  const row = recitationToSetoranRow(e, [{ code: 'iqro', name: "Iqro'", adds_memorization: false, counts_as_murojaah: false, tanpa_rentang: true } as any]);
  assert.equal(row.tanpa_rentang, true);
  assert.equal(row.adds_memorization, false);
});

test('lib: Sampai sebelum Mulai per sisi', () => {
  assert.equal(sebelumMulai('depan', 2, 101, 2, 90), true);
  assert.equal(sebelumMulai('depan', 2, 101, 2, 110), false);
  assert.equal(sebelumMulai('depan', 3, 1, 2, 200), true);
  assert.equal(sebelumMulai('belakang', 67, 2, 67, 1), true);
  assert.equal(sebelumMulai('belakang', 67, 2, 68, 5), true, 'belakang: surat sesudahnya sudah dihafal');
  assert.equal(sebelumMulai('belakang', 67, 2, 66, 5), false);
});
