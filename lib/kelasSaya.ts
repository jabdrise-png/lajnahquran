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
}

/** Ubah jawaban rpc_kelas_saya menjadi DataCapaian (dipakai daftar kelas & profil santri). */
export function dataDariKelasSaya(d: DataKelasSaya): DataCapaian {
  const sem = d.semesters || [];
  const ganjil = rentangSemester(sem, [], d.tahun?.id, 'Ganjil'); const genap = rentangSemester(sem, [], d.tahun?.id, 'Genap');
  return {
    tahunId: d.tahun?.id ?? null, tahunNama: d.tahun?.name || '-',
    santri: d.santri || [], halaqah: d.halaqah || [], periode: d.periode || [], recaps: d.recaps || [],
    target: d.target || [], ujian: d.ujian || [], anggota: (d.anggota || []) as DataCapaian['anggota'],
    ganjil, genap, tahun: rentangTahun(ganjil, genap), aturanMurojaah: d.aturan_murojaah ?? null,
  };
}

export type Analisis = ReturnType<typeof analisisMudir>;
export interface KeadaanKelas {
  semester: 'Ganjil' | 'Genap';
  analisis: Analisis | null;
  /** Bila analisis null: sebab yang bisa dipahami wali kelas, dan siapa yang perlu bertindak. */
  alasan: { judul: string; isi: string } | null;
  /** Santri kelas ini yang tidak masuk analisis (belum tercatat di halaqah mana pun pada semester ini). */
  tanpaHalaqah: DataCapaian['santri'];
}

export function keadaanKelas(data: DataCapaian, hari?: string): KeadaanKelas {
  const semester = semesterBerjalan(data, hari);
  const rentang = semester === 'Genap' ? data.genap : data.ganjil;
  if (!data.santri.length) {
    return { semester, analisis: null, tanpaHalaqah: [], alasan: { judul: 'Belum ada santri di kelas ini', isi: 'Minta admin lembaga mengisi kelas santri (menu Santri) untuk tahun ajaran ini.' } };
  }
  if (!rentang.mulai || !rentang.selesai) {
    return { semester, analisis: null, tanpaHalaqah: [], alasan: { judul: 'Tanggal semester belum diatur', isi: 'Minta admin lembaga mengisi tanggal semester di menu Tahun Ajaran. Daftar santri tetap bisa dibuka.' } };
  }
  const ps = periodeDalam(periodeTahun(data.periode, data.tahunId, data.tahun), rentang);
  if (!ps.length) {
    return { semester, analisis: null, tanpaHalaqah: [], alasan: { judul: `Belum ada periode evaluasi di semester ${semester}`, isi: 'Rekap muncul setelah admin membuat periode evaluasi dan musammi\' merekap santri. Daftar santri tetap bisa dibuka.' } };
  }
  const analisis = analisisMudir({
    jenis: 'semester', periode: ps, semuaPeriode: data.periode, recaps: data.recaps, forms: [],
    halaqah: data.halaqah as unknown as HalaqahMasuk[], santri: data.santri as unknown as SantriMasuk[],
    anggota: data.anggota as unknown as AnggotaMasuk[], target: data.target, semester,
    aturanMurojaah: bacaAturanMurojaah(data.aturanMurojaah ?? undefined),
    akhirSemester: rentang.selesai || null,
  });
  const ada = new Set(analisis.perSantri.map((x) => Number(x.santri_id)));
  const tanpaHalaqah = data.santri.filter((x) => !ada.has(Number(x.id)));
  return { semester, analisis, alasan: null, tanpaHalaqah };
}
