/**
 * Kelas Saya (wali kelas) · logika murni (tanpa React/Supabase), dipakai halaman & tes.
 * Paket 19: tanggal semester datang dari server (rpc_kelas_saya → tanggal_semester: tabel semesters,
 * pengaturan lama SEMESTER_DATES_<id>, kolom tahun ajaran). Bila tetap tidak bisa dianalisis, `alasan`
 * menjelaskan sebabnya dengan bahasa sederhana — santri tetap ditampilkan.
 */
import { analisisMudir, bacaAturanMurojaah, type AnggotaMasuk, type HalaqahMasuk, type SantriMasuk, type TargetKelasMasuk } from './analisisMudir';
import { periodeDalam, periodeTahun, rentangSemester, rentangTahun, type SemesterBaris } from './cakupanLaporan';
import { semesterBerjalan, type DataCapaian, type RiwayatKelas, type SantriCapaian } from './profilSantri';
import type { EvaluationPeriod, PeriodRecap } from './rekapAdapter';
import type { PercobaanUjian } from './ujian';
import { statusSantriAktif } from './statusAktif';
import { predikatDariAturan, ringkasKelancaran, type RingkasanKelancaran } from './penilaianSetoran';

export interface DataKelasSaya {
  wali: { id: number; nama: string; kelas: string; marhalah: string; kelas_id: string } | null;
  tahun?: { id: number; name: string };
  semesters?: SemesterBaris[];
  santri?: (SantriCapaian & { mulai: string | null; sampai: string | null })[];
  periode?: EvaluationPeriod[]; recaps?: PeriodRecap[];
  halaqah?: { id: number; nama: string; is_active?: boolean }[];
  anggota?: AnggotaMasuk[]; target?: TargetKelasMasuk[]; ujian?: PercobaanUjian[];
  riwayat_kelas?: (RiwayatKelas & { student_id: number })[];
  aturan_murojaah?: string | null;
  /** Paket 40: baris fluency_rules lembaga */
  predikat?: { id: string; predicate: string; nilai: number | null; sort_order: number; is_repeat: boolean; is_active: boolean }[];
}

/** Ubah jawaban rpc_kelas_saya menjadi DataCapaian (dipakai daftar kelas & profil santri). */
export function dataDariKelasSaya(d: DataKelasSaya): DataCapaian {
  const sem = d.semesters || [];
  // Paket 20: santri non-aktif/diarsipkan tidak ditampilkan (server sudah menyaring; ini pengaman kedua)
  const santri = (d.santri || []).filter((x) => statusSantriAktif((x as { status?: string | null }).status));
  const ganjil = rentangSemester(sem, [], d.tahun?.id, 'Ganjil'); const genap = rentangSemester(sem, [], d.tahun?.id, 'Genap');
  return {
    tahunId: d.tahun?.id ?? null, tahunNama: d.tahun?.name || '-',
    santri, halaqah: d.halaqah || [], periode: d.periode || [], recaps: d.recaps || [],
    target: d.target || [], ujian: d.ujian || [], anggota: (d.anggota || []) as DataCapaian['anggota'],
    ganjil, genap, tahun: rentangTahun(ganjil, genap), aturanMurojaah: d.aturan_murojaah ?? null, predikat: predikatDariAturan(d.predikat || [], []),
  };
}

export type Analisis = ReturnType<typeof analisisMudir>;
export type PilihanRentang = 'Ganjil' | 'Genap' | 'Tahun';
export const LABEL_RENTANG: Record<PilihanRentang, string> = { Ganjil: 'Semester Ganjil', Genap: 'Semester Genap', Tahun: 'Setahun' };
export interface KeadaanKelas {
  /** semester berjalan (dipakai untuk target & proyeksi) */
  semester: 'Ganjil' | 'Genap';
  /** rentang yang sedang ditampilkan */
  rentang: PilihanRentang;
  /** periode terakhir yang sudah ada rekapnya */
  rekapTerakhir: string | null;
  analisis: Analisis | null;
  /** Bila analisis null: sebab yang bisa dipahami wali kelas, dan siapa yang perlu bertindak. */
  alasan: { judul: string; isi: string } | null;
  /** Santri kelas ini yang tidak masuk analisis (belum tercatat di halaqah mana pun pada semester ini). */
  tanpaHalaqah: DataCapaian['santri'];
  /** Paket 40: kelancaran tiap santri = rata-rata rekap dalam rentang yang ditampilkan. */
  kelancaran: Map<number, RingkasanKelancaran>;
}

export function keadaanKelas(data: DataCapaian, hari?: string, pilihan?: PilihanRentang): KeadaanKelas {
  const semester = semesterBerjalan(data, hari);
  const pilih: PilihanRentang = pilihan || semester;
  const rentang = pilih === 'Tahun' ? data.tahun : pilih === 'Genap' ? data.genap : data.ganjil;
  const dasar = { semester, rentang: pilih, rekapTerakhir: null as string | null, kelancaran: new Map<number, RingkasanKelancaran>() };
  if (!data.santri.length) {
    return { ...dasar, analisis: null, tanpaHalaqah: [], alasan: { judul: 'Belum ada santri di kelas ini', isi: 'Minta admin lembaga mengisi kelas santri (menu Santri) untuk tahun ajaran ini.' } };
  }
  if (!rentang.mulai || !rentang.selesai) {
    return { ...dasar, analisis: null, tanpaHalaqah: [], alasan: { judul: 'Tanggal semester belum diatur', isi: 'Minta admin lembaga mengisi tanggal semester di menu Tahun Ajaran. Daftar santri tetap bisa dibuka.' } };
  }
  const ps = periodeDalam(periodeTahun(data.periode, data.tahunId, data.tahun), rentang);
  if (!ps.length) {
    return { ...dasar, analisis: null, tanpaHalaqah: [], alasan: { judul: `Belum ada periode evaluasi di ${LABEL_RENTANG[pilih].toLowerCase()}`, isi: 'Rekap muncul setelah admin membuat periode evaluasi dan musammi\' merekap santri. Daftar santri tetap bisa dibuka.' } };
  }
  const analisis = analisisMudir({
    jenis: 'semester', periode: ps, semuaPeriode: data.periode, recaps: data.recaps, forms: [],
    halaqah: data.halaqah as unknown as HalaqahMasuk[], santri: data.santri as unknown as SantriMasuk[],
    anggota: data.anggota as unknown as AnggotaMasuk[], target: data.target, semester,
    aturanMurojaah: bacaAturanMurojaah(data.aturanMurojaah ?? undefined),
    akhirSemester: (semester === 'Genap' ? data.genap.selesai : data.ganjil.selesai) || rentang.selesai || null,
  });
  const ada = new Set(analisis.perSantri.map((x) => Number(x.santri_id)));
  const tanpaHalaqah = data.santri.filter((x) => !ada.has(Number(x.id)));
  const terisi = new Set(data.recaps.map((r) => String(r.period_id)));
  const akhir = [...ps].sort((x, y) => y.end_date.localeCompare(x.end_date)).find((p) => terisi.has(String(p.id)));
  const idP = new Set(ps.map((p) => p.id));
  const kelancaran = new Map(data.santri.map((x) => [Number(x.id), ringkasKelancaran(data.recaps.filter((r) => Number(r.santri_id) === Number(x.id) && idP.has(r.period_id)), data.predikat || [])] as const)
    .filter(([, r]) => r.jumlah > 0));
  return { ...dasar, kelancaran, rekapTerakhir: akhir?.name ?? null, analisis, alasan: null, tanpaHalaqah };
}

export type BarisKelasSaya = Analisis['perSantri'][number];
/** Murojaah di bawah target bulanan (bila target & data murojaah ada). */
export const murojaahKurang = (x: BarisKelasSaya) =>
  x.murojaah_juz_per_bulan !== null && x.target_murojaah !== null && x.target_murojaah > 0 && x.murojaah_juz_per_bulan < x.target_murojaah;
/** Perlu perhatian = belum direkap atau diperkirakan belum capai target hafalan. Murojaah di bawah target
 *  ditandai di baris (bukan saringan), agar daftar ini tidak penuh bila target murojaah lembaga tinggi. */
export const perluPerhatian = (x: BarisKelasSaya) => !x.terekap || x.proyeksi?.status === 'diperkirakan_belum';

export type StatusKelas = 'tercapai' | 'jalur' | 'belum' | 'direkap' | 'tanpa_target';
export const statusSantri = (x: BarisKelasSaya): StatusKelas => {
  if (!x.terekap) return 'direkap';
  const st = x.proyeksi?.status;
  if (st === 'tercapai') return 'tercapai';
  if (st === 'diperkirakan_tercapai') return 'jalur';
  if (st === 'diperkirakan_belum') return 'belum';
  return 'tanpa_target';
};
export function sebaranStatus(perSantri: BarisKelasSaya[]): Record<StatusKelas, number> {
  const n: Record<StatusKelas, number> = { tercapai: 0, jalur: 0, belum: 0, direkap: 0, tanpa_target: 0 };
  perSantri.forEach((x) => { n[statusSantri(x)] += 1; });
  return n;
}
/** Rata-rata target murojaah bulanan santri kelas (garis rujukan pada grafik). */
export const rataTargetMurojaah = (perSantri: BarisKelasSaya[]): number | null => {
  const t = perSantri.map((x) => x.target_murojaah).filter((v): v is number => v !== null && v > 0);
  return t.length ? Math.round((t.reduce((a, b) => a + b, 0) / t.length) * 10) / 10 : null;
};
