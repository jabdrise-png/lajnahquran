/** Paket 30 · hari halaqah (bulan setara), santri di halaqah (Beranda), format angka, tanggal impor, draf HP, privasi/syarat. */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, ID } from './helpers/db';
import { bulanSetara, HARI_HALAQAH_SEBULAN } from '../../lib/cakupanLaporan';
import { tampilNilai } from '../../lib/ujian';
import { normalTanggal } from '../../lib/imporData';

let db: PGlite;
const read = (p: string) => fs.readFileSync(p, 'utf8');

before(async () => { db = await buildTestDb(); });

test('A: hari halaqah = jumlah HARI tercatat, bukan sesi (3 sesi sehari = 1 hari)', async () => {
  const absen = (tgl: string, waktu: string) => as(db, ID.admin, () => db.query(`select public.rpc_record_attendance($1::jsonb, 'uji')`,
    [JSON.stringify([{ peran: 'Santri', person_id: ID.santri1, halaqah_id: ID.halaqah, date: tgl, waktu, status: 'hadir' }])]));
  for (const w of ['Shubuh', 'Ashar', 'Maghrib']) await absen('2026-08-03', w);
  await absen('2026-08-04', 'Shubuh');
  const n = await one<number>(db, `select public.fn_hari_halaqah_santri($1, $2, '2026-08-01', '2026-08-31')`, [ID.org, ID.santri1]);
  assert.equal(Number(n), 2);
  const p = await one<number>(db, `insert into public.evaluation_periods(organization_id, academic_year_id, name, start_date, end_date)
    values ($1, $2, 'Agustus uji', '2026-08-01', '2026-08-31') returning id`, [ID.org, ID.academicYear]);
  await db.query(`insert into public.period_recaps(organization_id, period_id, santri_id, halaqah_id, hadir_count, kehadiran_total, sumber)
    values ($1, $2, $3, $4, 4, 4, 'harian')`, [ID.org, p, ID.santri1, ID.halaqah]);
  const hari = await one<number>(db, `select hari_halaqah from public.period_recaps where period_id = $1 and santri_id = $2`, [p, ID.santri1]);
  assert.equal(Number(hari), 2, 'trigger mengisi hari_halaqah');
  const sql = read('database/migrations/2026_12_25_01_paket30_audit_lanjutan.sql');
  assert.match(sql, /'hari_halaqah', r\.hari_halaqah/, 'rpc_kelas_saya mengirim hari_halaqah');
});

test('A: bulan setara memakai hari halaqah; tanpa itu → panjang periode ÷ 30 (bukan jumlah sesi)', () => {
  assert.equal(HARI_HALAQAH_SEBULAN, 26);
  // 26 hari, 78 sesi (3 per hari) → tetap 1 bulan
  assert.equal(bulanSetara({ kehadiran_total: 78, hari_halaqah: 26 }, undefined).b, 1);
  assert.equal(bulanSetara({ kehadiran_total: 78 }, { start_date: '2026-11-01', end_date: '2026-11-30' }).b, 1);
  assert.equal(bulanSetara({ kehadiran_total: 78 }, undefined).b, 1);
});

test('B: KPI Beranda menghitung santri yang benar-benar ada di halaqah aktif', async () => {
  const k = await as(db, ID.admin, () => one<any>(db, `select public.rpc_dashboard_kpi($1, 30, '2026-11-15'::date)`, [ID.academicYear]));
  assert.equal(typeof k.santri_di_halaqah, 'number');
  assert.equal(k.santri_di_halaqah, 2);
  assert.ok(k.santri_di_halaqah <= k.total_santri_aktif);
});

test('#9: angka berformat Indonesia, tanggal impor mustahil ditolak', () => {
  assert.equal(tampilNilai(87.5), '87,5');
  assert.equal(tampilNilai(90), '90');
  assert.equal(tampilNilai(null), '-');
  assert.equal(normalTanggal('31/12/2012'), '2012-12-31');
  assert.equal(normalTanggal('2012-05-01'), '2012-05-01');
  assert.equal(normalTanggal('01/13/2012'), null, 'bulan 13');
  assert.equal(normalTanggal('31/02/2012'), null, '31 Februari');
  assert.equal(normalTanggal('2012-02-30'), null);
});

test('A1: draf di HP tersimpan dan bisa dihapus (localStorage)', async () => {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k), key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  };
  const { bacaDraf, tulisDraf } = await import('../../lib/drafHp');
  tulisDraf('absen:1:2026-12-25:Shubuh', { a: 'hadir' });
  assert.deepEqual(bacaDraf('absen:1:2026-12-25:Shubuh'), { a: 'hadir' });
  tulisDraf('absen:1:2026-12-25:Shubuh', null);
  assert.equal(bacaDraf('absen:1:2026-12-25:Shubuh'), null);
  for (const f of ['components/musammi/MusammiAbsensi.tsx', 'components/absensi/AbsensiHalaqahCard.tsx', 'components/setoran/FormSetoranRingkas.tsx']) {
    assert.match(read(f), /useDrafHp\(/, f);
  }
});

test('#7: kebijakan privasi memuat AI, lokasi server, masa simpan, kebocoran, kontak; ada Syarat Layanan', () => {
  const p = read('pages/KebijakanPrivasiPage.tsx');
  for (const kata of ['Gemini', 'Singapura', 'MASA_SIMPAN_HARI', '3 × 24 jam', 'KONTAK_WA', '/syarat']) assert.ok(p.includes(kata), kata);
  assert.match(read('App.tsx'), /path="\/syarat"/);
  assert.match(read('pages/SyaratLayananPage.tsx'), /pemroses data/);
  assert.deepEqual(JSON.parse(read('vercel.json')).regions, ['sin1']);
});

test('Langkah awal: status dari data; Telegram opsional; cukup satu musammi\' punya akun (Paket 33)', async () => {
  const { hitungLangkah, ringkasLangkah } = await import('../../lib/langkahAwal');
  const dasar = {
    orgName: 'Ma\'had', orgLogo: 'logo.png', tahunAktif: { id: 1, name: '2026/2027' }, jumlahKelas: 3, jumlahSantri: 10,
    musammi: [{ id: 1, user_id: 'u1' }, { id: 2, user_id: null }],
    halaqah: [{ musammiId: 1, jumlahAnggota: 5, jumlahWaktu: 2 }],
    jumlahPeriode: 2, jumlahTarget: 3, telegramTersambung: false, adaAbsensi: true,
  };
  let r = ringkasLangkah(hitungLangkah(dasar));
  assert.equal(r.semuaWajibSelesai, true, 'musammi 2 tidak memegang halaqah; Telegram opsional');
  assert.equal(r.selesai, 8);
  // Paket 33: musammi' 2 memegang halaqah tanpa akun → tetap selesai (minimal satu sudah punya akun)
  const l2 = hitungLangkah({ ...dasar, halaqah: [...dasar.halaqah, { musammiId: 2, jumlahAnggota: 3, jumlahWaktu: 1 }] });
  r = ringkasLangkah(l2);
  assert.equal(r.semuaWajibSelesai, true);
  assert.match(String(l2.find((x) => x.id === 'musammi')?.info), /2 musammi' · 1 punya akun · 1 belum/);
  // belum ada satu pun yang punya akun → belum selesai
  r = ringkasLangkah(hitungLangkah({ ...dasar, musammi: [{ id: 1, user_id: null }, { id: 2, user_id: null }] }));
  assert.equal(r.semuaWajibSelesai, false);
  assert.equal(r.berikutnya?.id, 'musammi');
  const kosong = ringkasLangkah(hitungLangkah({ ...dasar, orgLogo: null, tahunAktif: null, jumlahKelas: 0, jumlahSantri: 0, musammi: [], halaqah: [], jumlahPeriode: 0, jumlahTarget: 0, adaAbsensi: false }));
  assert.equal(kosong.selesai, 0);
  assert.equal(kosong.berikutnya?.id, 'profil');
  assert.match(read('pages/Dashboard.tsx'), /<LangkahAwal \/>/);
});

test('Analitik nilai: nilai tertinggi per periode, tren per marhalah, KKM, perubahan', async () => {
  const { hitungAnalitikNilai } = await import('../../lib/analitikNilai');
  const pc = (sid: number, per: string, nilai: number, no = 1, remedial = false) => ({
    id: `${sid}-${per}-${no}`, santri_id: sid, exam_type: 'monthly', academic_year_id: 1, semester_name: 'Ganjil', period_id: per,
    attempt_no: no, is_remedial: remedial, materi_juz: null, juz_scores: [], final_score: nilai, predikat: null, passed: null, notes: null, status: 'valid',
  });
  const h = hitungAnalitikNilai({
    santri: [{ id: 1, nama: 'A', kelas: '1A', marhalah: 'Wustho' }, { id: 2, nama: 'B', kelas: '2A', marhalah: 'Ulya' }],
    halaqahSantri: new Map([[1, 'H1'], [2, 'H2']]),
    periode: [{ id: 'p2', academic_year_id: 1, semester: 'Ganjil', ke: 2, label: 'Sep' }, { id: 'p1', academic_year_id: 1, semester: 'Ganjil', ke: 1, label: 'Agu' }],
    percobaan: [pc(1, 'p1', 60), pc(1, 'p1', 80, 2, true), pc(1, 'p2', 90), pc(2, 'p1', 85), pc(2, 'p2', 70)] as any,
    kkm: 75, nilaiAkhir: new Map([[1, { nilai: 88, predikat: 'Jayyid Jiddan' }], [2, { nilai: 72, predikat: 'Maqbul' }]]), jumlahTerbit: 1,
  });
  assert.deepEqual(h.tren.map((t) => t.label), ['Agu', 'Sep']);
  assert.equal(h.tren[0].nilai.Wustho, 80, 'remedial 80 menggantikan 60');
  assert.equal(h.rataTerakhir, 80);
  assert.equal(h.selisih, -2.5);
  assert.deepEqual([h.diuji, h.lulus], [2, 1]);
  assert.deepEqual([h.belumLulusAwal, h.sudahRemedial], [2, 1], 'A (60) sudah diulang, B (70) belum');
  assert.deepEqual(h.perHalaqah.map((x) => x.nama), ['H1', 'H2']);
  assert.deepEqual(h.predikat.map((p) => p.nama), ['Jayyid Jiddan', 'Belum lulus']);
  assert.deepEqual([h.naik[0].nama, h.naik[0].beda, h.turun[0].nama, h.turun[0].beda], ['A', 10, 'B', -15]);
  assert.match(read('pages/UjianRaport/RekapNilaiPage.tsx'), /Analitik nilai/);
});

test('Cek keaslian raport: tiga keadaan, bahasa sehari-hari, memakai academic_year_name', async () => {
  const src = read('pages/VerifyReportPage.tsx');
  assert.match(src, /h\.valid \? 'asli' : h\.is_superseded \? 'lama' : 'tidak'/);
  for (const k of ['Raport asli', 'Versi lama', 'Tidak ditemukan', 'Detail teknis']) assert.ok(src.includes(k), k);
  assert.match(src, /academic_year_name/);
  assert.doesNotMatch(src, /TERBIT RESMI|Amendment Reason/);
});
