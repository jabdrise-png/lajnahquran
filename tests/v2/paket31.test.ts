/**
 * Paket 31 · urutan rantai rekap + hitung ulang, anti-ganda setoran, kode Telegram sekali pakai,
 * tugas otomatis harian (mingguan otomatis, rekap pagi wali kelas, bersih log), kotak ayat, dan cek sumber.
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, expectError, ID } from './helpers/db';
import { saringAyat, ayatDariKetikan } from '../../components/setoran/PilihAyat';
import { hariKirimDariAkhir, hariAkhirDariKirim } from '../../lib/jadwalTelegram';

let db: PGlite;
const read = (p: string) => fs.readFileSync(p, 'utf8');
const MIG = 'database/migrations/2026_12_27_01_paket31_tugas_harian.sql';
const TOKEN = `insert into public.integration_secrets(organization_id, provider, secret_key_name, secret_value, masked_preview, status)
  values ('${ID.org}', 'telegram', 'TELEGRAM_BOT_TOKEN', '123456:ABCDEF', '123••', 'active')
  on conflict (organization_id, provider, secret_key_name) do update set status = 'active'`;

before(async () => { db = await buildTestDb(); await db.exec(TOKEN); });

test('A: rantai rekap berurutan menurut tanggal periode; hitung ulang tersedia', async () => {
  const sql = read(MIG);
  assert.match(sql, /order by p\.end_date, p\.start_date, pr\.id/);
  const r = await one<any>(db, `select public.fn_hitung_ulang_rekap_harian($1)`, [ID.org]);
  assert.equal(typeof r.dihitung, 'number');
  assert.equal(typeof r.dilewati, 'number');
});

test('B: kunci anti-ganda unik; kiriman ulang dengan kunci sama tidak membuat setoran kedua', async () => {
  const idx = await one<string>(db, `select indexdef from pg_indexes where indexname = 'uq_recitation_entries_idempotency'`);
  assert.match(idx, /UNIQUE/);
  const kirim = () => as(db, ID.admin, () => db.query<any>(
    `select public.rpc_submit_recitation_entry(p_santri_id => $1, p_halaqah_id => ${ID.halaqah}, p_recitation_date => current_date,
       p_session_slot => 'Shubuh', p_kind => 'murojaah', p_surah_start_no => 114, p_ayah_start => 1, p_surah_end_no => 114, p_ayah_end => 6,
       p_idempotency_key => 'uji-p31-1') as r`, [ID.santri2]).then((x) => x.rows[0].r));
  await kirim();
  await kirim();
  const n = await one<number>(db, `select count(*) from public.recitation_entries where organization_id = $1 and idempotency_key = 'uji-p31-1'`, [ID.org]);
  assert.equal(Number(n), 1);
  assert.match(read(MIG), /pg_advisory_xact_lock\(hashtextextended/);
});

test('C: kode santri sekali pakai; chat lama diberi tahu saat tautan diganti; kirim ulang kode lama dari chat sama tetap aman', async () => {
  const tautkan = (chat: string, kode: string) => one<any>(db, `select public.fn_tautkan_telegram($1, $2, $3)`, [ID.org, chat, kode]);
  const k1 = await one<string>(db, `select kode_telegram from public.santri where id = $1`, [ID.santri1]);
  const a = await tautkan('8001', k1);
  assert.equal(a.ok, true);
  const k2 = await one<string>(db, `select kode_telegram from public.santri where id = $1`, [ID.santri1]);
  assert.notEqual(k2, k1, 'kode diganti setelah dipakai');
  const ulang = await tautkan('8001', k1);
  assert.deepEqual([ulang.ok, ulang.sudah], [true, true], 'wali mengirim kode yang sama lagi');
  const asing = await tautkan('8002', k1);
  assert.deepEqual([asing.ok, asing.alasan], [false, 'kode_salah'], 'kode lama tidak bisa dipakai chat lain');
  const b = await tautkan('8002', k2);
  assert.equal(b.ok, true);
  const q = await one<any>(db, `select row_to_json(q) from public.notification_queue q
    where organization_id = $1 and jenis = 'pesan_bebas' and chat_id = '8001' order by created_at desc limit 1`, [ID.org]);
  assert.ok(q, 'chat lama menerima pemberitahuan');
  assert.match(q.pesan, /kini dikirim ke akun Telegram lain/);
});

test('D: mode wali kelas hanya sesi/pagi; kolom mingguan otomatis ada', async () => {
  await expectError(db.query(`update public.telegram_settings set wk_harian_mode = 'harian' where organization_id = $1`, [ID.org]), /check|violates/i);
  assert.equal(await one(db, `select mingguan_otomatis from public.telegram_settings where organization_id = $1`, [ID.org]), false);
});

test('D: tugas harian — mingguan otomatis sekali per minggu, log tercatat, log lama dibersihkan', async () => {
  const sekarang = new Date();
  const lokal = new Date(sekarang.getTime() + 7 * 3600 * 1000); // Asia/Jakarta
  const hariAkhir = (lokal.getUTCDay() + 6) % 7; // hari ini = sehari sesudah akhir minggu
  await db.query(`update public.telegram_settings set mingguan_aktif = true, mingguan_otomatis = true, mingguan_hari = $2, mingguan_terakhir = null
    where organization_id = $1`, [ID.org, hariAkhir]);
  await db.query(`insert into public.client_errors (pesan, terakhir_pada) values ('lama', now() - interval '100 days'), ('baru', now())`);
  await db.query(`insert into public.notification_queue (organization_id, chat_id, jenis, pesan, status, dedup_key, created_at)
    values ($1, '1', 'pesan_bebas', 'lama', 'terkirim', 'p31-lama', now() - interval '91 days')`, [ID.org]);
  const r1 = await one<any>(db, `select public.fn_tugas_harian($1::timestamptz)`, [sekarang.toISOString()]);
  assert.equal(r1.galat, null);
  assert.equal(r1.bersih.galat_aplikasi, 1);
  assert.ok(r1.bersih.antrian >= 1);
  assert.equal(await one(db, `select mingguan_terakhir::text from public.telegram_settings where organization_id = $1`, [ID.org]),
    lokal.toISOString().slice(0, 10), 'tanda sudah dikirim minggu ini');
  const r2 = await one<any>(db, `select public.fn_tugas_harian($1::timestamptz)`, [sekarang.toISOString()]);
  assert.equal(r2.lembaga[ID.org]?.mingguan ?? 0, 0, 'tidak dikirim dua kali');
  assert.equal(Number(await one(db, `select count(*) from public.tugas_harian_log where selesai is not null`)), 2);
  const st = await as(db, ID.admin, () => one<any>(db, `select public.rpc_tugas_harian_status()`));
  assert.ok(st.terakhir, 'Admin bisa melihat kapan terakhir berjalan');
  await as(db, ID.musammi, () => expectError(db.query(`select public.rpc_tugas_harian_status()`), /.+/));
  await as(db, ID.admin, () => expectError(db.query(`select public.fn_tugas_harian()`), /permission denied/));
});

test('kotak ayat: saring menurut ketikan, batas surat, kosong diizinkan; hari kirim ↔ akhir minggu', () => {
  assert.deepEqual(saringAyat('', 1, 6), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(saringAyat('10', 101, 286).slice(0, 3), [101, 102, 103]);
  assert.deepEqual(saringAyat('2', 1, 30).slice(0, 3), [2, 20, 21]);
  assert.equal(ayatDariKetikan('', 1, 6), null);
  assert.equal(ayatDariKetikan('9', 1, 6), 6);
  assert.equal(ayatDariKetikan('50', 101, 286), 101);
  assert.equal(hariKirimDariAkhir(5), 6, 'akhir Jumat → kirim Sabtu');
  assert.equal(hariKirimDariAkhir(6), 0);
  assert.equal(hariAkhirDariKirim(0), 6);
  for (let d = 0; d < 7; d++) assert.equal(hariKirimDariAkhir(hariAkhirDariKirim(d)), d);
});

test('sumber: form setoran memakai kotak ayat kosong + kunci anti-ganda di draf; CI, galat, migrasi terdaftar', () => {
  const form = read('components/setoran/FormSetoranRingkas.tsx');
  assert.match(form, /<PilihAyat /);
  assert.match(form, /useState<number \| null>\(Number\(editEntry\?\.ayat_mulai\) \|\| null\)/);
  assert.match(form, /'Isi ayat sampai\.'/);
  assert.match(form, /idem: idemDraf/);
  assert.doesNotMatch(form, /id={`ayat-${pos}`} type="number"/);
  const rz = read('components/setoran/RentangZiyadah.tsx');
  assert.match(rz, /<PilihAyat /);
  assert.match(rz, /ayah: null/);
  assert.match(read('.github/workflows/ci.yml'), /npm run test:v2/);
  assert.match(read('lib/pesanError.ts'), /laporGalat\(err/);
  assert.match(read('lib/daftarMigrasi.ts'), /2026_12_27_01_paket31_tugas_harian\.sql/);
  assert.match(read('hooks/useSupabaseData.mutasi.tsx'), /ke !== urutSegarRef\.current/);
  assert.match(read('pages/Dashboard.logika.tsx'), /rentangAwalBeres/);
  assert.match(read('pages/Laporan/waliKelas/TabHarian.tsx'), /Rekap pagi, pukul 06\.00/);
  assert.match(read('pages/Platform/PanelKesiapan.tsx'), /26 \* 3600 \* 1000/);
});
