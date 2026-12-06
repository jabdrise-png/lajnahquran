/**
 * Notifikasi Telegram per tab (2026_12_06_03): ringkasan harian ke grup, kirim terpilih dengan isi
 * yang bisa diubah, progres periode rinci, pesan bebas, ulangi = salinan baru (memicu webhook INSERT).
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, expectError, ID } from './helpers/db';

let db: PGlite;
// Ringkasan otomatis hanya untuk absensi hari ini & kemarin (waktu lembaga, bawaan Asia/Jakarta)
const HARI = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
const KEMARIN = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(Date.now() - 86400000));
const rows = async <T = any>(sql: string, params: any[] = []) => (await db.query<T>(sql, params)).rows;
const antrian = (jenis: string) => rows<any>(
  `select * from public.notification_queue where organization_id = $1 and jenis = $2 order by created_at`, [ID.org, jenis]);
const absen = (date: string, status: string, santri: number) => as(db, ID.admin, () => db.query(
  `select public.rpc_record_attendance($1::jsonb, 'koreksi uji absensi')`,
  [JSON.stringify([{ peran: 'Santri', person_id: santri, halaqah_id: ID.halaqah, date, waktu: 'Shubuh', status }])]));
const TOKEN = `insert into public.integration_secrets(organization_id, provider, secret_key_name, secret_value, masked_preview, status)
  values ('${ID.org}', 'telegram', 'TELEGRAM_BOT_TOKEN', '123456:ABCDEF', '123••', 'active')
  on conflict (organization_id, provider, secret_key_name) do update set status = 'active', secret_value = excluded.secret_value`;

before(async () => {
  db = await buildTestDb();
  await db.exec(TOKEN);
  await db.exec(`update public.santri set telegram_chat_id = '5551' where id = ${ID.santri1}`);
  // Hanya halaqah uji yang aktif pada waktu Shubuh
  await db.exec(`update public.halaqah set waktu = array['Shubuh'] where id = ${ID.halaqah};
    update public.halaqah set is_active = false where organization_id = '${ID.org}' and id <> ${ID.halaqah};`);
});

test('ringkasan harian: mati bawaan; setelah aktif, absensi lengkap → satu pesan grup berisi statistik & yang tidak hadir', async () => {
  await absen(KEMARIN, 'hadir', ID.santri1);
  assert.equal((await antrian('ringkasan_harian')).length, 0, 'bawaan mati');
  await as(db, ID.admin, () => db.query(
    `update public.telegram_settings set harian_aktif = true, harian_chat_id = '-1002145587731' where organization_id = $1`, [ID.org]));
  await absen(HARI, 'hadir', ID.santri1);
  await absen(HARI, 'sakit', ID.santri2);
  const q = await antrian('ringkasan_harian');
  assert.equal(q.length, 1, 'satu pesan per sesi, walau disimpan dua kali');
  assert.equal(q[0].chat_id, '-1002145587731');
  assert.equal(q[0].santri_id, null);
  assert.match(q[0].pesan, /LAPORAN KEHADIRAN HALAQAH/);
  assert.match(q[0].pesan, /Tanggal: [A-Za-z]+, \d+ [A-Za-z]+ \d{4}/);
  assert.match(q[0].pesan, /Total peserta: 2/);
  assert.match(q[0].pesan, /Hadir: 1 \(50%\)/);
  assert.match(q[0].pesan, /Santri Dua \(Sakit\)/i);
  assert.equal(q[0].meta.slot, 'Shubuh');
});

test('ringkasan harian: perubahan setelah terkirim ditandai berubah, kirim ulang manual dengan isi yang diubah', async () => {
  const [q] = await antrian('ringkasan_harian');
  await db.query(`update public.notification_queue set status = 'terkirim', sent_at = now() where id = $1`, [q.id]);
  await absen(HARI, 'hadir', ID.santri2);
  const setelah = await one<any>(db, `select meta from public.notification_queue where id = $1`, [q.id]);
  assert.equal(setelah.berubah, true);
  const daftar = await as(db, ID.admin, () => one<any>(db, `select public.rpc_ringkasan_harian($1::date)`, [HARI]));
  const baris = daftar.find((d: any) => d.slot === 'Shubuh');
  assert.equal(baris.hadir, 2);
  assert.equal(baris.kiriman.berubah, true);
  await as(db, ID.admin, () => db.query(`select public.rpc_kirim_ringkasan_harian($1::date, 'Shubuh', $2, 'Isi dari admin')`, [HARI, baris.marhalah]));
  const semua = await antrian('ringkasan_harian');
  assert.equal(semua.length, 2);
  assert.equal(semua[1].pesan, 'Isi dari admin');
  await as(db, ID.musammi, () => expectError(db.query(`select public.rpc_ringkasan_harian($1::date)`, [HARI]), /hanya Admin/));
  await as(db, ID.admin, () => expectError(db.query(`select public.rpc_uji_grup_telegram('bukan id')`), /tidak valid/));
});

test('kehadiran mingguan: daftar tanpa isi pesan, pratinjau, kirim terpilih dengan isi diubah; santri belum tertaut dilewati', async () => {
  const d = await as(db, ID.admin, () => rows<any>(`select * from public.rpc_mingguan_daftar($1::date)`, [HARI]));
  const s1 = d.find((r) => Number(r.santri_id) === ID.santri1);
  assert.equal(s1.tertaut, true);
  assert.equal(s1.total, 2);
  const pratinjau = await as(db, ID.admin, () => one<string>(db, `select public.rpc_pratinjau_mingguan($1, $2::date)`, [ID.santri1, HARI]));
  assert.match(pratinjau, /Santri Satu/);
  const r = await as(db, ID.admin, () => one<any>(db,
    `select public.rpc_kirim_mingguan_pilih($3::date, $1::bigint[], $2::jsonb)`,
    [[ID.santri1, ID.santri2], JSON.stringify({ [ID.santri1]: 'Pesan khusus wali' }), HARI]));
  assert.deepEqual([r.antri, r.dipilih], [1, 2]);
  const q = await antrian('kehadiran_mingguan');
  assert.equal(q[0].pesan, 'Pesan khusus wali');
  assert.equal(q[0].meta.selesai, HARI);
  const lagi = await as(db, ID.admin, () => rows<any>(`select * from public.rpc_mingguan_daftar($1::date)`, [HARI]));
  assert.equal(lagi.find((x) => Number(x.santri_id) === ID.santri1).kirim_status, 'antri');
});

test('pesan bebas: variabel terisi; ulangi pesan gagal membuat salinan baru', async () => {
  const r = await as(db, ID.admin, () => one<any>(db,
    `select public.rpc_kirim_pesan_bebas($1::bigint[], 'Assalamu''alaikum wali {nama_santri}.')`, [[ID.santri1]]));
  assert.equal(r.antri, 1);
  const [q] = await antrian('pesan_bebas');
  assert.equal(q.pesan, "Assalamu'alaikum wali Santri Satu.");
  await db.query(`update public.notification_queue set status = 'gagal', last_error = 'Forbidden' where id = $1`, [q.id]);
  await as(db, ID.admin, () => db.query(`select public.rpc_antrian_ulangi($1)`, [q.id]));
  const semua = await antrian('pesan_bebas');
  assert.equal(semua.length, 2);
  assert.equal(semua[1].status, 'antri');
  assert.equal(semua[1].pesan, q.pesan);
  assert.equal(semua[0].status, 'batal');
});

test('progres periode: tidak otomatis saat form dikirim (bawaan); templat rinci bawaan memuat penilaian & catatan musammi\'', async () => {
  const tpl = await one<string>(db, `select periode_template from public.telegram_settings where organization_id = $1`, [ID.org]);
  assert.match(tpl, /\{penilaian\}/);
  assert.match(tpl, /\{musammi\}/);
  assert.equal(await one<boolean>(db, `select periode_otomatis from public.telegram_settings where organization_id = $1`, [ID.org]), false);
});

test('ringkasan harian: koreksi absensi lama tidak mengirim ringkasan otomatis', async () => {
  const sebelum = (await antrian('ringkasan_harian')).length;
  await absen('2026-11-03', 'hadir', ID.santri1);
  await absen('2026-11-03', 'hadir', ID.santri2);
  assert.equal((await antrian('ringkasan_harian')).length, sebelum);
});

test('riwayat: batalkan banyak hanya yang menunggu; hapus banyak hanya yang selesai; hanya Admin', async () => {
  const semua = await rows<any>(`select id, status from public.notification_queue where organization_id = $1`, [ID.org]);
  const ids = semua.map((r) => r.id);
  const menunggu = semua.filter((r) => ['antri', 'proses'].includes(r.status)).length;
  await as(db, ID.musammi, () => expectError(db.query(`select public.rpc_antrian_hapus_banyak($1::uuid[])`, [ids]), /hanya Admin/));
  const batal = await as(db, ID.admin, () => one<number>(db, `select public.rpc_antrian_batal_banyak($1::uuid[])`, [ids]));
  assert.equal(batal, menunggu);
  await db.query(`update public.notification_queue set status = 'antri' where id = $1`, [ids[0]]);
  const hapus = await as(db, ID.admin, () => one<number>(db, `select public.rpc_antrian_hapus_banyak($1::uuid[])`, [ids]));
  assert.equal(hapus, ids.length - 1, 'pesan yang masih menunggu tidak ikut terhapus');
  assert.equal(await one<number>(db, `select count(*)::int from public.notification_queue where organization_id = $1`, [ID.org]), 1);
});
