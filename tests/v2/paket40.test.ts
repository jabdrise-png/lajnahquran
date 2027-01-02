/** Paket 40 (Tahap 1) · komponen penilaian setoran, satu kelancaran per periode, isian lama, panjang periode. */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { ID, as, buildTestDb, expectError, one } from './helpers/db';
import {
  hitungPredikatKomponen, komponenDariDb, nilaiSetoran, predikatDariAturan, predikatDariNilai, ringkasKelancaran, teksPenilaian,
  KOMPONEN_BAWAAN, type KomponenPenilaian, type PredikatKelancaran,
} from '../../lib/penilaianSetoran';
import { hitungPredikat, DEFAULT_FLUENCY_RULES } from '../../lib/kelancaran';
import { bulanPeriode, teksAsliPeriode } from '../../lib/bulanPeriode';
import { catatanLaporan, halaqahDanSantri, kelancaranLama, ringkasRekap, sebaranHafalan, seriLaporan, type DataLaporan, type IsianGabung } from '../../lib/laporanLembaga';
import { buatPdfLembaga } from '../../lib/laporanLembagaPdf';
import { statistikPerPeriode } from '../../lib/statistikEvaluasi';

let db: PGlite; let periode: string; let setoranLama: string;
const baca = (p: string) => fs.readFileSync(p, 'utf8');
const TGL = '2026-10-05';
const simpan = (o: { santri?: number; kind?: string; nilai?: Record<string, number | null> | null; kabir?: number; shoghir?: number; manual?: string; id?: string; tgl?: string }) => db.query<any>(
  `select public.rpc_submit_recitation_entry(p_santri_id => $1, p_halaqah_id => ${ID.halaqah}, p_recitation_date => $2::date, p_session_slot => 'Shubuh', p_kind => $3,
     p_surah_start_no => 78, p_ayah_start => 1, p_surah_end_no => 78, p_ayah_end => 10, p_major_mistakes => $4, p_minor_mistakes => $5,
     p_predikat_manual => $6, p_existing_entry_id => $7::uuid, p_nilai => $8::jsonb) as r`,
  [o.santri ?? ID.santri1, o.tgl ?? TGL, o.kind ?? 'murojaah', o.kabir ?? 0, o.shoghir ?? 0, o.manual ?? null, o.id ?? null, o.nilai ? JSON.stringify(o.nilai) : null]).then((r) => r.rows[0].r);
const komponen = async () => (await db.query<any>(`select * from public.setoran_komponen where organization_id = $1 order by kelompok, urutan`, [ID.org])).rows.map(komponenDariDb);
const aturan = async () => (await db.query<any>(`select * from public.fluency_rules where organization_id = $1 order by sort_order`, [ID.org])).rows;
const idK = async (kel: string, nama: string) => one<string>(db, `select id from public.setoran_komponen where organization_id = $1 and kelompok = $2 and nama = $3`, [ID.org, kel, nama]);
const rekap = async (santri = ID.santri1) => (await db.query<any>(`select * from public.period_recaps where period_id = $1 and santri_id = $2`, [periode, santri])).rows[0];
const admin = <T,>(fn: () => Promise<T>) => as(db, ID.admin, fn);
const rpc = (sql: string, p: any[] = []) => one<any>(db, `select public.${sql}`, p);

before(async () => {
  db = await buildTestDb();
  await db.query(`update public.halaqah set recording_mode = 'harian' where id = ${ID.halaqah}`);
  periode = await one(db, `insert into public.evaluation_periods(organization_id, academic_year_id, name, start_date, end_date) values ($1, $2, 'Oktober', '2026-10-01', '2026-10-31') returning id`, [ID.org, ID.academicYear]);
});

test('bawaan: kabir & shoghir di dua kelompok, batas sama seperti sebelumnya; server = layar', async () => {
  const ks = await komponen(); const rules = await aturan();
  assert.deepEqual(ks.map((k) => `${k.kelompok}:${k.nama}`), ['murojaah:Khoto kabir', 'murojaah:Khoto shoghir', 'ziyadah:Khoto kabir', 'ziyadah:Khoto shoghir']);
  assert.deepEqual(rules.map((r) => Number(r.nilai)), [95, 85, 75, 65, 50]);
  const pred = predikatDariAturan(rules, ks);
  for (const kel of ['ziyadah', 'murojaah'] as const) {
    const kk = ks.filter((k) => k.kelompok === kel);
    for (const hal of [0.5, 1, 2.3, 5]) for (let kabir = 0; kabir < 8; kabir++) for (let shoghir = 0; shoghir < 14; shoghir += 2) {
      const n = { [kk[0].id]: kabir, [kk[1].id]: shoghir };
      const lama = hitungPredikat(DEFAULT_FLUENCY_RULES, kabir, shoghir, hal).predicate;
      assert.equal(hitungPredikatKomponen(pred, kk, n, hal)?.nama, lama, `${kel} ${kabir}/${shoghir}/${hal}`);
      if (hal !== 0.5 && kabir < 5) assert.equal((await db.query<any>(`select predicate from public.fn_predikat_komponen($1, $2, $3::jsonb, $4)`, [ID.org, kel, JSON.stringify(n), hal])).rows[0].predicate, lama);
    }
  }
});

test('cadangan sebelum migrasi: aturan lama tanpa nilai/batas tetap jalan', () => {
  const pred = predikatDariAturan(DEFAULT_FLUENCY_RULES, KOMPONEN_BAWAAN);
  const z = KOMPONEN_BAWAAN.filter((k) => k.kelompok === 'ziyadah');
  assert.equal(hitungPredikatKomponen(pred, z, { 'ziyadah-kabir': 1, 'ziyadah-shoghir': 4 }, 1)?.nama, 'Jayyid');
  assert.deepEqual(pred.map((p) => p.nilai), [95, 85, 75, 65, 50]);
});

test('aplikasi versi lama (tanpa p_nilai) tetap bisa menyimpan; setoran lama dibaca dari khoto', async () => {
  const r = await as(db, ID.musammi, () => simpan({ kabir: 1, shoghir: 2, tgl: '2026-09-07' }));
  assert.equal(r.predicate, 'Jayyid Jiddan');
  setoranLama = r.id;
  const e = (await db.query<any>(`select * from public.recitation_entries where id = $1`, [r.id])).rows[0];
  assert.deepEqual([e.major_mistakes, e.minor_mistakes, Object.values(e.nilai_komponen).sort()], [1, 2, [1, 2]]);
  const ks = await komponen();
  assert.equal(teksPenilaian({ nilai_komponen: null, kelompok: 'murojaah', kesalahan_kabir: 1, kesalahan_shoghir: 2 }, ks), 'Khoto kabir 1 · Khoto shoghir 2');
});

test('komponen buatan Admin: kesalahan menentukan predikat, kualitas & ya/tidak hanya dicatat; batas ziyadah ≠ murojaah', async () => {
  await admin(async () => {
    await rpc('rpc_ganti_komponen($1, $2::jsonb)', ['murojaah', JSON.stringify([
      { nama: 'Lupa ayat', jenis: 'kesalahan', satuan: 'per_setoran', batas: [0, 1, 2, 3] },
      { nama: 'Tartil', jenis: 'kualitas', skala: [{ label: 'Kurang', nilai: 1 }, { label: 'Baik', nilai: 3 }] },
      { nama: 'Disimak teman', jenis: 'yatidak', di_rekap: false }])]);
  });
  const ks = await komponen();
  assert.deepEqual(ks.filter((k) => k.kelompok === 'murojaah' && k.aktif).map((k) => k.nama), ['Lupa ayat', 'Tartil', 'Disimak teman']);
  assert.deepEqual(ks.filter((k) => k.kelompok === 'murojaah' && !k.aktif).map((k) => k.nama).sort(), ['Khoto kabir', 'Khoto shoghir'], 'terpakai → diarsipkan');
  const [lupa, tartil, simak] = ks.filter((k) => k.kelompok === 'murojaah' && k.aktif).map((k) => k.id);
  await as(db, ID.musammi, async () => {
    await rpc(`rpc_buka_form_periode($1, ${ID.halaqah})`, [periode]);
    const r = await simpan({ nilai: { [lupa]: 2, [tartil]: 3, [simak]: 1 } });
    assert.equal(r.predicate, 'Jayyid');
    assert.equal((await simpan({ nilai: { [lupa]: 9, [tartil]: null, [simak]: 0 } })).predicate, 'Rasib');
    await expectError(simpan({ nilai: { [lupa]: -1 } }), /bilangan bulat/);
    await expectError(simpan({ nilai: { [tartil]: 2 } }), /tidak tersedia/);
    await expectError(simpan({ nilai: { [simak]: 5 } }), /Ya atau Tidak/);
    await expectError(simpan({ kind: 'ziyadah', nilai: { [lupa]: 1 } }), /sudah berubah/);
    await expectError(rpc('rpc_simpan_komponen(null, $1::jsonb)', [JSON.stringify({ kelompok: 'ziyadah', nama: 'X', jenis: 'kesalahan' })]), /hanya bisa diubah Admin/);
  });
  // layar memakai aturan yang sama
  const pred = predikatDariAturan(await aturan(), ks);
  assert.equal(hitungPredikatKomponen(pred, ks.filter((k) => k.kelompok === 'murojaah'), { [lupa]: 3 }, 20)?.nama, 'Maqbul', 'per setoran: tidak dikali halaman');
});

test('kelancaran periode = rata-rata nilai semua setoran (ziyadah + murojaah, Rasib ikut)', async () => {
  const k = await idK('ziyadah', 'Khoto kabir'); const s = await idK('ziyadah', 'Khoto shoghir');
  await as(db, ID.musammi, () => simpan({ kind: 'ziyadah', nilai: { [k]: 0, [s]: 0 } }));
  const r = await rekap();
  assert.equal(r.sumber, 'harian');
  assert.equal(Number(r.kelancaran_nilai), 73.3, '(75 + 50 + 95) / 3');
  assert.equal(r.kelancaran, 'Jayyid');
  assert.deepEqual([Number(r.penilaian.ziyadah.nilai), Number(r.penilaian.murojaah.nilai)], [95, 62.5]);
  const pred = predikatDariAturan(await aturan(), []);
  for (const n of [100, 90, 89.9, 80, 79.9, 73.3, 70, 69.9, 58, 57.9, 0]) {
    assert.equal(predikatDariNilai(pred, n), await rpc('fn_predikat_dari_nilai($1, $2)', [ID.org, n]), `rentang layar = server (${n})`);
  }
});

test('ganti nama & nilai predikat berlaku ke data lama; batas baru tidak mengubah setoran lama; predikat diulang terendah', async () => {
  const rules = await aturan(); const jayyid = rules.find((r) => r.predicate === 'Jayyid');
  await admin(async () => {
    await rpc('rpc_simpan_predikat($1, $2, $3, $4::jsonb)', [jayyid.id, 'Bagus', 77, JSON.stringify(jayyid.batas)]);
    await expectError(rpc('rpc_simpan_predikat($1, $2, $3, $4::jsonb)', [jayyid.id, 'Mumtaz', 77, JSON.stringify(jayyid.batas)]), /sudah ada/);
    await expectError(rpc('rpc_simpan_predikat($1, $2, $3, $4::jsonb)', [jayyid.id, 'Bagus', 95, JSON.stringify(jayyid.batas)]), /sudah dipakai/);
    await expectError(rpc('rpc_simpan_predikat($1, $2, $3, $4::jsonb)', [jayyid.id, 'Bagus', 40, JSON.stringify(jayyid.batas)]), /paling rendah/);
    await expectError(rpc('rpc_simpan_predikat($1, $2, $3, $4::jsonb)', [null, 'Baru', 60, '{}']), /minimal satu batas/);
  });
  assert.equal(await one(db, `select count(*)::int from public.recitation_entries where predicate = 'Jayyid'`), 0);
  const r = await rekap();
  assert.deepEqual([r.kelancaran, Number(r.kelancaran_nilai)], ['Bagus', 74], '(77 + 50 + 95) / 3');
  const sebelum = await one(db, `select predicate from public.recitation_entries where id = $1`, [setoranLama]);
  assert.equal(sebelum, 'Jayyid Jiddan');
  // hapus: yang dipakai dinonaktifkan dan nilainya tetap dihitung; menambah nama yang sama mengaktifkan lagi
  await admin(async () => {
    assert.equal(await rpc('rpc_hapus_predikat($1)', [jayyid.id]), 'dinonaktifkan');
    await expectError(rpc('rpc_hapus_predikat($1)', [rules.find((x) => x.is_repeat).id]), /tidak bisa dihapus/);
  });
  assert.equal(Number((await rekap()).kelancaran_nilai), 74);
  await admin(() => rpc('rpc_simpan_predikat($1, $2, $3, $4::jsonb)', [null, 'bagus', 75, JSON.stringify(jayyid.batas)]));
  assert.equal(await one(db, `select count(*)::int from public.fluency_rules where organization_id = $1 and is_active`, [ID.org]), 5);
});

test('komponen terpakai diarsipkan & bisa dipulihkan; jenisnya terkunci; yang belum dipakai dihapus beserta batasnya', async () => {
  const lupa = await idK('murojaah', 'Lupa ayat');
  const baru = await admin(() => rpc('rpc_simpan_komponen(null, $1::jsonb)', [JSON.stringify({ kelompok: 'murojaah', nama: 'Berhenti', jenis: 'kesalahan' })]));
  await admin(async () => {
    await expectError(rpc('rpc_simpan_komponen($1, $2::jsonb)', [lupa, JSON.stringify({ nama: 'Lupa', jenis: 'yatidak' })]), /tidak bisa diganti/);
    await expectError(rpc('rpc_simpan_komponen(null, $1::jsonb)', [JSON.stringify({ kelompok: 'murojaah', nama: 'lupa AYAT', jenis: 'kesalahan' })]), /sudah ada/);
    assert.equal(await rpc('rpc_hapus_komponen($1)', [baru]), 'dihapus');
    assert.equal(await rpc('rpc_hapus_komponen($1)', [lupa]), 'diarsipkan');
  });
  assert.equal(await one(db, `select predicate from public.fn_predikat_komponen($1, 'murojaah', '{}', 1)`, [ID.org]), undefined, 'tanpa hitungan kesalahan: tidak ada predikat otomatis');
  const tartil = await idK('murojaah', 'Tartil');
  await as(db, ID.musammi, async () => {
    await expectError(simpan({ nilai: { [tartil]: 3 }, tgl: '2026-09-08' }), /Pilih predikat/);
    assert.equal((await simpan({ nilai: { [tartil]: 3 }, manual: 'Mumtaz', tgl: '2026-09-08' })).predicate, 'Mumtaz');
  });
  await admin(() => rpc('rpc_simpan_komponen($1, $2::jsonb)', [lupa, JSON.stringify({ nama: 'Lupa ayat', jenis: 'kesalahan', satuan: 'per_setoran', aktif: true })]));
  assert.equal((await komponen()).find((k) => k.id === lupa)!.aktif, true);
});

test('koreksi setoran menyimpan isi komponen & riwayatnya', async () => {
  const k = await idK('ziyadah', 'Khoto kabir'); const s = await idK('ziyadah', 'Khoto shoghir');
  const a = await as(db, ID.musammi, () => simpan({ kind: 'ziyadah', nilai: { [k]: 0, [s]: 0 }, tgl: '2026-09-09' }));
  await admin(() => simpan({ kind: 'ziyadah', nilai: { [k]: 2, [s]: 0 }, tgl: '2026-09-09', id: a.id }));
  const e = (await db.query<any>(`select * from public.recitation_entries where id = $1`, [a.id])).rows[0];
  assert.deepEqual([e.predicate, e.major_mistakes, e.nilai_komponen[k]], ['Maqbul', 2, 2]);
  assert.equal(await one(db, `select (after_snapshot->'nilai_komponen'->>$2)::int from public.recitation_revisions where entry_id = $1 and action = 'correct'`, [a.id, k]), 2);
});

test('mode rekap: kelancaran dipilih + komponen yang dinyalakan; kesalahan & komponen khusus harian diabaikan', async () => {
  const tartil = await idK('murojaah', 'Tartil'); const simak = await idK('murojaah', 'Disimak teman'); const lupa = await idK('murojaah', 'Lupa ayat');
  const p2 = await one<string>(db, `insert into public.evaluation_periods(organization_id, academic_year_id, name, start_date, end_date) values ($1, $2, 'Nov', '2026-11-01', '2026-11-30') returning id`, [ID.org, ID.academicYear]);
  await db.query(`update public.halaqah set recording_mode = 'rekap' where id = ${ID.halaqah}`);
  const isi = (row: object) => one<any>(db, `select public.rpc_simpan_form_periode($1::uuid, ${ID.halaqah}, $2::jsonb, null, false, null)`, [p2, JSON.stringify([{ santri_id: ID.santri1, ...row }])]);
  await as(db, ID.musammi, async () => {
    await isi({ kelancaran: 'Mumtaz', penilaian: { [tartil]: 1, [simak]: 1, [lupa]: 4 } });
    await expectError(isi({ penilaian: { [tartil]: 2 } }), /tidak tersedia/);
  });
  const r = (await db.query<any>(`select * from public.period_recaps where period_id = $1 and santri_id = ${ID.santri1}`, [p2])).rows[0];
  assert.deepEqual([r.kelancaran, r.kelancaran_nilai, r.penilaian], ['Mumtaz', null, { komponen: { [tartil]: 1 } }]);
  await db.query(`update public.halaqah set recording_mode = 'harian' where id = ${ID.halaqah}`);
});

test('hubungkan isian lama: jawaban jadi predikat, yang tidak cocok dilewati, isian asli tetap, bisa dibatalkan', async () => {
  const f = await one<string>(db, `insert into public.period_form_fields(organization_id, scope, label, field_type, options, sort_order)
    values ($1, 'santri', 'Kualitas hafalan', 'choice', '[{"label":"lancar","score":100},{"label":"hancur","score":30}]', 50) returning id`, [ID.org]);
  const p0 = await one<string>(db, `insert into public.evaluation_periods(organization_id, academic_year_id, name, start_date, end_date) values ($1, $2, 'Agustus', '2026-08-01', '2026-08-31') returning id`, [ID.org, ID.academicYear]);
  for (const [sid, j] of [[ID.santri1, 'Lancar '], [ID.santri2, 'hancur']] as const) {
    await db.query(`insert into public.period_recaps(organization_id, period_id, santri_id, halaqah_id, sumber, free_answers) values ($1, $2, $3, ${ID.halaqah}, 'migrasi', jsonb_build_object($4::text, $5::text))`, [ID.org, p0, sid, f, j]);
  }
  const p9 = await one<string>(db, `insert into public.evaluation_periods(organization_id, academic_year_id, name, start_date, end_date) values ($1, $2, 'Juli', '2026-07-01', '2026-07-31') returning id`, [ID.org, ID.academicYear]);
  await db.query(`insert into public.period_recaps(organization_id, period_id, santri_id, halaqah_id, sumber, free_answers) values ($1, $2, $3, ${ID.halaqah}, 'migrasi', jsonb_build_object($4::text, '12.45'))`, [ID.org, p9, ID.santri1, f]);
  const mumtaz = (await aturan()).find((r) => r.predicate === 'Mumtaz').id;
  const daftar = await admin(() => rpc('rpc_isian_kelancaran_lama()'));
  assert.equal(daftar[0].angka, 1, 'angka sisa data lama dihitung terpisah');
  assert.deepEqual([daftar[0].id, daftar[0].belum, daftar[0].jawaban.map((x: any) => x.teks).sort()], [f, 2, ['hancur', 'lancar']]);
  await as(db, ID.musammi, () => expectError(rpc('rpc_hubungkan_isian_lama($1, $2::jsonb)', [f, '{}']), /hanya bisa diubah Admin/));
  assert.equal(await admin(() => rpc('rpc_hubungkan_isian_lama($1, $2::jsonb)', [f, JSON.stringify({ lancar: mumtaz })])), 1);
  const baris = async () => (await db.query<any>(`select santri_id, kelancaran, free_answers from public.period_recaps where period_id = $1 order by santri_id`, [p0])).rows;
  assert.deepEqual((await baris()).map((x) => x.kelancaran), ['Mumtaz', null]);
  assert.equal((await baris())[0].free_answers[f], 'Lancar ', 'isian asli tidak diubah');
  await admin(() => rpc('rpc_hubungkan_isian_lama($1, null)', [f]));
  assert.deepEqual((await baris()).map((x) => x.kelancaran), [null, null]);
});

test('pesan wali: variabel {penilaian}; templat bawaan ikut disesuaikan', async () => {
  const t = await one<string>(db, `select column_default from information_schema.columns where table_name = 'telegram_settings' and column_name = 'setoran_template'`);
  assert.match(t, /\{penilaian\}/); assert.doesNotMatch(t, /\{kabir\}/);
  const e = (await db.query<any>(`select * from public.recitation_entries where predicate = 'Rasib' order by created_at limit 1`)).rows[0];
  assert.equal(await rpc('fn_teks_penilaian($1, $2::jsonb)', [ID.org, JSON.stringify(e.nilai_komponen)]), 'Lupa ayat 9 · Disimak teman tidak');
  assert.match(baca('lib/telegramPesan.ts'), /Penilaian: \{penilaian\}/);
});

test('keamanan: tabel komponen hanya bisa dibaca; fungsi pembantu tidak bisa dipanggil pengguna', async () => {
  await admin(async () => {
    await expectError(db.query(`update public.setoran_komponen set nama = 'x'`), /permission denied/);
    await expectError(rpc('fn_segarkan_kelancaran($1)', [ID.org]), /permission denied/);
  });
  assert.equal(await one(db, `select has_function_privilege('anon', 'public.rpc_simpan_predikat(uuid, text, numeric, jsonb)', 'execute')`), false);
  assert.equal(await one(db, `select has_table_privilege('anon', 'public.setoran_komponen', 'select')`), false);
});

test('panjang periode: bulan penuh = 1, sisa hari ÷ 30', () => {
  const x = (a: string, b: string) => Math.round(bulanPeriode(a, b) * 1000) / 1000;
  assert.deepEqual([x('2027-02-01', '2027-02-28'), x('2026-07-01', '2026-08-31'), x('2026-04-01', '2026-05-10'), x('2026-11-01', '2026-11-07'), x('2026-11-01', '2026-11-15')], [1, 2, 1.333, 0.233, 0.5]);
  assert.equal(teksAsliPeriode(19.3, 17.8, 'juz', 30, 1), undefined);
  assert.equal(teksAsliPeriode(19.3, 17.8, 'juz', 40, 1.333), 'Asli 19,3 dari 17,8 juz dalam 40 hari');
});

const rk = (x: object) => ({ id: Math.random(), santri_id: 1, period_id: 'p', halaqah_id: 1, free_answers: {}, overrides: {}, ziyadah_pages: null, murojaah_pages: null, total_juz: null, kelancaran: null, ...x }) as any;
const PRED: PredikatKelancaran[] = [['Mumtaz', 95], ['Jayyid', 75], ['Rasib', 50]].map(([nama, nilai], i) => ({ id: String(i), nama: nama as string, nilai: nilai as number, batas: {}, ulang: i === 2, urutan: i + 1 }));

test('laporan: target murojaah mengikuti panjang periode, grafik disetarakan per bulan', () => {
  const santri = new Map([[1, { id: 1, nama: 'A', marhalah: 'Ulya', kelas: '1' } as any]]);
  const aturanM = { '*': [{ min_capaian: 0, target: 15 }] } as any;
  const per = { id: 'p', name: '', start_date: '2026-04-01', end_date: '2026-05-10' } as any;
  const rs = [rk({ total_juz: 10, murojaah_pages: 380, kelancaran: 'Mumtaz', kelancaran_nilai: '88.5' })]; // 19 juz; target 20 juz per 40 hari
  const a = ringkasRekap(rs, per, { recaps: rs, santri, target: [], semester: () => 'Ganjil', aturan: aturanM, isian: [], predikat: PRED });
  assert.deepEqual([a.murojaah_juz, a.target_murojaah, a.murojaah_memenuhi, a.murojaah_bln, a.target_bln], [19, 20, 0, 14.3, 15]);
  assert.equal(a.kelancaran.nilaiRata, 88.5);
  const t = statistikPerPeriode({ periods: [per], recaps: rs, santri, target: [], semester: 'Ganjil', aturan: aturanM, isian: [] })[0];
  assert.deepEqual([t.target_murojaah, t.target_bln, t.murojaah_bln, t.capaian_murojaah], [20, 15, 14.25, 95]);
});

test('laporan: isian lama dipakai sampai dihubungkan; setelah itu satu kelancaran', () => {
  const g = [{ kunci: 'kualitas hafalan', label: 'Kualitas hafalan', ids: ['a'], opsi: ['lancar', 'hancur'] }] as IsianGabung[];
  const lama = [rk({ free_answers: { a: 'lancar' } }), rk({ free_answers: { a: 'hancur' } })];
  assert.equal(kelancaranLama(g, lama)?.kunci, 'kualitas hafalan');
  assert.equal(kelancaranLama(g, lama.map((r) => ({ ...r, kelancaran: 'Mumtaz' }))), null);
  const r = ringkasKelancaran([rk({ kelancaran: 'Mumtaz' }), rk({ kelancaran: 'Jayyid', kelancaran_nilai: 71 }), rk({})], PRED);
  assert.deepEqual(r, { jumlah: 2, nilaiRata: 83, predikat: 'Jayyid', sebaran: [{ nama: 'Mumtaz', jumlah: 1 }, { nama: 'Jayyid', jumlah: 1 }] });
});

test('PDF Laporan Lembaga: satu kelancaran (kartu, grafik, sebaran, per halaqah); periode 40 hari memakai target yang disesuaikan', () => {
  const periods = [{ id: 'a', name: '', start_date: '2026-10-01', end_date: '2026-10-31' }, { id: 'b', name: '', start_date: '2026-11-01', end_date: '2026-12-10' }] as any[];
  const santri = new Map([1, 2, 3, 4].map((id) => [id, { id, nama: `Santri ${id}`, marhalah: 'Ulya', kelas: '1A' } as any]));
  const recaps = periods.flatMap((p, i) => [1, 2, 3, 4].map((id) => rk({ id: p.id + id, santri_id: id, period_id: p.id, total_juz: 8 + id, murojaah_pages: 250 + 60 * i + id * 20, ziyadah_pages: 4 + id,
    hadir_count: 20 + id, kehadiran_total: 26, kelancaran: id === 4 ? 'Rasib' : id === 3 ? 'Jayyid' : 'Mumtaz', kelancaran_nilai: id === 1 ? 92.4 : null })));
  const k = { recaps, santri, target: [], semester: () => 'Ganjil', aturan: { '*': [{ min_capaian: 0, target: 15 }] } as any, isian: [], predikat: PRED };
  const titik = seriLaporan(periods, k);
  const hd = halaqahDanSantri({ periode: periods[1], awal: periods[0], k, halaqah: [{ id: 1, nama: 'Halaqah Umar', musammi: { nama: 'Ust. A' } }] as any, anggota: [], santriIds: new Set([1, 2, 3, 4]), forms: [], riwayat: periods, ujianGagal: new Set() });
  const d = { titik, isian: [], baris: hd.baris, perhatian: hd.perhatian, diharapkan: hd.diharapkan, terekap: hd.terekap, labelAwal: titik[0].labelPanjang, formBelum: 0, lama: null, isianDipindah: null,
    hadir: { titik: [], total: {}, status: [] }, hadirMusammi: [], tumbuh: [], ujian: { bulanan: [], semester: [] },
    sebaran: { awal: sebaranHafalan(recaps, 'a'), akhir: sebaranHafalan(recaps, 'b'), labelAwal: 'Okt', labelAkhir: 'Des' } } as DataLaporan;
  assert.equal(titik[1].target_murojaah, 20);
  assert.ok(hd.perhatian.find((s) => s.santri_id === 4)!.alasan.includes('Kelancaran: Rasib'));
  assert.equal(hd.baris[0].kelancaran.nilaiRata, 78.1);
  const doc = buatPdfLembaga({ lembaga: 'Lembaga Uji', judul: 'Semester', subjudul: 'uji', d, kkm: 70, catatan: catatanLaporan() });
  const isi = doc.output();
  assert.ok(doc.getNumberOfPages() >= 3);
  for (const x of ['Kelancaran hafalan', 'dari 20 juz/periode', 'Jayyid \\(78,1\\)']) assert.ok(isi.includes(x), x);
  if (process.env.SIMPAN_PDF) fs.writeFileSync(process.env.SIMPAN_PDF, Buffer.from(doc.output('arraybuffer')));
});

test('layar: laporan hanya memuat kelancaran; Analitik absensi dibuka 30 hari terakhir & punya keadaan gagal/kosong', () => {
  for (const f of ['pages/Laporan/lembaga/BagianLaporan.tsx', 'lib/laporanLembagaPdf.ts', 'pages/WaliKelas/KelasSayaPage.tsx', 'pages/Laporan/ProfilCapaianSantri.tsx']) assert.doesNotMatch(baca(f), /teksPenilaian|nilai_komponen|[Kk]hoto/, f);
  const a = baca('pages/Laporan/LaporanRekapPage.tsx');
  assert.match(a, /useState<Periode>\('30'\)/); assert.match(a, /onRetry=\{muat\}/); assert.match(a, /Lihat 30 hari terakhir/);
  assert.doesNotMatch(baca('pages/WaliKelas/KelasSayaPage.tsx'), /useSupabaseData/);
});
const _tipe: KomponenPenilaian[] = KOMPONEN_BAWAAN; void _tipe; void nilaiSetoran;
