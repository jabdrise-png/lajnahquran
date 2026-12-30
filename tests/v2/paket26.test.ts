/** Paket 26: impor ID/NIS di semua halaman, NIS opsional, impor materi saja, merek Lajnah Quran. */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { buildTestDb, as, one, expectError, ID } from './helpers/db';
import { cocokSantri } from '../../lib/cocokSantri';
import { periksaSantri, periksaMusammi } from '../../lib/imporData';
import { periksaImporSemester } from '../../lib/imporUjianSemester';
import { pratinjauEvaluasi } from '../../lib/imporEvaluasi';
import { aturMerekAktif, denganMerek, judulTab, namaPendekLembaga, teksKakiMerek } from '../../lib/merek';

const read = (p: string) => fs.readFileSync(p, 'utf8');
const daftar = [
  { id: 1, kode: 'A-001', nama: 'Ahmad' },
  { id: 2, kode: null, nama: 'Umar' },
  { id: 3, kode: 'C-3', nama: 'Umar' },
];

test('cocokSantri: ID atau NIS, keduanya harus sama, NIS tanpa beda huruf besar/kecil, nama hanya bila tidak kembar', () => {
  assert.equal(cocokSantri(daftar, { id: '2' }).santri?.nama, 'Umar');
  assert.equal(cocokSantri(daftar, { id: 2 }).lewat, 'id');
  assert.equal(cocokSantri(daftar, { nis: ' a-001 ' }).santri?.id, 1);
  assert.equal(cocokSantri(daftar, { id: '1', nis: 'A-001' }).santri?.id, 1);
  assert.match(cocokSantri(daftar, { id: '1', nis: 'C-3' }).galat!, /menunjuk santri berbeda/);
  assert.match(cocokSantri(daftar, { id: '1', nis: 'ZZZ' }).galat!, /tidak sama dengan NIS santri ID 1/);
  assert.equal(cocokSantri(daftar, { id: '2', nis: 'BARU' }).santri?.id, 2); // santri tanpa NIS: ID menentukan
  assert.match(cocokSantri(daftar, { id: '99' }, { konteks: 'di daftar ini' }).galat!, /ID 99 tidak ditemukan di daftar ini/);
  assert.match(cocokSantri(daftar, { id: 'abc' }).galat!, /bukan angka/);
  assert.match(cocokSantri(daftar, { nama: 'Umar' }, { pakaiNama: true }).galat!, /Ada 2 santri bernama/);
  assert.equal(cocokSantri(daftar, { nama: 'ahmad' }, { pakaiNama: true }).santri?.id, 1);
  assert.match(cocokSantri(daftar, { nama: 'Ahmad' }).galat!, /Isi ID atau NIS/);
  assert.equal(cocokSantri(daftar, {}).tanpaKunci, true);
});

const refSantri = (wajibNis = false) => ({
  marhalah: [{ id: 'm1', nama: 'Ulya' }],
  kelas: [{ id: 'k1', nama_kelas: '1A', marhalah_id: 'm1' }],
  santriAda: [
    { id: 10, kode: null, nama: 'Ahmad', status: 'active', marhalah_id: 'm1', kelas_id: 'k1', kelas: '1A', tanggal_lahir: null, asal: null, nama_wali: null, no_hp_wali: null },
    { id: 11, kode: 'N-11', nama: 'Bilal', status: 'active', marhalah_id: 'm1', kelas_id: 'k1', kelas: '1A', tanggal_lahir: null, asal: null, nama_wali: null, no_hp_wali: null },
    { id: 12, kode: null, nama: 'Zaid', status: 'inactive', marhalah_id: 'm1', kelas_id: 'k1', kelas: '1A' },
  ],
  wajibNis,
});
const baris = (o: Record<string, unknown>) => ({ marhalah: 'Ulya', kelas: '1A', ...o });

test('impor santri: perbarui lewat ID (isi NIS), NIS saja, baru tanpa NIS, nonaktif & NIS bentrok galat, baris sama dilewati', () => {
  const hitung = { tidakBerubah: 0 };
  const r = periksaSantri([
    baris({ id: 10, 'nama santri': 'Ahmad', nis: 'N-10' }), // isi NIS lewat ID
    baris({ nis: 'n-11', 'nama santri': 'Bilal Baru' }), // NIS saja (beda huruf) → perbarui
    baris({ 'nama santri': 'Santri Baru' }), // baru tanpa NIS
    baris({ id: 12, 'nama santri': 'Zaid' }), // nonaktif
    baris({ 'nama santri': 'Lain', nis: 'Q-1' }), // baru ber-NIS
    baris({ id: 11, 'nama santri': 'Bilal', nis: 'N-11' }), // sama persis → dilewati
    baris({ 'nama santri': 'Ahmad' }), // nama kembar di kelas → peringatan
    baris({ id: 999, 'nama santri': 'X' }),
  ], refSantri(), hitung);
  const per = new Map(r.map((b) => [b.no, b]));
  assert.equal(per.get(2)!.status, 'perbarui');
  assert.equal(per.get(3)!.status, 'perbarui');
  assert.equal(per.get(3)!.data!.id, 11);
  assert.equal(per.get(4)!.status, 'baru');
  assert.equal(per.get(4)!.data!.kode, null);
  assert.match(per.get(5)!.pesan.join(' '), /nonaktif/);
  assert.equal(per.get(6)!.status, 'baru');
  const bentrok = periksaSantri([baris({ id: 10, 'nama santri': 'Ahmad', nis: 'N-11' })], refSantri());
  assert.match(bentrok[0].pesan.join(' '), /sudah dipakai Bilal/);
  const dua = periksaSantri([baris({ 'nama santri': 'A', nis: 'Z-1' }), baris({ 'nama santri': 'B', nis: 'z-1' })], refSantri());
  assert.ok(dua.every((b) => b.status === 'galat'));
  assert.equal(per.has(7), false);
  assert.equal(hitung.tidakBerubah, 1);
  assert.equal(per.get(8)!.status, 'baru');
  assert.match(per.get(8)!.pesan.join(' '), /kemungkinan data ganda/);
  assert.match(per.get(9)!.pesan.join(' '), /ID 999 tidak ditemukan/);

  const isi = periksaSantri([baris({ id: 10, 'nama santri': 'Ahmad', nis: 'N-10' })], refSantri());
  assert.equal(isi[0].status, 'perbarui');
  assert.equal(isi[0].data!.kode, 'N-10');
  assert.match(isi[0].pesan.join(' '), /NIS baru diisi/);

  const wajib = periksaSantri([baris({ 'nama santri': 'Tanpa NIS' })], refSantri(true));
  assert.match(wajib[0].pesan.join(' '), /mewajibkan NIS/);
});

test("impor musammi': santri lewat ID atau NIS santri", () => {
  const ref = { marhalah: [], kelas: [], santri: daftar.map((s) => ({ ...s })), musammiAda: [] };
  const r = periksaMusammi([{ 'id santri': '2' }, { 'nis santri': 'a-001' }, { 'id santri': '1', 'nis santri': 'C-3' }], ref);
  assert.equal(r[0].data!.santri_id, 2);
  assert.equal(r[0].data!.nama, 'Umar');
  assert.equal(r[1].data!.santri_id, 1);
  assert.match(r[2].pesan.join(' '), /menunjuk santri berbeda/);
});

test('impor ujian semester: khoto kosong galat, materi saja, baris kosong & tidak berubah dilewati, baris juz ditahan bila ada galat', () => {
  const ada = new Map<number, { materi_juz: string; juz_scores: { juz: number; kabir: number; shoghir: number; nilai: number; custom?: boolean }[] }>([
    [1, { materi_juz: '1', juz_scores: [{ juz: 1, kabir: 1, shoghir: 2, nilai: 90 }] }],
  ]);
  const r = periksaImporSemester([
    { id: 1, juz: 1, kabir: 1, shoghir: 2 }, // sama dengan tersimpan → dilewati
    { id: 2, 'materi (juz)': '1-5' }, // materi saja
    { id: 3, juz: 30, kabir: '', shoghir: 1 }, // kabir kosong → galat
    { id: 3, juz: 29, kabir: 0, shoghir: 0 }, // ditahan karena baris lain santri 3 galat
    { nama: 'Kosong' }, // kosong
    { id: 2, juz: '', kabir: 1 }, // Juz kosong tapi khoto diisi
  ], { daftar, nilaiAda: (sid) => ada.get(sid), materiAda: () => undefined });
  assert.equal(r.kosong, 1);
  const per = new Map(r.baris.map((b) => [b.no, b]));
  assert.equal(per.has(2), false);
  assert.equal(per.get(3)!.data!.jenis, 'materi');
  assert.match(per.get(3)!.pesan.join(' '), /Materi saja/);
  assert.match(per.get(4)!.pesan.join(' '), /Isi Kabir dan Shoghir/);
  assert.equal(per.get(5)!.status, 'galat');
  assert.match(per.get(5)!.pesan.join(' '), /Ditahan/);
  assert.match(per.get(7)!.pesan.join(' '), /Juz kosong/);
  // Santri bernilai, juz berbeda → remedial (lewat NIS)
  const rem = periksaImporSemester([{ nis: 'A-001', juz: 2, kabir: 0, shoghir: 0 }], { daftar, nilaiAda: (sid) => ada.get(sid), materiAda: () => undefined });
  assert.equal(rem.baris[0].status, 'perbarui');
  assert.match(rem.baris[0].pesan.join(' '), /remedial/);
  // Nilai custom boleh tanpa khoto
  const c = periksaImporSemester([{ id: 2, juz: 3, 'nilai custom': '88' }], { daftar, nilaiAda: () => null, materiAda: () => undefined });
  assert.equal(c.baris[0].status, 'baru');
  // Materi yang sama dengan tersimpan dilewati
  const m = periksaImporSemester([{ id: 2, 'materi (juz)': '30' }], { daftar, nilaiAda: () => null, materiAda: () => '30' });
  assert.equal(m.baris.length, 0);
  assert.equal(m.sama, 1);
});

test('impor evaluasi: baris kosong dilewati, santri ganda ditandai, ID/NIS bentrok galat', () => {
  const tujuan = [{ santri_id: 1, nama: 'Ahmad', kode: 'A-001', bolehSistem: false }, { santri_id: 3, nama: 'Umar', kode: 'C-3', bolehSistem: false }];
  const hitung = { kosong: 0 };
  const r = pratinjauEvaluasi([
    { id: 1, nama: 'Ahmad' },
    { id: 1, catatan: 'baik' },
    { nis: 'a-001', catatan: 'lagi' },
    { id: 1, nis: 'C-3', catatan: 'x' },
  ], tujuan, [], [], hitung);
  assert.equal(hitung.kosong, 1);
  assert.equal(r.length, 3);
  assert.match(r[0].pesan.join(' '), /Santri yang sama/);
  assert.match(r[2].pesan.join(' '), /menunjuk santri berbeda/);
});

let db: PGlite;
before(async () => { db = await buildTestDb(); });

test('database: NIS opsional kecuali WAJIB_NIS; Admin tidak bisa mengubah paket/status/langganan/merek; superadmin bisa', async () => {
  const kode = await one(db, `insert into public.santri(organization_id, nama, marhalah, kelas) values ($1, 'Uji P26', 'X', '1') returning kode`, [ID.org]);
  assert.equal(kode, null);
  await as(db, ID.admin, () => db.query(`update public.organizations set name = name where id = $1`, [ID.org]));
  await as(db, ID.admin, () => expectError(db.query(`update public.organizations set tampilkan_merek = false where id = $1`, [ID.org]), /pengelola platform/));
  await as(db, ID.admin, () => expectError(db.query(`update public.organizations set langganan_sampai = now() + interval '9 years' where id = $1`, [ID.org]), /pengelola platform/));
  await as(db, ID.superadmin, () => db.query(`update public.organizations set tampilkan_merek = false where id = $1`, [ID.org]));
  assert.equal(await one(db, `select tampilkan_merek from public.organizations where id = $1`, [ID.org]), false);
});

test('merek: judul tab, nama pendek, kaki cetakan bisa dimatikan', () => {
  assert.equal(namaPendekLembaga('PONDOK PESANTREN AL FARUQ AS SALAFY KALIBAGOR'), 'PP Al Faruq As Salafy Kalibagor');
  assert.equal(judulTab('Absensi', 'PONDOK PESANTREN AL FARUQ'), 'Absensi · PP Al Faruq — Lajnah Quran');
  assert.equal(judulTab('Absensi', 'Ma\'had X', false), "Absensi · Ma'had X");
  aturMerekAktif(true);
  assert.equal(denganMerek('Kelas 1A'), 'Kelas 1A · Dicetak dari Lajnah Quran · lajnahquran.web.id');
  aturMerekAktif(false);
  assert.equal(teksKakiMerek(), '');
  assert.equal(denganMerek('Kelas 1A'), 'Kelas 1A');
  aturMerekAktif(true);
});

test('tampilan: sidebar, shell wali, layar memuat, kaki PDF & cetak, pengaturan NIS, konsol platform', () => {
  const sb = read('components/Sidebar.tsx');
  assert.match(sb, /useTampilkanMerek\(/);
  assert.match(sb, /LOGO_PRODUK/);
  assert.doesNotMatch(sb, /i\.ibb\.co/);
  assert.match(read('components/WaliKelasShell.tsx'), /judulTab\('Kelas Saya'/);
  assert.match(read('index.html'), /<div id="root">\s*<!-- Paket 26/);
  for (const f of ['lib/kelasSayaPdf.ts', 'lib/profilSantriPdf.ts', 'lib/laporanMudirPdf.ts', 'pages/AttendanceBook.tsx', 'lib/utils.ts']) assert.match(read(f), /denganMerek\(/, f);
  assert.match(read('components/RaportDocument.tsx'), /teksKakiMerek\(\)/);
  assert.match(read('components/absensi/CetakBukuAbsensi.tsx'), /teksKakiMerek\(\)/);
  assert.match(read('pages/DataMaster/SantriPage.tsx'), /<PengaturanNis tanpaKartu \/>/); // Paket 33 UI: Format NIS pindah ke halaman Santri
  assert.match(read('pages/Platform/PlatformConsolePage.v2.tsx'), /<MerekLembaga /);
  assert.match(read('lib/daftarMigrasi.ts'), /2026_12_24_01_nis_opsional_dan_merek\.sql/);
  // Ekspor memuat ID agar bisa diimpor ulang
  assert.match(read('pages/DataMaster/SantriPage.logika.tsx'), /ID: x\.id, 'Nama Santri'/);
  assert.match(read('pages/UjianRaport/UjianSemesterPage.tsx'), /'Materi \(Juz\)': t\?\.materi_juz \|\| materiTersimpan/);
});
