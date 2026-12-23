// Tahap 3 (filter seragam) & Tahap 4 (impor evaluasi) + Progres Halaqah + perbaikan Tren Historis.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cocokHalaqah, cocokSantri, opsiJenisHalaqah, opsiKelas } from '../../lib/filterAkademik';
import { KOLOM, kolomTemplat, nilaiIsianBebas, petakanImpor } from '../../lib/imporEvaluasi';
import { jawabanKuesioner, ringkasProgresHalaqah } from '../../lib/progresHalaqah';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

test('filter seragam: marhalah lalu kelas; marhalah + jenis halaqah', () => {
  const ss = [{ marhalah: 'MTW', kelas: '1' }, { marhalah: 'MTW', kelas: '2' }, { marhalah: 'MA', kelas: '10' }, { marhalah: 'MA', kelas: '-' }];
  assert.deepEqual(opsiKelas(ss, 'MTW'), ['1', '2']);
  assert.deepEqual(opsiKelas(ss, 'all'), ['1', '2', '10']);
  assert.equal(cocokSantri(ss[0], { marhalah: 'MTW', kelas: '1', jenis: 'all' }), true);
  assert.equal(cocokSantri(ss[1], { marhalah: 'MTW', kelas: '1', jenis: 'all' }), false);
  const hs = [{ marhalah: 'MTW', jenis: 'Reguler' }, { marhalah: 'MA', jenis: 'Ujian' }];
  assert.deepEqual(opsiJenisHalaqah(hs, 'MA'), ['Ujian']);
  assert.equal(cocokHalaqah(hs[0], { marhalah: 'all', kelas: 'all', jenis: 'reguler' }), true);
  assert.equal(cocokHalaqah(hs[1], { marhalah: 'MTW', kelas: 'all', jenis: 'all' }), false);
});

test('halaman terkait memakai filter seragam', () => {
  for (const p of ['pages/UjianRaport/UjianBulananPage.tsx', 'pages/UjianRaport/UjianSemesterPage.tsx', 'pages/SetoranHarianPage.tsx',
    'pages/UjianRaport/RekapNilaiPage.tsx', 'pages/Pengaturan/telegram/TabWali.tsx']) {
    assert.match(read(p), /useFilterAkademik/, p);
  }
});

const fields: any[] = [
  { id: 'f1', scope: 'santri', system_key: null, label: 'Tajwid', field_type: 'choice', options: [{ label: 'Baik' }, { label: 'Cukup' }], sort_order: 1, is_active: true },
  { id: 'f2', scope: 'santri', system_key: null, label: 'Hadir ujian', field_type: 'boolean', options: [], sort_order: 2, is_active: true },
  { id: 'k1', scope: 'kegiatan', system_key: null, label: 'Kendala utama', field_type: 'text', options: [], sort_order: 1, is_active: true },
  { id: 'k2', scope: 'kegiatan', system_key: null, label: 'Nonaktif', field_type: 'text', options: [], sort_order: 2, is_active: false },
];

test('impor evaluasi: cocok lewat ID/NIS/nama; isian sistem hanya bila boleh; isian bebas divalidasi', () => {
  const tujuan = [
    { santri_id: 1, nama: 'Ali', kode: 'N1', bolehSistem: true },
    { santri_id: 2, nama: 'Budi', kode: 'N2', bolehSistem: false },
  ];
  const data = [
    { ID: 1, Nama: 'x', 'Ziyadah (hal)': '5', 'Murojaah (hal)': '10', Kelancaran: 'lancar', Tajwid: 'baik', 'Hadir ujian': 'Ya', Catatan: 'bagus' },
    { NIS: 'N2', 'Ziyadah (hal)': '9', Tajwid: 'Sangat', Catatan: 'c' },
    { Nama: 'Tidak Ada', 'Ziyadah (hal)': '1' },
  ];
  const r = petakanImpor(data, tujuan, fields.slice(0, 2), ['Lancar', 'Kurang']);
  assert.equal(r.jumlah, 2);
  assert.equal(r.tidakCocok, 1);
  assert.deepEqual(r.hasil[1], { ziyadah: '5', murojaah: '10', kelancaran: 'Lancar', bebas: { f1: 'Baik', f2: true }, catatan: 'bagus' });
  assert.deepEqual(r.hasil[2], { catatan: 'c' }, 'santri mode harian: isian sistem diabaikan; pilihan tak valid dilewati');
  assert.equal(r.peringatan.length, 1);
  assert.deepEqual(kolomTemplat(fields.slice(0, 2)).slice(-3), ['Tajwid', 'Hadir ujian', KOLOM.catatan]);
  assert.deepEqual(nilaiIsianBebas(fields[1], 'tidak'), { ok: true, nilai: false });
});

test('Progres Halaqah: ringkasan per halaqah aktif dan jawaban kuesioner', () => {
  const recap = (sid: number, hid: number, ziy: number, hadir: number | null): any => ({ period_id: 'p', santri_id: sid, halaqah_id: hid, ziyadah_pages: ziy, murojaah_pages: 2, kehadiran_persen: hadir, kelancaran: null });
  const r = ringkasProgresHalaqah({
    halaqah: [{ id: 1, nama: 'A', marhalah: 'MTW', jenis: 'Reguler', musammi: { nama: 'Ust' } }, { id: 2, nama: 'B', is_active: false }],
    santri: [{ id: 1, nama: 'S1' }, { id: 2, nama: 'S2' }, { id: 3, nama: 'S3', status: 'non-aktif' }],
    recaps: [recap(1, 1, 4, 100), recap(2, 1, 6, 80), recap(3, 1, 50, 0), recap(1, 2, 9, 9)],
    forms: [{ id: 'f', period_id: 'p', halaqah_id: 1, status: 'submitted', recording_mode: 'harian', activity_answers: { k1: 'Listrik padam' } } as any],
    setoran: [{ halaqah_id: 1, tanggal: '2026-01-02', jumlah_halaman: 1 }, { halaqah_id: 1, tanggal: '2026-01-02' }, { halaqah_id: 1, tanggal: '2026-02-01' }],
    periodId: 'p', mulai: '2026-01-01', selesai: '2026-01-31',
  });
  assert.equal(r.length, 1, 'halaqah non-aktif tidak tampil');
  assert.equal(r[0].jumlahSantri, 2, 'santri non-aktif tidak dihitung');
  assert.equal(r[0].ziyadah, 10);
  assert.equal(r[0].kehadiranPersen, 90);
  assert.equal(r[0].jumlahSetoran, 2);
  assert.equal(r[0].hariSetoran, 1);
  assert.equal(r[0].statusForm, 'submitted');
  assert.deepEqual(jawabanKuesioner(fields, { activity_answers: { k1: 'Listrik padam' } }), [{ id: 'k1', pertanyaan: 'Kendala utama', jawaban: 'Listrik padam' }]);
});

test('Tren Historis: Tampilkan Semua memakai itemsPerPage pada memo dan tombol tetap ada', () => {
  const t = read('pages/Laporan/TrenHistorisPage.tsx');
  assert.match(t, /\[timeRecapData, currentPage, itemsPerPage\]/);
  assert.match(t, /itemsPerPage !== 50/);
});

test('tab Progres Halaqah terpasang di Progres & Evaluasi', () => {
  const t = read('pages/Evaluasi/ProgresEvaluasiPage.tsx');
  assert.match(t, /tabBtn\('halaqah', 'Progres Halaqah'\)/);
  assert.match(t, /<ProgresHalaqahTab/);
});

test('cek ulang: absensi & setoran santri/halaqah non-aktif disembunyikan di konteks; status santri seragam', () => {
  const ctx = read('hooks/useSupabaseData.tsx');
  assert.match(ctx, /attendance: attendanceAktif/);
  assert.match(ctx, /setoranHarian: setoranAktif/);
  const sp = read('pages/DataMaster/SantriPage.logika.tsx');
  assert.match(sp, /filterStatus === 'inactive' && statusSantriAktif/);
  assert.doesNotMatch(read('pages/DataMaster/SantriPage.tsx'), /\|\| 'active'\) === 'active'/);
  for (const p of ['pages/Laporan/LaporanMudirPage.tsx', 'pages/UjianRaport/PengaturanNilaiPage.tsx']) assert.match(read(p), /useFilterAkademik/, p);
  assert.match(read('pages/Laporan/LaporanMudirPage.tsx'), /sIds\.has\(Number\(r\.santri_id\)\)/, 'rekap santri non-aktif tidak ikut dihitung');
});

test('cek ulang 2: dasbor hanya absensi santri; buku absensi waktu ikut jenis; konfirmasi hapus; kuesioner di tabel', async () => {
  const { hitungPredikat, DEFAULT_FLUENCY_RULES } = await import('../../lib/kelancaran');
  assert.equal(hitungPredikat(DEFAULT_FLUENCY_RULES, 2, 0, 1).predicate, 'Maqbul');
  assert.notEqual(hitungPredikat(DEFAULT_FLUENCY_RULES, 2, 0, 5).predicate, 'Maqbul');
  assert.equal(hitungPredikat(DEFAULT_FLUENCY_RULES, 2, 0, 0.5).predicate, 'Maqbul', 'kurang dari 1 halaman dihitung 1 halaman');
  const dasbor = read('pages/Dashboard.logika.tsx');
  assert.match(dasbor, /const absensiSantri = attendanceSantri/);
  assert.doesNotMatch(dasbor, /\(attendance \|\| \[\]\)\.forEach/);
  assert.match(read('hooks/useSupabaseData.tsx'), /const attendanceSantri = useMemo/);
  const buku = read('pages/BukuAbsensiPage.logika.tsx');
  assert.match(buku, /filterJenisHalaqah === 'all' \|\| \(h\.jenis \|\| ''\) === filterJenisHalaqah/);
  for (const p of ['pages/DataMaster/MusammiPage.tsx', 'pages/DataMaster/MusyrifDataPage.tsx', 'pages/DataMaster/WaliKelasPage.tsx',
    'pages/DataMaster/SantriPage.logika.tsx', 'pages/DataMaster/TahunAjaranPage.logika.tsx', 'pages/SettingsPage.tsx',
    'pages/DataMaster/HalaqahPage.logika.tsx', 'components/ReferensiLembagaPanel.tsx', 'pages/UjianRaport/PengaturanNilaiPage.tsx']) {
    assert.match(read(p), /konfirmasi(Hapus)?\(|mintaArsip\(/, p); // Paket 20: halaqah memakai dialog arsip sendiri
  }
  for (const p of ['pages/UjianRaport/UjianBulananPage.tsx', 'components/evaluasi/IsianFormPanel.tsx', 'components/evaluasi/PeriodeEvaluasiPanel.tsx']) {
    assert.doesNotMatch(read(p), /window\.confirm/, p);
  }
  assert.match(read('index.tsx'), /<KonfirmasiGlobal \/>/);
  assert.match(read('components/evaluasi/ProgresHalaqahTab.tsx'), /pertanyaan\.map\(\(q\) => <th/);
});
