/**
 * Paket 20 · Wali kelas (grafik, murojaah, santri aktif, PDF) · Halaqah (arsip = keluarkan santri,
 * pulihkan, satu jenis satu halaqah, tambah santri, tanggal) · Impor halaqah · rapikan data lama.
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, expectError, ID } from './helpers/db';
import { dataDariKelasSaya, keadaanKelas, perluPerhatian, murojaahKurang, sebaranStatus, rataTargetMurojaah, type DataKelasSaya } from '../../lib/kelasSaya';
import { buatPdfKelas } from '../../lib/kelasSayaPdf';
import { profilSantri } from '../../lib/profilSantri';
import { rencanaAnggota } from '../../lib/rencanaAnggota';
import { periksaHalaqah } from '../../lib/imporHalaqah';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const KA = '55555555-5555-5555-5555-5555555555c1';
let db: PGlite;
let hariIni: string; let kemarin: string; let besok: string;
const tgl = (sql: string) => one<string>(db, `select (${sql})::text`);
const anggota = async (sid: number) => (await db.query<any>(
  `select halaqah_id, status, valid_from::text vf, valid_to::text vt from public.halaqah_student_memberships where student_id = $1 order by created_at, valid_from`, [sid])).rows;

before(async () => {
  db = await buildTestDb();
  hariIni = await tgl(`public.fn_hari_ini_lembaga('${ID.org}')`);
  kemarin = await tgl(`public.fn_hari_ini_lembaga('${ID.org}') - 1`);
  besok = await tgl(`public.fn_hari_ini_lembaga('${ID.org}') + 1`);
  await db.exec(`
    insert into public.santri(id, organization_id, nama, marhalah, kelas, kode, status, marhalah_id) values
      (9303, '${ID.org}', 'Santri Tiga', 'MTW', '7A', 'S-003', 'active', '${ID.marhalah}'),
      (9304, '${ID.org}', 'Santri Arsip', 'MTW', '7A', 'S-004', 'inactive', '${ID.marhalah}');
    insert into public.halaqah(id, organization_id, nama, musammi_id, marhalah, jenis, waktu, academic_year_id, marhalah_id) values
      (9202, '${ID.org}', 'Halaqah Dua', 9101, 'MTW', 'Reguler', array['Shubuh'], 9001, '${ID.marhalah}'),
      (9203, '${ID.org}', 'Halaqah Murojaah', 9101, 'MTW', 'Murojaah', array['Isya'], 9001, '${ID.marhalah}');
    update public.halaqah_student_memberships set valid_from = date '2026-07-01' where halaqah_id = 9201;
  `);
});

// ---------------------------------------------------------------- wali kelas
test('Kelas Saya: santri non-aktif tidak tampil (server & pengaman di aplikasi)', async () => {
  await db.exec(`
    insert into public.master_kelas_relasi(id, organization_id, marhalah_id, nama_kelas) values ('${KA}', '${ID.org}', '${ID.marhalah}', '7A');
    insert into public.student_enrollments(organization_id, student_id, academic_year_id, kelas_id, marhalah_id, class_name, status)
      values ('${ID.org}', ${ID.santri1}, ${ID.academicYear}, '${KA}', '${ID.marhalah}', '7A', 'active'),
             ('${ID.org}', 9304, ${ID.academicYear}, '${KA}', '${ID.marhalah}', '7A', 'active');
    insert into public.wali_kelas(organization_id, nama, marhalah, kelas, academic_year_id, kelas_id, user_id)
      values ('${ID.org}', 'Ust. Wali 7A', 'MTW', '7A', ${ID.academicYear}, '${KA}', '${ID.admin2}');
    insert into public.access_grants(user_id, organization_id, role, status) values ('${ID.admin2}', '${ID.org}', 'wali_kelas', 'active');
  `);
  const d = await as(db, ID.admin2, () => one<DataKelasSaya>(db, `select public.rpc_kelas_saya(null)`));
  assert.deepEqual(d.santri!.map((s) => s.id), [ID.santri1]);
  const lokal = dataDariKelasSaya({ ...d, santri: [...d.santri!, { id: 1, nama: 'X', status: 'inactive', mulai: null, sampai: null } as never] });
  assert.deepEqual(lokal.santri.map((s) => s.id), [ID.santri1]);
});

const baris = (o: Record<string, unknown>) => ({ santri_id: 1, nama: 'A', terekap: true, proyeksi: null, murojaah_juz_per_bulan: null, target_murojaah: null, ...o }) as never;
test('Perlu perhatian tidak dipenuhi murojaah; murojaah kurang ditandai di baris; sebaran & target rata-rata', () => {
  const x = baris({ murojaah_juz_per_bulan: 3, target_murojaah: 20 });
  assert.equal(murojaahKurang(x), true);
  assert.equal(perluPerhatian(x), false);
  assert.equal(perluPerhatian(baris({ terekap: false })), true);
  assert.equal(perluPerhatian(baris({ proyeksi: { status: 'diperkirakan_belum' } })), true);
  const n = sebaranStatus([baris({ proyeksi: { status: 'tercapai' } }), baris({ terekap: false }), baris({ proyeksi: { status: 'diperkirakan_tercapai' } })]);
  assert.deepEqual([n.tercapai, n.direkap, n.jalur], [1, 1, 1]);
  assert.equal(rataTargetMurojaah([baris({ target_murojaah: 20 }), baris({ target_murojaah: 10 }), baris({})]), 15);
});

test('Kelas Saya: pilihan Ganjil/Genap/Setahun, tren berisi rata-rata hafalan, grafik & kolom murojaah', () => {
  const d = {
    wali: { id: 1, nama: 'W', kelas: '7A', marhalah: 'MTW', kelas_id: KA }, tahun: { id: 1, name: '2026/2027' },
    semesters: [{ academic_year_id: 1, name: 'Ganjil', start_date: '2026-07-01', end_date: '2026-12-31' }, { academic_year_id: 1, name: 'Genap', start_date: '2027-01-01', end_date: '2027-06-30' }],
    santri: [{ id: 1, nama: 'A', marhalah: 'MTW', kelas: '7A', mulai: null, sampai: null }],
    periode: [{ id: 'p1', academic_year_id: 1, name: 'Okt', start_date: '2026-10-01', end_date: '2026-10-31' }, { id: 'p2', academic_year_id: 1, name: 'Nov', start_date: '2026-11-01', end_date: '2026-11-30' }],
    recaps: [{ id: 'r1', period_id: 'p1', santri_id: 1, halaqah_id: 5, total_juz: 3, ziyadah_pages: 10, murojaah_pages: 40, hadir_count: 20, kehadiran_total: 26 },
             { id: 'r2', period_id: 'p2', santri_id: 1, halaqah_id: 5, total_juz: 3.5, ziyadah_pages: 10, murojaah_pages: 60, hadir_count: 26, kehadiran_total: 26 }],
    halaqah: [{ id: 5, nama: 'H' }], anggota: [{ halaqah_id: 5, student_id: 1, status: 'active', valid_from: '2026-07-01', valid_to: null }],
  } as unknown as DataKelasSaya;
  const data = dataDariKelasSaya(d);
  const g = keadaanKelas(data, '2026-12-14', 'Ganjil');
  assert.equal(g.rentang, 'Ganjil');
  assert.equal(g.rekapTerakhir, 'Nov');
  assert.deepEqual(g.analisis!.tren.map((t) => t.rata_total_juz), [3, 3.5]);
  assert.equal(keadaanKelas(data, '2026-12-14', 'Genap').alasan?.judul, 'Belum ada periode evaluasi di semester genap');
  assert.ok(keadaanKelas(data, '2026-12-14', 'Tahun').analisis);
  const ui = read('pages/WaliKelas/KelasSayaPage.tsx');
  for (const x of ['Semester Ganjil', 'Murojaah per bulan', 'Murojaah/bln', 'SERI_TREN.hafalan', 'SERI_TREN.murojaah', 'buatPdfKelas', 'SebaranStatus']) assert.ok(ui.includes(x) || read('lib/kelasSaya.ts').includes(x), x);

  // PDF kelas benar-benar terbentuk
  const doc = buatPdfKelas({ lembaga: 'L', kelas: 'MTW 7A', wali: 'W', tahun: '2026/2027', rentang: 'Semester Ganjil', rekapTerakhir: 'Nov', a: g.analisis!, tanpaHalaqah: [], kop: null });
  assert.ok(doc.getNumberOfPages() >= 1);
  assert.ok(doc.output('arraybuffer').byteLength > 3000);

  // profil: murojaah setara juz per bulan per periode untuk grafik
  const prof = profilSantri({ santriId: 1, periode: data.periode, recaps: data.recaps, namaHalaqah: () => 'H', target_hafalan: null, sisaBulan: null });
  assert.ok(prof.grafik.every((x) => x.murojaah_juz_bln !== null && x.murojaah_juz_bln > 0));
  const pr = read('pages/Laporan/ProfilCapaianSantri.tsx');
  assert.match(pr, /Murojaah per periode/); assert.match(pr, /Kehadiran per periode/); assert.match(pr, /targetMurojaahSantri/);
});

// ---------------------------------------------------------------- anggota halaqah
test('Atur anggota: santri baru tersimpan; jenis sama dipindahkan (H-1); jenis lain tetap; keluar', async () => {
  // santri 9303 baru → Halaqah Murojaah (jenis lain dari 9201)
  await as(db, ID.admin, () => db.query(`select public.rpc_atur_anggota_halaqah(9203, array[9303, ${ID.santri1}]::bigint[], '{}', $1::date)`, [hariIni]));
  // santri1 → Halaqah Dua (jenis SAMA dengan 9201): pindah
  const r = await as(db, ID.admin, () => one<any>(db, `select public.rpc_atur_anggota_halaqah(9202, array[${ID.santri1}]::bigint[], '{}', $1::date)`, [hariIni]));
  assert.deepEqual([r.ditambah, r.dipindah], [1, 1]);
  const a = await anggota(ID.santri1);
  const di = (h: number) => a.filter((x) => x.halaqah_id === h);
  assert.deepEqual(di(9201).map((x) => [x.status, x.vt]), [['transferred', kemarin]]);
  assert.deepEqual(di(9202).map((x) => [x.status, x.vf, x.vt]), [['active', hariIni, null]]);
  assert.deepEqual(di(9203).map((x) => [x.status, x.vt]), [['active', null]], 'jenis berbeda tidak tersentuh');
  // keluarkan santri2 dari 9201
  await as(db, ID.admin, () => db.query(`select public.rpc_atur_anggota_halaqah(9201, '{}', array[${ID.santri2}]::bigint[], $1::date)`, [hariIni]));
  assert.equal((await anggota(ID.santri2)).find((x) => x.halaqah_id === 9201)!.status, 'removed');
});

test('Atur anggota: tanggal masa depan, santri non-aktif, dan halaqah arsip ditolak; bukan admin ditolak', async () => {
  await expectError(as(db, ID.admin, () => db.query(`select public.rpc_atur_anggota_halaqah(9202, array[9303]::bigint[], '{}', $1::date)`, [besok])), /tidak boleh setelah hari ini/);
  await expectError(as(db, ID.admin, () => db.query(`select public.rpc_atur_anggota_halaqah(9202, array[9304]::bigint[], '{}', $1::date)`, [hariIni])), /tidak aktif/);
  await expectError(as(db, ID.musammi, () => db.query(`select public.rpc_atur_anggota_halaqah(9202, array[9303]::bigint[], '{}', $1::date)`, [hariIni])), /Admin Lembaga/);
});

test('Arsip halaqah mengeluarkan santrinya; pulihkan mengembalikan kecuali yang sudah di halaqah lain berjenis sama', async () => {
  // isi 9202: santri1 (sudah), 9303
  await as(db, ID.admin, () => db.query(`select public.rpc_atur_anggota_halaqah(9202, array[9303]::bigint[], '{}', $1::date)`, [kemarin]));
  const r = await as(db, ID.admin, () => one<any>(db, `select public.rpc_arsip_halaqah(array[9202]::bigint[], $1::date)`, [hariIni]));
  assert.deepEqual([r.halaqah, r.santri], [1, 2]);
  assert.equal(await one(db, `select is_active from public.halaqah where id = 9202`), false);
  assert.equal(await one(db, `select count(*)::int from public.halaqah_student_memberships where halaqah_id = 9202 and valid_to is null`), 0);
  assert.equal(await one(db, `select count(*)::int from public.halaqah_arsip_anggota where halaqah_id = 9202`), 2);
  // tidak bisa menambah anggota ke halaqah arsip
  await expectError(as(db, ID.admin, () => db.query(`select public.rpc_atur_anggota_halaqah(9202, array[9303]::bigint[], '{}', $1::date)`, [hariIni])), /diarsipkan/);
  // santri1 masuk lagi ke 9201 (jenis sama) sebelum 9202 dipulihkan → dilewati saat pemulihan
  await as(db, ID.admin, () => db.query(`select public.rpc_atur_anggota_halaqah(9201, array[${ID.santri1}]::bigint[], '{}', $1::date)`, [hariIni]));
  const p = await as(db, ID.admin, () => one<any>(db, `select public.rpc_pulihkan_halaqah(9202, true, $1::date)`, [hariIni]));
  assert.equal(p.dikembalikan, 1);
  assert.equal(p.dilewati.length, 1);
  assert.match(p.dilewati[0].alasan, /Halaqah Uji/);
  assert.equal(await one(db, `select is_active from public.halaqah where id = 9202`), true);
  assert.equal(await one(db, `select count(*)::int from public.halaqah_student_memberships where halaqah_id = 9202 and student_id = 9303 and valid_to is null`), 1);
  await expectError(as(db, ID.admin, () => db.query(`select public.rpc_arsip_halaqah(array[9202]::bigint[], $1::date)`, [besok])), /setelah hari ini/);
});

test('Skrip rapikan data lama: tutup anggota halaqah arsip per absensi terakhir; ada cadangan; aman diulang', async () => {
  await db.exec(`
    insert into public.halaqah(id, organization_id, nama, musammi_id, marhalah, jenis, waktu, academic_year_id, marhalah_id, is_active)
      values (9209, '${ID.org}', 'Halaqah Lama', 9101, 'MTW', 'Tahsin', array['Ashar'], 9001, '${ID.marhalah}', true);
    insert into public.halaqah_student_memberships(organization_id, academic_year_id, halaqah_id, student_id, valid_from)
      values ('${ID.org}', 9001, 9209, 9303, date '2026-07-01');
    update public.halaqah set is_active = false where id = 9209;
  `);
  const pratinjau = read('database/skrip/2026_12_14_tutup_anggota_halaqah_arsip_1_pratinjau.sql');
  await db.exec(pratinjau);
  const terapkan = read('database/skrip/2026_12_14_tutup_anggota_halaqah_arsip_2_terapkan.sql');
  await db.exec(terapkan);
  const m = (await db.query<any>(`select status, valid_to from public.halaqah_student_memberships where halaqah_id = 9209`)).rows[0];
  assert.equal(m.status, 'ended');
  assert.ok(m.valid_to);
  assert.equal(await one(db, `select count(*)::int from public.cadangan_anggota_halaqah_arsip_20261214 where halaqah_id = 9209`), 1);
  await db.exec(terapkan);
  assert.equal(await one(db, `select count(*)::int from public.halaqah_arsip_anggota where halaqah_id = 9209`), 1, 'diulang tidak menambah');
});

// ---------------------------------------------------------------- halaman halaqah & impor
test('Rencana anggota: jenis sama → dipindahkan, jenis lain → ditambah saja; yang dicabut → keluar', () => {
  const r = rencanaAnggota({
    targetId: 2, jenis: 'Tahfidz', dipilih: [1, 2, 3], sekarang: [3, 4],
    halaqahAktif: [{ id: 1, nama: 'A', jenis: 'tahfidz ', santri: [{ id: 1 }] }, { id: 5, nama: 'M', jenis: 'Murojaah', santri: [{ id: 2 }] }],
    namaSantri: (id) => `S${id}`,
  });
  assert.deepEqual(r.tambah, [{ id: 1, nama: 'S1', dari: 'A' }, { id: 2, nama: 'S2', dari: null }]);
  assert.deepEqual(r.keluar, [{ id: 4, nama: 'S4' }]);
});

test('Halaman Halaqah: tombol selalu terlihat, arsip/pulih/konfirmasi memakai dialog & server, tambah santri diperbaiki', () => {
  const page = read('pages/DataMaster/HalaqahPage.tsx');
  assert.doesNotMatch(page, /md:opacity-0 md:group-hover:opacity-100/);
  for (const x of ['<ArsipHalaqahDialog', '<PulihkanHalaqahDialog', '<KonfirmasiTambahSantri', 'Santri masuk mulai']) assert.ok(page.includes(x), x);
  const hook = read('hooks/useSupabaseData.mutasi.tsx');
  assert.match(hook, /rpc\('rpc_arsip_halaqah'/); assert.match(hook, /rpc\('rpc_pulihkan_halaqah'/); assert.match(hook, /rpc\('rpc_atur_anggota_halaqah'/);
  assert.match(hook, /addSantriToHalaqah = useCallback\(async \(halaqahId: number, tambah: number\[\]/);
  const lg = read('pages/DataMaster/HalaqahPage.logika.tsx');
  assert.match(lg, /halaqah\.filter\(\(h\) => halaqahAktif\(h\)\)/, 'impor hanya ke halaqah aktif');
  assert.match(lg, /assignHalaqahMusammi\(\{ halaqahId: halaqahId!, musammiId: d\.musammiId/, "musammi' impor lewat penugasan");
  assert.match(lg, /Daftar Santri/); assert.match(lg, /manageDate > hariIniStr\(\)/);
});

test('Impor halaqah: nama halaqah arsip ditolak, jenis wajib untuk halaqah baru, jenis sama dipindahkan, kolom kosong tidak menimpa', () => {
  const ref = {
    halaqah: [{ id: 7, nama: 'H Ada', jenis: 'Murojaah', marhalah: 'Wustha', santri: [] }], arsip: ['H Lama'],
    musammi: [{ id: 5, nama: 'Ust A', kode: 'M1' }], santri: [{ id: 1, nama: 'Ahmad', kode: '001' }, { id: 2, nama: 'Umar', kode: '002' }],
    halaqahSantri: new Map<number, { nama: string; jenis: string | null }[]>([[1, [{ nama: 'H Tahfidz Lain', jenis: 'Tahfidz' }]], [2, [{ nama: 'H Murojaah Lain', jenis: 'Murojaah' }]]]),
    jenis: ['Tahfidz', 'Murojaah'], marhalah: ['Ulya', 'Wustha'], waktuDariTeks: () => ['shubuh'],
  };
  const h = periksaHalaqah([
    { 'nama halaqah': 'H Lama', jenis: 'Tahfidz', "musammi'": 'M1', 'nis santri': '001' },
    { 'nama halaqah': 'H Baru', "musammi'": 'M1', 'nis santri': '001' },
    { 'nama halaqah': 'H Tahfidz', jenis: 'Tahfidz', "musammi'": 'M1', 'nis santri': '001' },
    { 'nama halaqah': 'H Tahfidz', 'nis santri': '002' },
    { 'nama halaqah': 'H Ada', "musammi'": 'M1' },
  ], ref);
  assert.equal(h[0].status, 'galat'); assert.match(h[0].pesan.join(), /diarsipkan/);
  assert.equal(h[1].status, 'galat'); assert.match(h[1].pesan.join(), /Jenis wajib diisi/);
  assert.equal(h[2].status, 'baru'); assert.equal(h[2].data?.pindahDari, 'H Tahfidz Lain'); assert.match(h[2].pesan.join(), /Dipindahkan dari H Tahfidz Lain/);
  assert.equal(h[3].data?.pindahDari, null); assert.match(h[3].pesan.join(), /Tetap juga di H Murojaah Lain \(Murojaah\)/);
  assert.equal(h[4].status, 'perbarui'); assert.deepEqual([h[4].data?.jenis, h[4].data?.marhalah, h[4].data?.noUrutKosong], ['Murojaah', 'Wustha', true]);
});

test('Migrasi Paket 20 terdaftar', () => {
  assert.match(read('lib/daftarMigrasi.ts'), /2026_12_14_01_halaqah_arsip_anggota\.sql/);
  assert.match(read('database/migrations/README.md'), /2026_12_14_01_halaqah_arsip_anggota\.sql/);
});
