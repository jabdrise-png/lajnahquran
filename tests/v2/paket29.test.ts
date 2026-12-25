/** Paket 29 · kelas santri ikut tahun aktif, analitik sekali per sesi + kelengkapan per jenis, predikat manual, kotak surat. */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, expectError, ID } from './helpers/db';
import { saringSurat } from '../../components/setoran/PilihSurat';

let db: PGlite;
const read = (p: string) => fs.readFileSync(p, 'utf8');
const HARI = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
const kelasSantri = async (id: number) => (await db.query<any>(`select kelas from public.santri where id = $1`, [id])).rows[0].kelas;

before(async () => { db = await buildTestDb(); });

test('A: enrollment aktif tahun aktif berubah → kelas santri ikut; tahun nonaktif tidak', async () => {
  await db.query(`insert into public.student_enrollments(organization_id, student_id, academic_year_id, marhalah, class_name, status)
    values ($1, $2, $3, 'MTW', '8A', 'active')`, [ID.org, ID.santri1, ID.academicYear]);
  assert.equal(await kelasSantri(ID.santri1), '8A');
  await db.query(`update public.student_enrollments set class_name = '8B', kelas = '8B' where student_id = $1`, [ID.santri1]);
  assert.equal(await kelasSantri(ID.santri1), '8B');
  // tahun lain (tidak aktif): kelas santri tidak berubah
  await db.query(`insert into public.academic_years(id, organization_id, name, active_semester, is_active) values (9002, $1, '2027/2028', 'Ganjil', false)`, [ID.org]);
  await db.query(`insert into public.student_enrollments(organization_id, student_id, academic_year_id, marhalah, class_name, status)
    values ($1, $2, 9002, 'MTW', '9A', 'active')`, [ID.org, ID.santri2]);
  assert.equal(await kelasSantri(ID.santri2), '7A');
  // tahun 9002 diaktifkan → ikut
  await db.query(`update public.academic_years set is_active = false where id = $1`, [ID.academicYear]);
  await db.query(`update public.academic_years set is_active = true where id = 9002`);
  assert.equal(await kelasSantri(ID.santri2), '9A');
  await db.query(`update public.academic_years set is_active = false where id = 9002`);
  await db.query(`update public.academic_years set is_active = true where id = $1`, [ID.academicYear]);
  assert.match(read('database/migrations/2026_12_24_04_paket29_kelas_analitik_predikat.sql'), /cadangan_kelas_santri_20261224/);
});

test('B: satu santri sekali per sesi; kelengkapan hanya jenis halaqah yang dipakai sesi itu', async () => {
  const H2 = 9721;
  await db.exec(`update public.halaqah set jenis = 'Halaqah Utama', waktu = array['Shubuh'] where id = ${ID.halaqah};
    insert into public.halaqah(id, organization_id, nama, musammi_id, marhalah, jenis, waktu, academic_year_id, is_active)
      select ${H2}, organization_id, 'Ujian-A', musammi_id, marhalah, 'Halaqah Ujian', array['Shubuh'], academic_year_id, false
      from public.halaqah where id = ${ID.halaqah};
    insert into public.halaqah_student_memberships(organization_id, academic_year_id, halaqah_id, student_id, valid_from)
      values ('${ID.org}', ${ID.academicYear}, ${H2}, ${ID.santri1}, current_date - 10);`);
  const absen = (h: number, s: number, st: string) => as(db, ID.admin, () => db.query(`select public.rpc_record_attendance($1::jsonb, 'uji')`,
    [JSON.stringify([{ peran: 'Santri', person_id: s, halaqah_id: h, date: HARI, waktu: 'Shubuh', status: st }])]));
  // hari ujian: hanya Halaqah Ujian (nonaktif kini) yang mengisi → tetap lengkap 1/1
  await absen(H2, ID.santri1, 'hadir');
  let d = await as(db, ID.admin, () => one<any>(db, `select public.rpc_analitik_sesi_daftar($1::date, $1::date)`, [HARI]));
  assert.deepEqual(d.baris[0].halaqah, { diharapkan: 1, tercatat: 1 });
  // halaqah utama juga mengisi: santri1 tetap dihitung sekali
  await absen(ID.halaqah, ID.santri1, 'hadir');
  await absen(ID.halaqah, ID.santri2, 'alpa');
  d = await as(db, ID.admin, () => one<any>(db, `select public.rpc_analitik_sesi_daftar($1::date, $1::date)`, [HARI]));
  assert.equal(d.baris[0].total, 2);
  assert.deepEqual(d.baris[0].halaqah, { diharapkan: 2, tercatat: 2 });
  const k = await as(db, ID.admin, () => one<any>(db, `select public.rpc_analitik_sesi_kelas($1::date, 'Shubuh')`, [HARI]));
  assert.equal(k.kelas.reduce((s: number, x: any) => s + x.total, 0), 2);
  assert.deepEqual(k.halaqah.belum, []);
});

test('C: predikat manual dari Tabel Kelancaran; hitungan sistem tetap tersimpan; predikat asing ditolak', async () => {
  const pred = (await db.query<any>(`select predicate from public.fluency_rules where organization_id = $1 and is_active order by sort_order`, [ID.org])).rows.map((r) => r.predicate);
  assert.ok(pred.length >= 2);
  const kirim = (manual: string | null, tgl: string) => as(db, ID.musammi, () => one<any>(db,
    `select public.rpc_submit_recitation_entry(p_santri_id => $1, p_halaqah_id => $2, p_recitation_date => $3::date, p_session_slot => 'Shubuh',
       p_kind => 'murojaah', p_surah_start_no => 36, p_ayah_start => 1, p_surah_end_no => 36, p_ayah_end => 20, p_predikat_manual => $4)`,
    [ID.santri2, ID.halaqah, tgl, manual]));
  const otomatis = await kirim(null, '2026-09-10');
  assert.equal(otomatis.predikat_manual, false);
  assert.equal(otomatis.predicate, otomatis.predikat_sistem);
  const lain = pred.find((p: string) => p !== otomatis.predicate);
  const manual = await kirim(` ${lain.toLowerCase()} `, '2026-09-11');
  assert.equal(manual.predicate, lain);
  assert.equal(manual.predikat_manual, true);
  assert.equal(manual.predikat_sistem, otomatis.predicate);
  const row = (await db.query<any>(`select predicate, predikat_sistem, predikat_manual from public.recitation_entries where id = $1`, [manual.id])).rows[0];
  assert.deepEqual(row, { predicate: lain, predikat_sistem: otomatis.predicate, predikat_manual: true });
  await expectError(kirim('Luar Biasa', '2026-09-12'), /tidak terdaftar di Tabel Kelancaran/);
});

test('D: kotak surat: ketik nomor atau sebagian nama', () => {
  assert.equal(saringSurat('36')[0], 36);
  assert.equal(saringSurat('baq')[0], 2);
  assert.equal(saringSurat('yasin')[0], 36);
  assert.equal(saringSurat('').length, 114);
  assert.deepEqual(saringSurat('zzz'), []);
  const f = read('components/setoran/FormSetoranRingkas.tsx');
  assert.match(f, /<PilihSurat /);
  assert.doesNotMatch(f, /SURAHS_DATA\.map\(\(x\) => <option/);
  assert.match(f, /BilahPredikat/);
});

test('E: tabel bisa digeser; menu samping ringkas di tablet', () => {
  assert.match(read('index.css'), /\.wadah-tabel \{ @apply relative overflow-x-auto/);
  assert.match(read('components/layouts/SaaSLayouts.tsx'), /useSidebarRingkas\(\)/);
  // judul tabel tidak tembus pandang (Pivot: kolom menempel tidak menumpuk dengan judul bulan)
  assert.match(read('index.css'), /\.tabel thead th \{ background-color: inherit; \}/);
  assert.doesNotMatch(read('pages/StudentProgress.tsx'), /hide-scrollbar/);
});

test('F: Sabqi & Manzil bukan bawaan terkunci; Ziyadah & Murojaah tetap; jenis bawaan waktu tidak bisa dihapus', async () => {
  const k = (await db.query<any>(`select code, is_system from public.recitation_kinds where organization_id = $1`, [ID.org])).rows;
  const sys = Object.fromEntries(k.map((r) => [r.code, r.is_system]));
  if ('sabqi' in sys) assert.equal(sys.sabqi, false);
  if ('manzil' in sys) assert.equal(sys.manzil, false);
  assert.equal(sys.ziyadah, true);
  assert.equal(sys.murojaah, true);
  assert.match(read('database/migrations/2026_12_24_04_paket29_kelas_analitik_predikat.sql'), /\(p_org, 'manzil',\s+'Manzil',\s+false, true,\s+6, false\)/);
  const panel = read('components/ReferensiLembagaPanel.tsx');
  assert.match(panel, /<Bawaan \/>/);
  assert.match(panel, /masih dipakai sebagai jenis setoran bawaan waktu/);
});

test('G: perapian HP/tablet (grid 1 kolom, kartu min-w-0, kotak isian 16 px, tab tanpa batang gulir)', () => {
  const css = read('index.css');
  assert.match(css, /\.card \{ @apply min-w-0/);
  assert.match(css, /select, textarea \{ font-size: 16px; \}/);
  assert.match(css, /\.tabs::-webkit-scrollbar \{ display: none; \}/);
  // tidak ada grid responsif tanpa kolom dasar (penyebab kartu melebar di HP)
  const glob = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? glob(`${d}/${e.name}`) : e.name.endsWith('.tsx') ? [`${d}/${e.name}`] : []);
  const salah: string[] = [];
  for (const f of [...glob('pages'), ...glob('components')]) {
    for (const m of read(f).matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)) {
      const t = (m[1] || m[2] || '').split(/\s+/);
      if (t.includes('grid') && t.some((x) => /^(sm|md|lg|xl|2xl):grid-cols-/.test(x)) && !t.some((x) => /^grid-cols-/.test(x))) salah.push(f);
    }
  }
  assert.deepEqual(salah, []);
  assert.match(read('lib/rute.ts'), /breadcrumb: \['', 'Beranda'\]/);
});
