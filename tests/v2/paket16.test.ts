/**
 * Paket 16 · urutan 2–5:
 *  2. Periode Evaluasi: nama otomatis, nama tanggal-saja & kembar ditolak, pembuat periode bulanan, jeda (libur).
 *  3. Laporan tahunan: pertumbuhan hafalan awal → akhir (hanya santri dengan data lengkap), per kelas, sebaran.
 *  4. Profil Capaian Santri: laju per bulan (26 hari halaqah), riwayat, proyeksi, pesan wali santri, PDF.
 *  5. Pindah kelas bertanggal + peran Wali Kelas (rpc_pindah_kelas, rpc_kelas_saya, rpc_manage_access_grant).
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, expectError, ID } from './helpers/db';
import { buatPola, cekNama, namaOtomatis, periksaPeriode } from '../../lib/periodeAlat';
import { pertumbuhanTahun } from '../../lib/pertumbuhanTahun';
import { pesanCapaian, profilSantri } from '../../lib/profilSantri';
import { labelPeriode } from '../../lib/cakupanLaporan';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const P = (id: string, name: string, start: string, end: string) => ({ id, academic_year_id: 1, name, start_date: start, end_date: end, needs_review: false });
const R = (period: string, santri: number, x: Record<string, unknown>) => ({
  id: `${period}-${santri}`, period_id: period, santri_id: santri, halaqah_id: 10, form_id: null,
  ziyadah_pages: null, murojaah_pages: null, total_pages: null, total_juz: null, kelancaran: null,
  hadir_count: null, kehadiran_total: null, kehadiran_persen: null, posisi_maju_surah: null, posisi_maju_ayah: null,
  posisi_mundur_surah: null, posisi_mundur_ayah: null, sumber: 'harian', overrides: {}, free_answers: {}, notes: null, ...x,
  // Paket 30: setara bulan memakai hari halaqah; fixture lama = satu sesi per hari
  hari_halaqah: (x.hari_halaqah ?? x.kehadiran_total ?? null) as number | null,
});

// ------------------------------------------------------------------ urutan 2
test('periode: nama otomatis dari tanggal; nama tanggal-saja & kembar ditolak; ubah diri sendiri boleh', () => {
  assert.equal(namaOtomatis('2026-11-01', '2026-11-30'), 'November 2026');
  assert.equal(namaOtomatis('2026-11-01', '2026-11-14'), '1–14 Nov 2026');
  const ada = [{ id: 'a', name: 'November 2026' }];
  assert.match(cekNama('30-11-2026', ada) || '', /tanggal/);
  assert.match(cekNama('november 2026', ada) || '', /sudah dipakai/);
  assert.equal(cekNama('November 2026', ada, 'a'), null, 'mengubah periode itu sendiri tidak dianggap kembar');
  assert.match(cekNama('  ', ada) || '', /wajib/);
});

test('periode: pembuat bulanan satu semester; periode yang sudah ada tidak dibuat ulang; ujung semester terpotong', () => {
  const ada = [P('okt', 'Oktober 2026', '2026-10-01', '2026-10-31')];
  const c = buatPola({ mulai: '2026-09-01', selesai: '2027-02-15' }, 'bulanan', ada as any);
  assert.deepEqual(c.map((x) => x.name), ['September 2026', 'Oktober 2026', 'November 2026', 'Desember 2026', 'Januari 2027', '1–15 Feb 2027']);
  assert.equal(c[1].bentrok?.id, 'okt');
  assert.equal(c[1].pakai, false);
  assert.ok(c.filter((x) => x.pakai).length === 5);
  assert.deepEqual(buatPola({ mulai: null, selesai: null }, 'bulanan', []), []);
});

test('periode: jeda antarperiode (libur) dan judul kembar dicatat, bukan galat', () => {
  const r = periksaPeriode([
    P('a', 'Juli 2026', '2026-07-01', '2026-07-31'), P('b', 'Juli 2026', '2026-09-01', '2026-09-30'), P('c', '30-10-2026', '2026-10-01', '2026-10-31'),
  ] as any, []);
  assert.deepEqual(r.jeda, [{ mulai: '2026-08-01', selesai: '2026-08-31', hari: 31 }]);
  assert.ok(r.catatan.get('a')!.some((x) => x.jenis === 'judul_kembar'));
  assert.ok(r.catatan.get('c')!.some((x) => x.jenis === 'judul_tanggal' && /Oktober 2026/.test(x.teks)));
});

test('halaman Periode: satu tombol "Tambah periode", pembuat sekaligus, ganti nama otomatis; simpan banyak sekaligus', () => {
  const src = read('components/evaluasi/PeriodeEvaluasiPanel.tsx');
  for (const x of ['Tambah periode', 'Buat sekaligus untuk satu semester', 'Ganti nama otomatis', 'Tanpa periode (libur)', 'cekNama(', 'simpanBanyakPeriode', 'ubahNamaPeriode', 'tabel-kartu']) assert.ok(src.includes(x), x);
  assert.doesNotMatch(src, /Dua pekanan|LABEL_POLA/, 'pola selain bulanan tidak ditampilkan');
  const hook = read('hooks/useSupabaseData.tsx');
  assert.match(hook, /const simpanBanyakPeriode = useCallback/);
  assert.match(hook, /const ubahNamaPeriode = useCallback/);
});

// ------------------------------------------------------------------ urutan 3
test('laporan tahunan: pertumbuhan hanya dari santri dengan data awal & akhir; baris kosong pemindahan data diabaikan', () => {
  const ps = [P('m', 'Maret 2026', '2026-03-01', '2026-03-31'), P('j', 'Juni 2026', '2026-06-01', '2026-06-30'), P('n', 'November 2026', '2026-11-01', '2026-11-30')];
  const recaps = [
    R('m', 1, { total_juz: 10 }), R('n', 1, { total_juz: 12.5 }),          // +2,5
    R('m', 2, { total_juz: 0 }), R('j', 2, { total_juz: 20, ziyadah_pages: 5 }), R('n', 2, { total_juz: 21 }), // baris 0 kosong diabaikan → 20 → 21
    R('n', 3, { total_juz: 5 }),                                             // hanya satu titik → tidak lengkap
    R('m', 4, { total_juz: 29 }), R('n', 4, { total_juz: 30 }),             // khatam tahun ini
  ];
  const santri = [
    { id: 1, nama: 'A', marhalah: 'Ulya', kelas: '1' }, { id: 2, nama: 'B', marhalah: 'Ulya', kelas: '1' },
    { id: 3, nama: 'C', marhalah: 'Ulya', kelas: '2' }, { id: 4, nama: 'D', marhalah: 'Ulya', kelas: '2' },
  ];
  const g = pertumbuhanTahun({ periode: ps as any, recaps: recaps as any, santri, label: labelPeriode });
  assert.deepEqual([g.lengkap, g.tidakLengkap, g.khatamBaru], [3, 1, 1]);
  assert.equal(g.perSantri.find((x) => x.santri_id === 2)!.awal, 20, 'baris 0 juz tanpa isian bukan posisi awal');
  assert.deepEqual([g.labelAwal, g.labelAkhir], ['Maret 2026', 'November 2026']);
  assert.equal(g.rataNaik, 1.5);
  assert.deepEqual(g.perKelas.map((k) => [k.kelas, k.n, k.naik]), [['Ulya 1', 2, 1.8], ['Ulya 2', 1, 1]]);
  assert.deepEqual(g.sebaran.map((x) => x.n), [0, 0, 2, 1, 0]);
});

test('laporan tahunan: "Satu tahun ajaran" memakai semua periode tahun itu (Paket 33: sebaran & pertumbuhan di halaman & PDF)', () => {
  const hal = read('pages/Laporan/LaporanMudirPage.tsx');
  assert.match(hal, /cakupan === 'periode' \? urutTahun\.filter/);
  assert.match(hal, /sebaranHafalan\(/);
  assert.match(hal, /pertumbuhanSantri\(/);
  const pdf = read('lib/laporanLembagaPdf.ts');
  assert.match(pdf, /Santri khatam di rentang ini/);
  assert.match(pdf, /Pertumbuhan hafalan terbaik/);
});

// ------------------------------------------------------------------ urutan 4
test('profil santri: per bulan = 26 hari halaqah, riwayat terbaru di atas, proyeksi, pesan wali santri', () => {
  const ps = [P('s', 'September 2026', '2026-09-01', '2026-09-30'), P('o', 'Oktober 2026', '2026-10-01', '2026-10-31')];
  const recaps = [
    R('s', 7, { ziyadah_pages: 10, murojaah_pages: 200, total_juz: 10, hadir_count: 13, kehadiran_total: 13 }),
    R('o', 7, { ziyadah_pages: 16, murojaah_pages: 260, total_juz: 10.8, hadir_count: 24, kehadiran_total: 26, notes: 'lancar' }),
    R('o', 8, { ziyadah_pages: 99 }),
  ];
  const p = profilSantri({ santriId: 7, periode: ps as any, recaps: recaps as any, namaHalaqah: () => 'H1', target_hafalan: 12, sisaBulan: 2 });
  assert.equal(p.riwayat[0].label, 'Oktober 2026');
  assert.equal(p.riwayat[0].catatan, 'lancar');
  // (10 + 16) halaman dalam 39 hari halaqah → 26 ÷ 39 × 26 = 17,3 per bulan
  assert.equal(p.ziyadah_per_bulan, 17.3);
  assert.equal(p.murojaah_juz_per_bulan, 15.3); // 460 hal ÷ 1,5 bulan ÷ 20
  assert.equal(p.kehadiran, 95);
  assert.equal(p.total_juz, 10.8);
  assert.equal(p.proyeksi?.status, 'diperkirakan_tercapai');
  const pesan = pesanCapaian('Zaid', '2026/2027', p, 'Diperkirakan tercapai');
  assert.match(pesan, /ananda Zaid/);
  assert.match(pesan, /Total hafalan: 10,8 juz \(target 12 juz · diperkirakan tercapai\)/);
  assert.match(pesan, /Periode terakhir \(Oktober 2026\)/);
});

test('profil santri: PDF tegak terbentuk', async () => {
  const { buatPdfProfil } = await import('../../lib/profilSantriPdf');
  const ps = [P('s', 'September 2026', '2026-09-01', '2026-09-30'), P('o', 'Oktober 2026', '2026-10-01', '2026-10-31')];
  const prof = profilSantri({ santriId: 7, periode: ps as any, recaps: [R('s', 7, { ziyadah_pages: 10, total_juz: 10, kehadiran_total: 26, hadir_count: 26 }), R('o', 7, { ziyadah_pages: 12, total_juz: 10.6, kehadiran_total: 26, hadir_count: 25 })] as any, namaHalaqah: () => 'H1', target_hafalan: 12, sisaBulan: 3 });
  const doc = buatPdfProfil({ lembaga: 'Lembaga Uji', nama: 'Zaid', identitas: 'Ulya · Kelas 1', tahun: '2026/2027', semester: 'Ganjil', prof, ujian: [], riwayat: [{ jenis: 'Kelas', nama: 'Ulya 1', mulai: '2026-07-01', sampai: null }] });
  assert.ok(doc.getNumberOfPages() >= 1);
  assert.ok(doc.output('arraybuffer').byteLength > 2000);
});

test('profil santri: rute /app/capaian/:id, tautan dari Santri, Laporan Lembaga & Progres Evaluasi', () => {
  assert.match(read('App.tsx'), /path="capaian\/:studentId" element={<ProfilCapaianSantriPage \/>}/);
  const rute = read('lib/rute.ts');
  assert.match(rute, /path: '\/app\/capaian',\s*pageKey: 'ProfilCapaian'/);
  assert.match(read('lib/permissions.ts'), /startsWith\('\/app\/capaian\/'\)/);
  assert.match(read('pages/DataMaster/SantriPage.tsx'), /\/app\/capaian\/\$\{s\.id\}/);
  assert.match(read('pages/Laporan/mudir/BagianMudir.tsx'), /\/app\/capaian\/\$\{s\.santri_id\}/);
  const progres = read('pages/Evaluasi/ProgresEvaluasiPage.tsx');
  assert.match(progres, /<ProfilCapaianSantriPage santriId=/);
  assert.doesNotMatch(progres, /SantriDetailProgressView/);
});

// ------------------------------------------------------------------ urutan 5 (database)
let db: PGlite;
const KA = '55555555-5555-5555-5555-5555555555a1';
const KB = '55555555-5555-5555-5555-5555555555b1';
before(async () => {
  db = await buildTestDb();
  await db.exec(`
    insert into public.master_kelas_relasi(id, organization_id, marhalah_id, nama_kelas) values
      ('${KA}', '${ID.org}', '${ID.marhalah}', '1A'), ('${KB}', '${ID.org}', '${ID.marhalah}', '1B');
    insert into public.student_enrollments(organization_id, student_id, academic_year_id, kelas_id, marhalah_id, class_name, status)
      values ('${ID.org}', ${ID.santri1}, ${ID.academicYear}, '${KA}', '${ID.marhalah}', '1A', 'active'),
             ('${ID.org}', ${ID.santri2}, ${ID.academicYear}, '${KA}', '${ID.marhalah}', '1A', 'active');
    insert into public.wali_kelas(organization_id, nama, marhalah, kelas, academic_year_id, kelas_id, user_id)
      values ('${ID.org}', 'Ust. Wali A', 'Ulya', '1A', ${ID.academicYear}, '${KA}', '${ID.admin2}');
    insert into public.access_grants(user_id, organization_id, role, status) values ('${ID.admin2}', '${ID.org}', 'wali_kelas', 'active');
  `);
});

const PINDAH = `select public.rpc_pindah_kelas($1::bigint, $2::uuid, $3::date, $4, $5::bigint)`;

test('pindah kelas: hanya admin; riwayat lama ditutup H-1; pendaftaran & data santri ikut berubah; audit tercatat', async () => {
  await as(db, ID.musammi, () => expectError(db.query(PINDAH, [ID.santri1, KB, '2026-12-01', null, ID.academicYear]), /Hanya admin/));
  await as(db, ID.admin2, () => expectError(db.query(PINDAH, [ID.santri1, KB, '2026-12-01', null, ID.academicYear]), /Hanya admin/));
  await as(db, ID.admin, async () => {
    await expectError(db.query(PINDAH, [ID.santri1, KB, '2999-01-01', null, ID.academicYear]), /masa depan/);
    await expectError(db.query(PINDAH, [ID.santri1, KA, '2026-12-01', null, ID.academicYear]), /sudah berada di kelas ini/);
    const r = await one<any>(db, PINDAH, [ID.santri1, KB, '2026-12-01', 'naik percepatan', ID.academicYear]);
    assert.equal(r.kelas, '1B');
  });
  const riw = (await db.query<any>(`select class_name, berlaku_mulai::text m, berlaku_sampai::text s from public.riwayat_kelas_santri where student_id = $1 order by berlaku_mulai`, [ID.santri1])).rows;
  assert.equal(riw.length, 2);
  assert.deepEqual([riw[0].class_name, riw[0].s], ['1A', '2026-11-30']);
  assert.deepEqual([riw[1].class_name, riw[1].m, riw[1].s], ['1B', '2026-12-01', null]);
  assert.equal(await one(db, `select class_name from public.student_enrollments where student_id = $1`, [ID.santri1]), '1B');
  assert.equal(await one(db, `select kelas from public.santri where id = $1`, [ID.santri1]), '1B');
  assert.equal(await one<number>(db, `select count(*)::int from public.audit_logs where action = 'santri.pindah_kelas'`), 1);
  await as(db, ID.admin, () => expectError(db.query(PINDAH, [ID.santri1, KA, '2026-11-15', null, ID.academicYear]), /harus setelah/));
  // tulis langsung ke tabel riwayat ditolak
  await as(db, ID.admin, () => expectError(db.query(`insert into public.riwayat_kelas_santri(organization_id, student_id, academic_year_id, berlaku_mulai) values ($1, $2, $3, current_date)`, [ID.org, ID.santri1, ID.academicYear]), /permission|denied|izin/i));
  const lihat = await as(db, ID.musammi, async () => (await db.query<any>(`select * from public.rpc_riwayat_kelas_santri($1)`, [ID.santri1])).rows);
  assert.equal(lihat.length, 2);
});

test('wali kelas: Kelas Saya hanya santri kelasnya; santri yang pindah keluar tetap terlihat sampai tanggal pindah', async () => {
  const d = await as(db, ID.admin2, () => one<any>(db, `select public.rpc_kelas_saya(null)`));
  assert.equal(d.wali.nama, 'Ust. Wali A');
  const s = Object.fromEntries(d.santri.map((x: any) => [x.id, x]));
  assert.ok(s[ID.santri2], 'santri kelas 1A');
  assert.equal(s[ID.santri1].sampai, '2026-11-30', 'santri yang pindah ke 1B terlihat sampai H-1');
  assert.ok(Array.isArray(d.periode) && Array.isArray(d.recaps) && Array.isArray(d.ujian));
  // akun tanpa tautan wali kelas
  const kosong = await as(db, ID.musammi, () => one<any>(db, `select public.rpc_kelas_saya(null)`));
  assert.equal(kosong.wali, null);
  // grant ditangguhkan → tidak ada data
  await db.exec(`update public.access_grants set status = 'suspended' where user_id = '${ID.admin2}' and role = 'wali_kelas'`);
  const tangguh = await as(db, ID.admin2, () => one<any>(db, `select public.rpc_kelas_saya(null)`));
  assert.equal(tangguh.wali, null);
  await db.exec(`update public.access_grants set status = 'active' where user_id = '${ID.admin2}' and role = 'wali_kelas'`);
});

test('wali kelas: peran aktif; admin lembaga boleh mengelola grant Wali Kelas, tetap tidak boleh Admin', async () => {
  assert.equal(await one(db, `select is_active from public.roles where code = 'wali_kelas'`), true);
  const g = await one<string>(db, `select id::text from public.access_grants where user_id = $1 and role = 'wali_kelas'`, [ID.admin2]);
  await as(db, ID.admin, () => db.query(`select public.rpc_manage_access_grant($1::uuid, null, $2::uuid, 'wali_kelas', 'suspended', 'uji')`, [g, ID.org]));
  assert.equal(await one(db, `select status from public.access_grants where id = $1`, [g]), 'suspended');
  await as(db, ID.admin, () => expectError(db.query(`select public.rpc_manage_access_grant(null, $1::uuid, $2::uuid, 'admin', 'active', 'x')`, [ID.admin2, ID.org]), /Forbidden/));
});

test('wali kelas di aplikasi: peran kanonik, kerangka sendiri, rute Kelas Saya, undangan bertaut', () => {
  assert.match(read('lib/rute.ts'), /export type CanonicalRole = 'superadmin' \| 'admin' \| 'musammi' \| 'wali_kelas'/);
  assert.match(read('lib/permissions.ts'), /r === 'wali_kelas'/);
  assert.match(read('lib/rute.ts'), /path: '\/app\/kelas-saya',\s*pageKey: 'KelasSaya',[\s\S]*?roles: \['wali_kelas'\]/);
  const lay = read('components/layouts/SaaSLayouts.tsx');
  assert.match(lay, /isWaliKelasShell/);
  assert.match(lay, /<Navigate to="\/app\/kelas-saya" replace \/>/);
  const kelas = read('pages/WaliKelas/KelasSayaPage.tsx');
  assert.match(kelas, /rpc\('rpc_kelas_saya'/);
  assert.doesNotMatch(kelas, /useSupabaseData\(/, 'wali kelas tidak memakai pemuat data lembaga');
  const api = read('api/invitations.ts');
  assert.match(api, /requestedRole !== "musammi" && requestedRole !== "wali_kelas"/);
  assert.match(api, /from\("wali_kelas"\)\s*\.update\(\{ user_id: targetUserId \}\)/);
  assert.match(read('pages/DataMaster/WaliKelasPage.tsx'), /<UndangWaliKelasDialog /);
  assert.match(read('database/migrations/2026_12_13_01_pindah_kelas_wali_kelas.sql'), /catat_migrasi\('2026_12_13_01_pindah_kelas_wali_kelas.sql'\)/);
});
