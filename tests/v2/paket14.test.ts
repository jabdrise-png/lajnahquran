/**
 * Paket 14 · Laporan Lembaga: tanpa ambang batas, proyeksi target, pola berulang, kinerja musammi',
 * tindak lanjut, rekomendasi, isian santri dengan perbandingan, kop surat (susun/gambar/URL), PDF ringkas/lengkap,
 * mendatar/tegak, halaman bertab, migrasi kop_laporan.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { proyeksiTarget, polaBerulang, lajuZiyadah, sisaBulan, kinerjaMusammi, tindakLanjut } from '../../lib/analisisLanjut';
import { analisisMudir, alasanBerat, susunRekomendasi } from '../../lib/analisisMudir';
import { rekapIsianBebas } from '../../lib/isianBebas';
import { normalisasiKop, rapikanUrlGambar, kopTerisi, tinggiTtd } from '../../lib/kopLaporan';
import { buatPdfMudir } from '../../lib/laporanMudirPdf';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const NAMA: Record<string, string> = { sep: 'September 2026', okt: 'Oktober 2026' };
const P = (id: string, start: string, end: string) => ({ id, academic_year_id: 1, name: NAMA[id] ?? id, start_date: start, end_date: end, needs_review: false });
const R = (period: string, santri: number, halaqah: number, x: Record<string, unknown>) => ({
  id: `${period}-${santri}`, period_id: period, santri_id: santri, halaqah_id: halaqah, form_id: null, ziyadah_pages: null, murojaah_pages: null,
  total_pages: null, total_juz: null, kelancaran: null, hadir_count: null, kehadiran_total: null, kehadiran_persen: null,
  posisi_maju_surah: null, posisi_maju_ayah: null, posisi_mundur_surah: null, posisi_mundur_ayah: null, sumber: 'harian', overrides: {}, free_answers: {}, notes: null, ...x,
  // Paket 30: setara bulan memakai hari halaqah; fixture lama = satu sesi per hari
  hari_halaqah: (x.hari_halaqah ?? x.kehadiran_total ?? null) as number | null,
});

test('proyeksi target: tercapai, diperkirakan tercapai/belum, belum bisa; kebutuhan halaman per bulan', () => {
  assert.equal(proyeksiTarget(10, 10, 5, 2)?.status, 'tercapai');
  const a = proyeksiTarget(8, 10, 20, 2)!; // 8 + 1 juz/bln x 2 = 10
  assert.deepEqual([a.status, a.perkiraan_juz, a.kurang_juz, a.perlu_hal], ['diperkirakan_tercapai', 10, 2, 20]);
  const b = proyeksiTarget(5, 10, 10, 2)!;
  assert.deepEqual([b.status, b.perkiraan_juz, b.perlu_hal], ['diperkirakan_belum', 6, 50]);
  assert.equal(proyeksiTarget(5, 10, null, 2)?.status, 'belum_bisa');
  assert.equal(proyeksiTarget(5, null, 10, 2), null, 'tanpa target lembaga → tidak dinilai');
  assert.equal(sisaBulan('2026-10-31', '2026-12-31'), 2);
  assert.equal(sisaBulan('2026-10-31', null), null);
});

test('pola berulang & laju ziyadah dari riwayat terbaru', () => {
  const riw = [
    { p: P('c', '2026-10-01', '2026-10-31'), r: R('c', 1, 1, { ziyadah_pages: 0, hadir_count: 10, kehadiran_total: 20 }) },
    { p: P('b', '2026-09-01', '2026-09-30'), r: R('b', 1, 1, { ziyadah_pages: 0, hadir_count: 15, kehadiran_total: 20 }) },
    { p: P('a', '2026-08-01', '2026-08-31'), r: R('a', 1, 1, { ziyadah_pages: 6, hadir_count: 20, kehadiran_total: 20 }) },
  ] as any;
  assert.deepEqual(polaBerulang(riw), { ziyadahNol: 2, hadirTurun: 2, hadirTurunPoin: 50 });
  // 6 halaman dalam 60 hari halaqah → 6 ÷ 60 × 26 = 2,6 per bulan
  assert.equal(lajuZiyadah(riw), 2.6);
  assert.equal(polaBerulang([{ p: P('c', '2026-10-01', '2026-10-31'), r: R('c', 1, 1, { ziyadah_pages: 0, total_juz: 30 }) }] as any).ziyadahNol, 0, 'khatam tidak dihitung');
});

test("kinerja musammi' menggabungkan halaqah (rata-rata berbobot)", () => {
  const h = (x: Record<string, unknown>) => ({ halaqah: 'H', musammi: 'Ust. A', santri_aktif: 10, santri_terekap: 10, kehadiran_musammi: 100, sesi_musammi: 10, badal: 0, form_terkirim: 1, form_diharapkan: 1,
    ziyadah_per_santri: 10, selisih_ziyadah: null, kehadiran: 90, ujian_rata: null, ujian_lulus_persen: null, ujian_n: 0, ziyadah_nol: 0, diperkirakan_belum: 0, ...x });
  const [m] = kinerjaMusammi([h({ halaqah: 'H1' }), h({ halaqah: 'H2', kehadiran_musammi: 50, sesi_musammi: 30, badal: 3, ziyadah_per_santri: 4, santri_terekap: 30, santri_aktif: 30 })] as any);
  assert.deepEqual([m.halaqah, m.santri, m.kehadiran, m.badal, m.ziyadah_per_santri, m.form_diharapkan], [['H1', 'H2'], 40, 62.5, 3, 5.5, 2]);
});

test('tindak lanjut: membaik / tetap / memburuk / baru', () => {
  const s = (id: number, al: string[]) => ({ santri_id: id, nama: `S${id}`, halaqah: 'H', alasan: al });
  const t = tindakLanjut('Sep 2026', [s(1, ['Ziyadah 0']), s(2, ['Belum ada rekap']), s(3, ['Ziyadah 0'])],
    [s(1, []), s(2, ['Belum ada rekap']), s(3, ['Ziyadah 0 (2 periode berturut-turut)', 'Belum lulus ujian']), s(4, ['Belum lulus ujian'])], alasanBerat);
  assert.deepEqual([t.total, t.membaik.length, t.tetap.length, t.memburuk.length, t.baru], [3, 1, 1, 1, 1]);
});

// ------------------------------------------------------------------ analisis utuh
const periode = [P('sep', '2026-09-01', '2026-09-30'), P('okt', '2026-10-01', '2026-10-31')];
const halaqah = [{ id: 10, nama: 'Abu Bakar', musammi: { nama: 'Ust. A' } }, { id: 11, nama: 'Umar', musammi: { nama: 'Ust. A' } }];
const santri = [{ id: 1, nama: 'Ahmad', marhalah: 'Ulya', kelas: '1A' }, { id: 2, nama: 'Budi', marhalah: 'Ulya', kelas: '1A' }, { id: 3, nama: 'Chandra', marhalah: 'Ulya', kelas: '1A' }];
const anggota = santri.map((s, i) => ({ halaqah_id: i < 2 ? 10 : 11, student_id: s.id, status: 'active', valid_from: '2026-07-01', valid_to: null }));
const fa = (q: string) => ({ f1: q, f2: q === 'lancar' ? 'ya' : 'tidak', f3: 'catatan' });
const recaps = [
  R('sep', 1, 10, { ziyadah_pages: 0, total_juz: 4, hadir_count: 20, kehadiran_total: 20, free_answers: fa('cukup') }),
  R('sep', 2, 10, { ziyadah_pages: 10, total_juz: 9, hadir_count: 18, kehadiran_total: 20, free_answers: fa('lancar') }),
  R('sep', 3, 11, { ziyadah_pages: 20, total_juz: 2, hadir_count: 20, kehadiran_total: 20, free_answers: fa('lancar') }),
  R('okt', 1, 10, { ziyadah_pages: 0, total_juz: 4, hadir_count: 19, kehadiran_total: 20, free_answers: fa('lancar') }),
  R('okt', 2, 10, { ziyadah_pages: 20, total_juz: 10, hadir_count: 14, kehadiran_total: 20, free_answers: fa('cukup') }),
  R('okt', 3, 11, { ziyadah_pages: 20, total_juz: 3, hadir_count: 10, kehadiran_total: 20, free_answers: fa('lancar') }),
];
const forms = ['sep', 'okt'].flatMap((p) => [10, 11].map((h) => ({ id: `${p}${h}`, period_id: p, halaqah_id: h, status: 'submitted', recording_mode: 'harian', activity_answers: {} })));
const jalan = () => analisisMudir({
  jenis: 'bulanan', periode: [periode[1]] as any, semuaPeriode: periode as any, recaps: recaps as any, forms: forms as any, halaqah, santri, anggota,
  target: [{ semester: 'Ganjil', marhalah: 'Ulya', kelas: '1A', target_hafalan: 6 }], semester: 'Ganjil', aturanMurojaah: null,
  kehadiranMusammi: [{ halaqah_id: 10, total: 10, hadir: 10, badal: 0 }, { halaqah_id: 11, total: 10, hadir: 6, badal: 4 }], akhirSemester: '2026-12-31',
} as any);

test('analisis: proyeksi, pola berulang di daftar perhatian, musammi\', tindak lanjut, kehadiran terendah', () => {
  const a = jalan();
  const by = (n: string) => a.perSantri.find((s) => s.nama === n)!;
  assert.ok(by('Ahmad').alasan.includes('Ziyadah 0 (2 periode berturut-turut)'));
  assert.equal(by('Ahmad').proyeksi?.status, 'diperkirakan_belum', 'laju 0: 4 juz tetap di bawah target 6');
  assert.equal(by('Budi').proyeksi?.status, 'tercapai');
  // Chandra: 3 juz, 20 hal dalam 20 hari halaqah → 26 hal/bln (1,3 juz) x 2 bulan = 5,6 < 6
  assert.deepEqual([by('Chandra').proyeksi?.status, by('Chandra').proyeksi?.perkiraan_juz, by('Chandra').proyeksi?.perlu_hal], ['diperkirakan_belum', 5.6, 30]);
  assert.deepEqual(a.proyeksi.hitung, { tercapai: 1, diperkirakan_tercapai: 0, diperkirakan_belum: 2, belum_bisa: 0 });
  assert.equal(a.proyeksi.sisa_bulan, 2);
  assert.equal(a.musammi.length, 1, "Ust. A mengampu dua halaqah → satu baris");
  assert.deepEqual([a.musammi[0].santri, a.musammi[0].kehadiran, a.musammi[0].badal], [3, 80, 4]);
  assert.equal(a.kehadiranTerendah[0].nama, 'Chandra');
  assert.ok(a.tindakLanjut && a.tindakLanjut.label === 'September 2026');
  assert.equal(a.tindakLanjut!.tetap.length, 1, 'Ahmad tetap (ziyadah 0 → ziyadah 0 berturut-turut)');
  assert.ok(a.kesimpulan.some((k) => k.startsWith('Proyeksi akhir semester (sisa 2 bulan)')));
});

test('tanpa ambang batas: tidak ada AMBANG, tidak ada alasan berbasis batas persen', () => {
  const src = read('lib/analisisMudir.ts');
  assert.doesNotMatch(src, /AMBANG/);
  const a = jalan();
  for (const x of [...a.perSantri.flatMap((s) => s.alasan), ...a.perHalaqah.flatMap((h) => h.alasan), ...a.kesimpulan]) assert.doesNotMatch(x, /< ?\d+%|di bawah \d+%/, x);
  const umar = a.perHalaqah.find((h) => h.halaqah === 'Umar')!;
  assert.ok(umar.alasan.some((x) => x.startsWith('Kehadiran santri turun')), 'fakta penurunan, bukan ambang');
  assert.doesNotMatch(read('pages/Laporan/mudir/IsianSantri.tsx'), /bg-amber-50|Kuning =/);
});

test('rekomendasi: urut, berdasar fakta, menyebut sasaran', () => {
  const a = jalan();
  const r = susunRekomendasi(a, [{ label: 'Kualitas hafalan', perubahan: { naik: 0, turun: 2 }, nilai: 50, nilaiLalu: 70 }], 'Sep 2026');
  assert.deepEqual(r.map((x) => x.urut), r.map((_, i) => i + 1));
  assert.ok(r.some((x) => x.bidang === 'Target' && /diperkirakan belum mencapai target/.test(x.temuan)));
  assert.ok(r.some((x) => x.bidang === 'Isian santri' && /Kualitas hafalan/.test(x.temuan)));
  assert.ok(!r.some((x) => x.bidang === "Musammi'"), "satu musammi' saja → tidak ada yang di bawah rata-rata");
});

test('isian santri: perbandingan lengkap dengan periode lalu', () => {
  const a = jalan();
  const fields = [
    { id: 'f1', scope: 'santri', system_key: null, label: 'Kualitas hafalan', field_type: 'choice', options: [{ label: 'lancar', score: 100 }, { label: 'cukup', score: 50 }], sort_order: 1, is_active: true },
    { id: 'f2', scope: 'santri', system_key: null, label: 'Disiplin', field_type: 'boolean', options: [], sort_order: 2, is_active: true },
    { id: 'f3', scope: 'santri', system_key: null, label: 'Catatan', field_type: 'text', options: [], sort_order: 3, is_active: true },
  ];
  const qs = rekapIsianBebas({ fields: fields as any, recaps: recaps as any, periode: [periode[1]] as any, periodeLalu: periode[0] as any,
    santri: a.perSantri.map((s) => ({ santri_id: s.santri_id, nama: s.nama, halaqah: s.halaqah, kelas: s.kelas })) });
  const q = qs[0];
  assert.deepEqual(q.opsi.map((o) => [o.label, o.nLalu, o.n]), [['lancar', 2, 2], ['cukup', 1, 1]]);
  assert.deepEqual([q.nilai, q.nilaiLalu], [83.3, 83.3]);
  assert.deepEqual(q.perubahan, { naik: 1, turun: 1, tetap: 1, dibandingkan: 3 });
  assert.deepEqual(q.turun.map((t) => [t.santri.nama, t.dari, t.ke]), [['Budi', 'lancar', 'cukup']]);
  assert.equal(qs[1].nilai, 66.7, 'Ya/Tidak → % Ya');
  assert.equal(qs[2].teks[0].jawabanLalu, 'catatan');
  const ab = q.perHalaqah.find((h) => h.halaqah === 'Abu Bakar')!;
  assert.deepEqual([ab.skor, ab.skorLalu, ab.selisih], [75, 75, 0]);
});

test('kop surat: normalisasi, URL Google Drive, tinggi tanda tangan', () => {
  const k = normalisasiKop({ kop: { mode: 'x', gambar: 'javascript:alert(1)', logo_kiri: 'data:image/png;base64,AAAA', warna: 'merah' }, ttd: { penanda: [{ jabatan: 'Mudir' }, {}, {}, {}] } }, 'Lembaga X');
  assert.deepEqual([k.kop.mode, k.kop.gambar, k.kop.nama, k.kop.warna, k.ttd.penanda.length], ['susun', null, 'Lembaga X', '#1e3a8a', 3]);
  assert.equal(k.kop.logo_kiri, 'data:image/png;base64,AAAA');
  assert.ok(kopTerisi(k.kop));
  assert.equal(rapikanUrlGambar('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing'), 'https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOpQrStUvWxYz&sz=w2000');
  assert.equal(rapikanUrlGambar(' https://contoh.id/logo.png '), 'https://contoh.id/logo.png');
  assert.equal(tinggiTtd({ aktif: false, kota: '', penanda: [] }), 0);
  assert.ok(tinggiTtd(k.ttd) > 20);
});

test('PDF: lengkap & ringkas, mendatar & tegak, dengan kop dan tanda tangan', () => {
  const a = jalan();
  const kop = normalisasiKop({ kop: { nama: 'Lembaga Uji', alamat: 'Jl. Uji' }, ttd: { kota: 'Banyumas', penanda: [{ jabatan: 'Mudir', nama: 'Ust. X' }] } });
  const rek = susunRekomendasi(a);
  const teks = (d: ReturnType<typeof buatPdfMudir>) => new TextDecoder('latin1').decode(new Uint8Array(d.output('arraybuffer')));
  for (const orientasi of ['mendatar', 'tegak'] as const) {
    const lengkap = buatPdfMudir({ lembaga: 'Lembaga Uji', judul: 'Laporan Bulanan', subjudul: 'Okt', analisis: a, rincianSantri: true, catatan: ['c'], semester: 'Ganjil', kop, orientasi, rekomendasi: rek });
    const ringkas = buatPdfMudir({ lembaga: 'Lembaga Uji', judul: 'Laporan Bulanan', subjudul: 'Okt', analisis: a, rincianSantri: true, catatan: ['c'], semester: 'Ganjil', kop, orientasi, rekomendasi: rek, ringkas: true });
    assert.ok(ringkas.getNumberOfPages() < lengkap.getNumberOfPages());
    assert.ok(ringkas.getNumberOfPages() <= 3);
    const w = lengkap.internal.pageSize.getWidth();
    assert.ok(orientasi === 'tegak' ? w < 220 : w > 280);
    for (const t of ['LEMBAGA UJI', 'Rekomendasi tindakan', 'Proyeksi target', "Kinerja per musammi'", 'Ust. X']) assert.ok(teks(lengkap).includes(t), `${orientasi}: ${t}`);
    assert.ok(!teks(ringkas).includes("Kinerja per musammi'"));
    assert.ok(teks(ringkas).includes('Ust. X'), 'tanda tangan juga di PDF ringkas');
  }
});

test('halaman Laporan Lembaga (Paket 34: satu halaman tanpa pintasan); kop di Pengaturan; migrasi kop_laporan', () => {
  const hal = read('pages/Laporan/LaporanMudirPage.tsx');
  assert.ok(hal.includes('id="laporan-ringkasan"'));
  for (const b of ['Hafalan', 'Murojaah', 'Kehadiran', 'Musammi', 'Ujian', 'Isian', 'Perhatian']) assert.ok(hal.includes(`<Bagian${b} `), b);
  assert.doesNotMatch(hal, /aria-label="Bagian laporan"/);
  assert.doesNotMatch(hal, /PDF ringkas/i);
  assert.match(read('pages/SettingsPage.tsx'), /<PengaturanKopLaporan namaLembaga=\{orgName\} logoLembaga=\{orgLogo\} tanpaJudul \/>/); // Paket 33 UI: Pengaturan › Kop & tanda tangan
  assert.match(read('components/PengaturanKopLaporan.tsx'), /ambilGambarDariUrl/);
  const sql = read('database/migrations/2026_12_12_01_kop_laporan.sql');
  assert.match(sql, /enable row level security/);
  assert.match(sql, /is_admin_of_org/);
  assert.match(sql, /octet_length\(p_data::text\) > 900000/);
  assert.match(read('lib/daftarMigrasi.ts'), /2026_12_12_01_kop_laporan\.sql/);
});
