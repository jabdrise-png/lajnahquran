/** Paket 21 (2026_12_23_02): filter jenis halaqah di Analitik & riwayat absensi per sesi (tiga tingkat). */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, expectError, ID } from './helpers/db';

let db: PGlite;
const HARI = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
const KEMARIN = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(Date.now() - 86400000));
const rows = async <T = any>(sql: string, params: any[] = []) => (await db.query<T>(sql, params)).rows;
const H2 = 9711;
const absen = (date: string, halaqah: number, santri: number, status: string, waktu = 'Shubuh') => as(db, ID.admin, () => db.query(
  `select public.rpc_record_attendance($1::jsonb, 'uji analitik sesi')`,
  [JSON.stringify([{ peran: 'Santri', person_id: santri, halaqah_id: halaqah, date, waktu, status }])]));

before(async () => {
  db = await buildTestDb();
  await db.exec(`update public.halaqah set waktu = array['Shubuh'], jenis = 'Halaqah Utama' where id = ${ID.halaqah};
    update public.halaqah set is_active = false where organization_id = '${ID.org}' and id <> ${ID.halaqah};
    insert into public.halaqah(id, organization_id, nama, musammi_id, marhalah, jenis, waktu, academic_year_id)
      select ${H2}, organization_id, 'Ujian-1', musammi_id, marhalah, 'Halaqah Ujian', array['Shubuh'], academic_year_id
      from public.halaqah where id = ${ID.halaqah};
    insert into public.halaqah_student_memberships(organization_id, academic_year_id, halaqah_id, student_id, valid_from)
      values ('${ID.org}', ${ID.academicYear}, ${H2}, ${ID.santri1}, current_date - 10);`);
  await absen(HARI, ID.halaqah, ID.santri1, 'hadir');
  await absen(HARI, ID.halaqah, ID.santri2, 'alpa');
  await absen(HARI, H2, ID.santri1, 'izin');
  await absen(KEMARIN, ID.halaqah, ID.santri1, 'hadir');
});

test('analitik & tren: filter jenis halaqah mempersempit catatan; tanpa filter tetap berjalan seperti dulu', async () => {
  const semua = await as(db, ID.admin, () => one<any>(db, `select public.rpc_analitik_absensi($1::date, $2::date)`, [KEMARIN, HARI]));
  const total = (a: any) => a.status.reduce((s: number, x: any) => s + x.n, 0);
  // Paket 29: santri yang tercatat di dua halaqah pada sesi yang sama dihitung sekali
  assert.equal(total(semua), 3);
  const utama = await as(db, ID.admin, () => one<any>(db, `select public.rpc_analitik_absensi($1::date, $2::date, null, null, null, ' halaqah  utama ')`, [KEMARIN, HARI]));
  assert.equal(total(utama), 3);
  const ujian = await as(db, ID.admin, () => one<any>(db, `select public.rpc_analitik_absensi($1::date, $2::date, p_jenis => 'Halaqah Ujian')`, [KEMARIN, HARI]));
  assert.equal(total(ujian), 1);
  const tren = await as(db, ID.admin, () => rows<any>(`select * from public.rpc_tren_absensi($1::date, $2::date, 'hari', p_jenis => 'Halaqah Ujian')`, [KEMARIN, HARI]));
  assert.deepEqual(tren.map((t) => [t.status, t.n]), [['izin', 1]]);
});

test('tingkat 1: daftar sesi terbaru dulu, per catatan, dengan halaqah tercatat dan berhalaman', async () => {
  const d = await as(db, ID.admin, () => one<any>(db, `select public.rpc_analitik_sesi_daftar($1::date, $2::date)`, [KEMARIN, HARI]));
  assert.equal(d.total, 2);
  assert.deepEqual(d.baris.map((b: any) => b.tgl), [HARI, KEMARIN]);
  const hari = d.baris[0];
  assert.equal(hari.slot, 'Shubuh');
  assert.equal(hari.total, 2, 'Paket 29: santri di dua halaqah pada sesi yang sama dihitung sekali');
  assert.equal(hari.status.alpa, 1);
  assert.equal(Object.values(hari.status as Record<string, number>).reduce((a, b) => a + b, 0), 2);
  assert.deepEqual(hari.halaqah, { diharapkan: 2, tercatat: 2 });
  const hal2 = await as(db, ID.admin, () => one<any>(db, `select public.rpc_analitik_sesi_daftar($1::date, $2::date, p_batas => 1, p_lewati => 1)`, [KEMARIN, HARI]));
  assert.equal(hal2.total, 2);
  assert.deepEqual(hal2.baris.map((b: any) => b.tgl), [KEMARIN]);
  const ujian = await as(db, ID.admin, () => one<any>(db, `select public.rpc_analitik_sesi_daftar($1::date, $2::date, p_jenis => 'Halaqah Ujian')`, [KEMARIN, HARI]));
  assert.equal(ujian.total, 1);
  assert.deepEqual(ujian.baris[0].status, { izin: 1 });
  assert.deepEqual(ujian.baris[0].halaqah, { diharapkan: 1, tercatat: 1 });
});

test('tingkat 2 & 3: per kelas lalu daftar santri; jumlahnya cocok dengan tingkat 1', async () => {
  const k = await as(db, ID.admin, () => one<any>(db, `select public.rpc_analitik_sesi_kelas($1::date, 'Shubuh')`, [HARI]));
  const jumlah = k.kelas.reduce((s: number, x: any) => s + x.total, 0);
  assert.equal(jumlah, 2);
  assert.deepEqual(k.halaqah.belum, []);
  const kelas = k.kelas[0];
  const s = await as(db, ID.admin, () => rows<any>(`select * from public.rpc_analitik_sesi_santri($1::date, 'Shubuh', $2, $3)`, [HARI, kelas.marhalah, kelas.kelas]));
  assert.equal(s.length, kelas.total);
  assert.equal(s[0].hadir, false, 'yang tidak hadir di atas');
  assert.ok(s.every((x) => x.halaqah && x.musammi), 'halaqah & musammi terisi');
  await as(db, ID.admin, () => expectError(db.query(`select * from public.rpc_analitik_sesi_santri($1::date, 'Shubuh', null, null)`, [HARI]), /belum dipilih/));
});

test('hak akses: tanpa login ditolak; musammi hanya halaqah yang boleh ia catat', async () => {
  await expectError(db.query(`select public.rpc_analitik_sesi_daftar($1::date, $2::date)`, [KEMARIN, HARI]), /Akses ditolak/);
  const m = await as(db, ID.musammi, () => one<any>(db, `select public.rpc_analitik_sesi_daftar($1::date, $2::date)`, [KEMARIN, HARI]));
  assert.ok(m.total <= 2);
});

test('migrasi 2026_12_23_02 tercatat di daftar dan README', () => {
  assert.match(fs.readFileSync('lib/daftarMigrasi.ts', 'utf8'), /2026_12_23_02_analitik_sesi\.sql/);
  assert.match(fs.readFileSync('database/migrations/README.md', 'utf8'), /2026_12_23_02_analitik_sesi\.sql/);
});

test('teks musammi & salin ringkasan sesi', async () => {
  const { teksMusammi, teksRingkasanSesi } = await import('../../lib/riwayatSesi');
  const status = [
    { kode: 'hadir', nama: 'Hadir', urut: 1, hadir: true, n: 0, n_lalu: 0 },
    { kode: 'terlambat', nama: 'Terlambat', urut: 2, hadir: true, n: 0, n_lalu: 0 },
    { kode: 'alpa', nama: 'Alpa', urut: 5, hadir: false, n: 0, n_lalu: 0 },
  ];
  assert.equal(teksMusammi({ status: { terlambat: 5, hadir: 16 }, badal: 1 }, status), '16 hadir · 5 terlambat · 1 badal');
  assert.equal(teksMusammi(null, status), '');
  const teks = teksRingkasanSesi(
    { tgl: '2026-12-15', slot: 'Shubuh', nama: 'Shubuh', total: 4, hadir: 3, status: { hadir: 2, terlambat: 1, alpa: 1 }, halaqah: null, musammi: null },
    { kelas: [{ marhalah: 'Ulya', kelas: '1A', total: 4, hadir: 3, status: null }], musammi: { status: { hadir: 2 }, badal: 0 }, halaqah: { diharapkan: 2, tercatat: 1, belum: ['HUL009'] } },
    status);
  assert.equal(teks, 'Absensi Shubuh · Selasa, 15 Des 2026\nHadir 2 · Terlambat 1 · Alpa 1 (75% hadir)\nPer kelas (hadir/catatan): 1A 3/4\nMusammi\': 2 hadir\nBelum mengisi: HUL009');
});

test('tab Per sesi: riwayat di paling bawah; filter jenis halaqah dikirim ke server', () => {
  const tab = fs.readFileSync('pages/Laporan/analitik/TabSesi.tsx', 'utf8');
  assert.ok(tab.indexOf('<RiwayatSesi') > tab.indexOf('Rincian per sesi'), 'riwayat setelah rincian');
  assert.match(fs.readFileSync('pages/Laporan/analitik/bersama.tsx', 'utf8'), /p_jenis: f\.jenis \|\| null/);
  assert.match(fs.readFileSync('pages/Laporan/analitik/ModalTren.tsx', 'utf8'), /p_jenis: f\.jenis \|\| null/);
  assert.match(fs.readFileSync('pages/Laporan/LaporanRekapPage.tsx', 'utf8'), /<span>Jenis halaqah<\/span>/);
});
