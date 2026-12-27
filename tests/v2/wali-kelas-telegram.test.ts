/**
 * Paket 3 (2026_12_07_02): wali kelas tersambung ke Telegram, laporan harian otomatis per kelas
 * (mode sesi & rekap pagi — Paket 31), laporan periode rentang bebas, dan tren absensi di server.
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, expectError, ID } from './helpers/db';

let db: PGlite;
const HARI = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
const KEMARIN = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(Date.now() - 86400000));
const rows = async <T = any>(sql: string, params: any[] = []) => (await db.query<T>(sql, params)).rows;
const antrian = (jenis: string) => rows<any>(
  `select * from public.notification_queue where organization_id = $1 and jenis = $2 order by created_at`, [ID.org, jenis]);
const absen = (date: string, status: string, santri: number) => as(db, ID.admin, () => db.query(
  `select public.rpc_record_attendance($1::jsonb, 'koreksi uji absensi')`,
  [JSON.stringify([{ peran: 'Santri', person_id: santri, halaqah_id: ID.halaqah, date, waktu: 'Shubuh', status }])]));
let WK = 0;

before(async () => {
  db = await buildTestDb();
  await db.exec(`insert into public.integration_secrets(organization_id, provider, secret_key_name, secret_value, masked_preview, status)
    values ('${ID.org}', 'telegram', 'TELEGRAM_BOT_TOKEN', '123456:ABCDEF', '123••', 'active')
    on conflict (organization_id, provider, secret_key_name) do update set status = 'active'`);
  await db.exec(`update public.halaqah set waktu = array['Shubuh'] where id = ${ID.halaqah};
    update public.halaqah set is_active = false where organization_id = '${ID.org}' and id <> ${ID.halaqah};`);
  WK = Number(await one<number>(db, `insert into public.wali_kelas (organization_id, nama, marhalah, kelas, academic_year_id)
    values ($1, 'Ust. Yusuf', (select marhalah from public.santri where id = ${ID.santri1}), '7A', ${ID.academicYear}) returning id`, [ID.org]));
});

test('wali kelas: Admin membuat kode WK, bot menautkan; kode santri tetap bekerja; Musammi ditolak', async () => {
  const kode = await as(db, ID.admin, () => one<string>(db, `select public.rpc_wali_kelas_kode($1)`, [WK]));
  assert.match(kode, /^WK[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(await as(db, ID.admin, () => one<string>(db, `select public.rpc_wali_kelas_kode($1)`, [WK])), kode, 'kode tetap sampai dibuat ulang');
  const h = await one<any>(db, `select public.fn_tautkan_telegram($1, '7771', $2)`, [ID.org, kode.slice(0, 4) + '-' + kode.slice(4)]);
  assert.equal(h.ok, true);
  assert.equal(h.peran, 'wali_kelas');
  assert.equal(h.kelas, '7A');
  const w = await one<any>(db, `select row_to_json(w) from public.wali_kelas w where id = $1`, [WK]);
  assert.equal(w.telegram_chat_id, '7771');
  assert.equal(w.kode_telegram, null, 'kode dihapus setelah dipakai');
  const ks = await one<string>(db, `select kode_telegram from public.santri where id = $1`, [ID.santri1]);
  const hs = await one<any>(db, `select public.fn_tautkan_telegram($1, '5551', $2)`, [ID.org, ks]);
  assert.equal(hs.ok, true);
  assert.equal(hs.nama, 'Santri Satu');
  await as(db, ID.musammi, () => expectError(db.query(`select public.rpc_wali_kelas_kode($1)`, [WK]), /hanya Admin/));
});

test('harian mode sesi: dikirim setelah semua santri kelas diabsen, sekali saja, berisi yang tidak hadir', async () => {
  await as(db, ID.admin, () => db.query(`update public.telegram_settings set wk_harian_aktif = true where organization_id = $1`, [ID.org]));
  await absen(HARI, 'hadir', ID.santri1);
  assert.equal((await antrian('wali_kelas_harian')).length, 0, 'Santri Dua belum diabsen');
  await absen(HARI, 'alpa', ID.santri2);
  await absen(HARI, 'alpa', ID.santri2);
  const q = await antrian('wali_kelas_harian');
  assert.equal(q.length, 1);
  assert.equal(q[0].chat_id, '7771');
  assert.match(q[0].pesan, /Absensi Kelas 7A \(Mutawassithah\)/);
  assert.match(q[0].pesan, /Hadir 1 dari 2 santri \(50%\)/);
  assert.match(q[0].pesan, /Santri Dua — Alpa/);
  assert.equal(q[0].meta.slot, 'Shubuh');
});

test('harian: semua hadir tidak dikirim (bawaan); mode rekap pagi dikirim oleh tugas harian, bukan saat absen', async () => {
  await absen(KEMARIN, 'hadir', ID.santri1);
  await absen(KEMARIN, 'hadir', ID.santri2);
  assert.equal((await antrian('wali_kelas_harian')).length, 1, 'semua hadir → tidak ada pesan baru');
  await as(db, ID.admin, () => db.query(`update public.telegram_settings set wk_harian_mode = 'pagi' where organization_id = $1`, [ID.org]));
  await absen(KEMARIN, 'sakit', ID.santri2);
  assert.equal((await antrian('wali_kelas_harian')).length, 1, 'mode pagi: tidak dikirim saat absen disimpan');
  assert.equal(Number(await one<number>(db, `select public.fn_wk_rekap_pagi($1, $2::date)`, [ID.org, KEMARIN])), 1);
  const q = await antrian('wali_kelas_harian');
  assert.equal(q.length, 2);
  assert.equal(q[1].meta.slot, null, 'ringkasan harian, bukan per sesi');
  assert.match(q[1].dedup_key, /:pagi:/);
  assert.equal(Number(await one<number>(db, `select public.fn_wk_rekap_pagi($1, $2::date)`, [ID.org, KEMARIN])), 0, 'sekali saja');
  assert.match(q[1].pesan, /Santri Dua — Sakit/);
  const st = await as(db, ID.admin, () => one<any>(db, `select public.rpc_wk_harian_status($1::date)`, [HARI]));
  const baris = st.find((x: any) => Number(x.id) === WK);
  assert.equal(baris.tertaut, true);
  assert.equal(baris.sesi.find((s: any) => s.slot === 'Shubuh').kiriman.status, 'antri');
  const n = await as(db, ID.admin, () => one<number>(db, `select public.rpc_wk_kirim_harian($1, $2::date, null)`, [WK, HARI]));
  assert.equal(n, 1, 'kirim manual tetap bisa');
});

test('laporan periode: rentang bebas, pratinjau, kirim terpilih dengan isi diubah', async () => {
  const mulai = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
  const daftar = await as(db, ID.admin, () => one<any>(db, `select public.rpc_wk_periode_daftar($1::date, $2::date)`, [mulai, HARI]));
  const w = daftar.find((x: any) => Number(x.id) === WK);
  assert.equal(w.tertaut, true);
  assert.equal(w.santri, 2);
  assert.ok(w.total >= 4);
  const teks = await as(db, ID.admin, () => one<string>(db, `select public.rpc_wk_pratinjau_periode($1, $2::date, $3::date)`, [WK, mulai, HARI]));
  assert.match(teks, /Assalamu'alaikum, Ust\. Yusuf\./);
  assert.match(teks, /Kehadiran: \d/);
  assert.match(teks, /Perlu perhatian:\n1\. Santri Dua/);
  const r = await as(db, ID.admin, () => one<any>(db, `select public.rpc_wk_kirim_periode($1::date, $2::date, $3::bigint[], $4::jsonb)`,
    [mulai, HARI, [WK], JSON.stringify({ [WK]: 'Isi dari Admin' })]));
  assert.deepEqual([r.antri, r.dipilih], [1, 1]);
  const [p] = await antrian('wali_kelas_periode');
  assert.equal(p.pesan, 'Isi dari Admin');
  await as(db, ID.admin, () => expectError(db.query(`select public.rpc_wk_periode_daftar($1::date, $2::date)`, [HARI, mulai]), /sebelum/));
});

test('/berhenti memutus wali kelas; tren absensi dihitung di server per pekan & bulan', async () => {
  const n = await one<number>(db, `select public.fn_telegram_berhenti($1, '7771')`, [ID.org]);
  assert.ok(n >= 1);
  assert.equal(await one(db, `select telegram_chat_id from public.wali_kelas where id = $1`, [WK]), null);
  const tren = await as(db, ID.admin, () => rows<any>(`select * from public.rpc_tren_absensi($1::date, $2::date, 'pekan')`, [KEMARIN, HARI]));
  const total = tren.reduce((a, r) => a + Number(r.n), 0);
  assert.equal(total, 4, '2 santri × 2 hari');
  assert.ok(tren.some((r) => r.status === 'alpa'));
  const bulan = await as(db, ID.musammi, () => rows<any>(`select * from public.rpc_tren_absensi($1::date, $2::date, 'bulan', 'Mutawassithah', '7A', 'Shubuh')`, [KEMARIN, HARI]));
  assert.ok(bulan.length >= 1, 'musammi melihat halaqah yang ia pegang');
  await as(db, ID.admin, () => expectError(db.query(`select * from public.rpc_tren_absensi($1::date, $2::date)`, [HARI, KEMARIN]), /tidak valid/));
});

test('analitik absensi: status, tren, peta, kelas, sesi, kelengkapan & perhatian dalam satu panggilan', async () => {
  const mulai = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
  const a = await as(db, ID.admin, () => one<any>(db, `select public.rpc_analitik_absensi($1::date, $2::date)`, [mulai, HARI]));
  const total = a.status.reduce((x: number, s: any) => x + s.n, 0);
  assert.equal(total, 4);
  assert.ok(a.status.find((s: any) => s.kode === 'hadir').hadir);
  assert.ok(a.harian.length >= 1);
  assert.ok(a.peta.length >= 1);
  assert.equal(a.kelas[0].kelas, '7A');
  assert.equal(a.kelas[0].wali, 'Ust. Yusuf');
  assert.equal(a.sesi[0].slot, 'Shubuh');
  assert.equal(a.kelengkapan.tercatat, a.kelengkapan.diharapkan, 'halaqah uji selalu diabsen');
  const p = a.perhatian.find((x: any) => x.nama === 'Santri Dua');
  assert.ok(p, 'Santri Dua kehadirannya di bawah 80%');
  assert.equal(p.halaqah, 'Halaqah Uji');
  const m = await as(db, ID.musammi, () => one<any>(db, `select public.rpc_analitik_absensi($1::date, $2::date, null, '7A', 'Shubuh')`, [mulai, HARI]));
  assert.equal(m.status.reduce((x: number, s: any) => x + s.n, 0), 4);
});
