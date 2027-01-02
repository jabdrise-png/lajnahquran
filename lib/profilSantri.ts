/**
 * Profil Capaian Santri (urutan 4): seluruh capaian satu santri dalam satu tahun ajaran, dari rekap periode (v2).
 * Angka "per bulan" disetarakan menurut panjang periode, sama dengan Laporan Lembaga.
 */
import type { EvaluationPeriod, PeriodRecap } from './rekapAdapter';
import { bulanSetara, labelPeriode } from './cakupanLaporan';
import { hariPeriode } from './bulanPeriode';
import { nilaiKelancaran, type PredikatKelancaran } from './penilaianSetoran';
import { proyeksiTarget, type Proyeksi } from './analisisLanjut';
import type { Rentang } from './cakupanLaporan';
import type { SantriMasuk, TargetKelasMasuk } from './analisisMudir';
import type { PercobaanUjian } from './ujian';


export interface BarisRiwayat {
  periode: EvaluationPeriod; label: string; halaqah: string;
  ziyadah: number | null; murojaah: number | null; kehadiran: number | null; kelancaran: string | null; kelancaran_nilai: number | null; total_juz: number | null; catatan: string | null;
  /** murojaah setara juz per bulan — sebanding dengan target murojaah */
  murojaah_juz_bln: number | null;
}
export interface ProfilSantri {
  riwayat: BarisRiwayat[];
  total_juz: number | null; target_hafalan: number | null; capaian: number | null;
  ziyadah_per_bulan: number | null; murojaah_juz_per_bulan: number | null; kehadiran: number | null;
  ziyadah_total: number;
  proyeksi: Proyeksi | null;
  grafik: { label: string; total_juz: number | null; ziyadah: number | null; ziyadah_bln: number | null; murojaah_juz_bln: number | null; murojaah_juz: number | null; hari: number; kehadiran: number | null }[];
}

const ada = (v: unknown) => v !== null && v !== undefined && v !== '';
const r1 = (x: number) => Math.round(x * 10) / 10;

export function profilSantri(o: {
  santriId: number; periode: EvaluationPeriod[]; recaps: PeriodRecap[];
  namaHalaqah: (id: number | null) => string; target_hafalan: number | null; sisaBulan: number | null;
  predikat?: PredikatKelancaran[];
}): ProfilSantri {
  const pMap = new Map(o.periode.filter((p) => !p.needs_review).map((p) => [p.id, p]));
  const rs = o.recaps.filter((r) => Number(r.santri_id) === o.santriId && pMap.has(r.period_id));
  const riwayat: BarisRiwayat[] = rs.map((r) => {
    const p = pMap.get(r.period_id)!;
    const kh = ada(r.kehadiran_persen) ? Number(r.kehadiran_persen) : Number(r.kehadiran_total) > 0 ? (Number(r.hadir_count) / Number(r.kehadiran_total)) * 100 : null;
    return {
      periode: p, label: labelPeriode(p), halaqah: o.namaHalaqah(r.halaqah_id === null ? null : Number(r.halaqah_id)),
      ziyadah: ada(r.ziyadah_pages) ? Number(r.ziyadah_pages) : null, murojaah: ada(r.murojaah_pages) ? Number(r.murojaah_pages) : null,
      kehadiran: kh === null ? null : Math.round(kh), kelancaran: r.kelancaran || null, kelancaran_nilai: nilaiKelancaran(r, o.predikat || []),
      total_juz: ada(r.total_juz) ? Number(r.total_juz) : null, catatan: r.notes || null,
      murojaah_juz_bln: ada(r.murojaah_pages) ? r1(Number(r.murojaah_pages) / 20 / bulanSetara(p)) : null,
    };
  }).filter((b) => [b.ziyadah, b.murojaah, b.total_juz, b.kehadiran].some((v) => v !== null && v !== 0) || b.catatan)
    .sort((a, b) => b.periode.start_date.localeCompare(a.periode.start_date));

  const zs = rs.filter((r) => ada(r.ziyadah_pages)); const ms = rs.filter((r) => ada(r.murojaah_pages));
  const b = (xs: PeriodRecap[]) => xs.reduce((a, r) => a + bulanSetara(pMap.get(r.period_id)), 0);
  const zB = b(zs); const mB = b(ms);
  const zSum = zs.reduce((a, r) => a + Number(r.ziyadah_pages), 0);
  const hadir = rs.reduce((a, r) => a + (Number(r.hadir_count) || 0), 0); const sesi = rs.reduce((a, r) => a + (Number(r.kehadiran_total) || 0), 0);
  const terakhir = riwayat.find((x) => x.total_juz !== null)?.total_juz ?? null;
  // laju untuk proyeksi: 3 periode terakhir yang berisi ziyadah
  const tiga = [...zs].sort((x, y) => pMap.get(y.period_id)!.start_date.localeCompare(pMap.get(x.period_id)!.start_date)).slice(0, 3);
  const lajuTiga = b(tiga) > 0 ? r1(tiga.reduce((a, r) => a + Number(r.ziyadah_pages), 0) / b(tiga)) : null;
  return {
    riwayat,
    total_juz: terakhir, target_hafalan: o.target_hafalan,
    capaian: terakhir !== null && o.target_hafalan ? Math.min(100, Math.round((terakhir / o.target_hafalan) * 100)) : null,
    ziyadah_per_bulan: zB > 0 ? r1(zSum / zB) : null,
    murojaah_juz_per_bulan: mB > 0 ? r1(ms.reduce((a, r) => a + Number(r.murojaah_pages), 0) / mB / 20) : null,
    kehadiran: sesi > 0 ? Math.round((hadir / sesi) * 100) : null,
    ziyadah_total: r1(zSum),
    proyeksi: proyeksiTarget(terakhir, o.target_hafalan, lajuTiga, o.sisaBulan),
    grafik: [...riwayat].reverse().map((x) => ({ label: x.label, total_juz: x.total_juz, ziyadah: x.ziyadah, ziyadah_bln: x.ziyadah === null ? null : r1(x.ziyadah / bulanSetara(x.periode)),
      murojaah_juz_bln: x.murojaah_juz_bln, murojaah_juz: x.murojaah === null ? null : r1(x.murojaah / 20), hari: hariPeriode(x.periode.start_date, x.periode.end_date), kehadiran: x.kehadiran })),
  };
}

// ---------------------------------------------------------------- sumber data (admin/musammi: data aplikasi; wali kelas: rpc_kelas_saya)

export interface SantriCapaian extends SantriMasuk { kode?: string | null; nis?: string | null; telegram_chat_id?: string | null }
export interface HalaqahCapaian { id: number; nama: string; musammi?: { nama?: string } | null }
export interface AnggotaCapaian { halaqah_id: number; student_id: number; valid_from: string; valid_to: string | null }
export interface RiwayatKelas { class_name: string | null; marhalah_name: string | null; berlaku_mulai: string; berlaku_sampai: string | null }
export interface DataCapaian {
  tahunId: number | string | null; tahunNama: string;
  santri: SantriCapaian[]; halaqah: HalaqahCapaian[];
  periode: EvaluationPeriod[]; recaps: PeriodRecap[];
  target: TargetKelasMasuk[]; ujian: PercobaanUjian[]; anggota: AnggotaCapaian[];
  ganjil: Rentang; genap: Rentang; tahun: Rentang;
  aturanMurojaah: string | null;
  predikat?: PredikatKelancaran[];
}

/** Semester yang sedang berjalan menurut tanggal (untuk target & proyeksi). */
export const semesterBerjalan = (d: Pick<DataCapaian, 'genap'>, hari = new Date().toISOString().slice(0, 10)): 'Ganjil' | 'Genap' =>
  (d.genap.mulai && hari >= d.genap.mulai ? 'Genap' : 'Ganjil');

/** Ringkasan teks untuk dikirim ke wali santri (Telegram). */
export function pesanCapaian(nama: string, tahun: string, p: ProfilSantri, labelProyeksi: string | null): string {
  const f = (v: number | null, s: string) => (v === null ? '-' : `${String(v).replace('.', ',')} ${s}`);
  const akhir = p.riwayat[0];
  return [
    `Assalamu'alaikum. Laporan capaian tahfidz ananda ${nama} (tahun ajaran ${tahun}):`,
    `• Total hafalan: ${f(p.total_juz, 'juz')}${p.target_hafalan ? ` (target ${String(p.target_hafalan).replace('.', ',')} juz${labelProyeksi ? ` · ${labelProyeksi.toLowerCase()}` : ''})` : ''}`,
    `• Ziyadah rata-rata: ${f(p.ziyadah_per_bulan, 'halaman per bulan')}`,
    `• Murojaah rata-rata: ${f(p.murojaah_juz_per_bulan, 'juz per bulan')}`,
    `• Kehadiran: ${p.kehadiran === null ? '-' : `${p.kehadiran}%`}`,
    ...(akhir ? [`Periode terakhir (${akhir.label}): ziyadah ${f(akhir.ziyadah, 'hal')}, murojaah ${f(akhir.murojaah, 'hal')}.`] : []),
    'Jazakumullahu khairan.',
  ].join('\n');
}
