/**
 * Paket 14 · Analisis lanjutan Laporan Lembaga (tanpa ambang batas buatan; hanya fakta, urutan, dan target milik lembaga):
 *  - proyeksi capaian target hafalan semester dari laju ziyadah,
 *  - pola berulang per santri (ziyadah 0 / kehadiran turun berturut-turut),
 *  - kinerja per musammi' (gabungan semua halaqah yang diampu),
 *  - tindak lanjut daftar perhatian periode lalu,
 *  - rekomendasi tindakan (saran; keputusan tetap di pimpinan).
 */
import type { EvaluationPeriod, PeriodRecap } from './rekapAdapter';
import { bulanSetara } from './cakupanLaporan';

const ada = (v: unknown): v is number => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const bulat = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

// ------------------------------------------------------------------ riwayat per santri
export type RiwayatSantri = Map<number, { p: EvaluationPeriod; r: PeriodRecap }[]>;

/** Rekap per santri, urut periode terbaru → terlama, hanya periode s.d. `akhir` (tanggal selesai laporan). */
export function riwayatSantri(recaps: PeriodRecap[], periode: EvaluationPeriod[], akhir: string, santriIds: Set<number>): RiwayatSantri {
  const pMap = new Map(periode.filter((p) => !p.needs_review && p.end_date <= akhir).map((p) => [p.id, p]));
  const out: RiwayatSantri = new Map();
  for (const r of recaps) {
    const p = pMap.get(r.period_id); const sid = Number(r.santri_id);
    if (!p || !santriIds.has(sid)) continue;
    const xs = out.get(sid) || [];
    xs.push({ p, r }); out.set(sid, xs);
  }
  for (const xs of out.values()) xs.sort((a, b) => b.p.end_date.localeCompare(a.p.end_date));
  return out;
}

const pctHadir = (r: PeriodRecap) => (ada(r.kehadiran_total) && Number(r.kehadiran_total) > 0 && ada(r.hadir_count)
  ? (100 * Number(r.hadir_count)) / Number(r.kehadiran_total) : ada(r.kehadiran_persen) ? Number(r.kehadiran_persen) : null);

/** Pola berulang: berapa periode TERAKHIR berturut-turut ziyadah 0, dan kehadiran turun berturut-turut. */
export function polaBerulang(riw: { p: EvaluationPeriod; r: PeriodRecap }[] | undefined) {
  let ziyadahNol = 0;
  for (const { r } of riw || []) {
    if (ada(r.total_juz) && Number(r.total_juz) >= 30) break;
    if (ada(r.ziyadah_pages) && Number(r.ziyadah_pages) === 0) ziyadahNol += 1; else break;
  }
  const h = (riw || []).map(({ r }) => pctHadir(r));
  let hadirTurun = 0;
  for (let i = 0; i + 1 < h.length; i += 1) {
    const a = h[i]; const b = h[i + 1];
    if (a !== null && b !== null && a < b - 0.05) hadirTurun += 1; else break;
  }
  const hadirTurunPoin = hadirTurun ? bulat((h[hadirTurun] as number) - (h[0] as number)) : 0;
  return { ziyadahNol, hadirTurun, hadirTurunPoin };
}

/** Laju ziyadah (halaman per bulan = 26 hari halaqah) dari maksimal 3 periode terakhir yang terisi. */
export function lajuZiyadah(riw: { p: EvaluationPeriod; r: PeriodRecap }[] | undefined): number | null {
  const xs = (riw || []).filter(({ r }) => ada(r.ziyadah_pages)).slice(0, 3);
  const b = xs.reduce((a, { p, r }) => a + bulanSetara(r, p).b, 0);
  return xs.length && b > 0 ? bulat(xs.reduce((a, { r }) => a + Number(r.ziyadah_pages), 0) / b) : null;
}

// ------------------------------------------------------------------ proyeksi target
export type StatusProyeksi = 'tercapai' | 'diperkirakan_tercapai' | 'diperkirakan_belum' | 'belum_bisa';
export const LABEL_PROYEKSI: Record<StatusProyeksi, string> = {
  tercapai: 'Sudah tercapai', diperkirakan_tercapai: 'Diperkirakan tercapai', diperkirakan_belum: 'Diperkirakan belum tercapai', belum_bisa: 'Belum bisa diperkirakan',
};
export interface Proyeksi {
  status: StatusProyeksi;
  /** perkiraan total juz di akhir semester */
  perkiraan_juz: number | null;
  kurang_juz: number | null;
  /** halaman/bulan yang dibutuhkan sampai akhir semester */
  perlu_hal: number | null;
  laju_hal: number | null;
}

/** Sisa bulan dari tanggal `dari` sampai `akhirSemester` (≥ 0). */
export const sisaBulan = (dari: string, akhirSemester: string | null | undefined) => {
  if (!akhirSemester) return null;
  const d = (new Date(`${akhirSemester}T12:00:00`).getTime() - new Date(`${dari}T12:00:00`).getTime()) / (864e5 * 30.44);
  return Number.isFinite(d) ? Math.max(0, bulat(d, 2)) : null;
};

export function proyeksiTarget(total: number | null, target: number | null, laju: number | null, sisa: number | null): Proyeksi | null {
  if (!target || total === null) return null;
  if (total >= target) return { status: 'tercapai', perkiraan_juz: total, kurang_juz: 0, perlu_hal: 0, laju_hal: laju };
  const kurang = bulat(target - total, 2);
  const perlu = sisa !== null && sisa > 0 ? bulat((kurang * 20) / sisa) : null;
  if (sisa === null || laju === null) return { status: 'belum_bisa', perkiraan_juz: null, kurang_juz: kurang, perlu_hal: perlu, laju_hal: laju };
  const perkiraan = bulat(total + (laju / 20) * sisa, 2);
  return {
    status: perkiraan >= target ? 'diperkirakan_tercapai' : 'diperkirakan_belum',
    perkiraan_juz: perkiraan, kurang_juz: kurang, perlu_hal: perlu, laju_hal: laju,
  };
}

// ------------------------------------------------------------------ kinerja musammi'
export interface BarisMusammi {
  musammi: string; halaqah: string[]; santri: number; santri_terekap: number;
  kehadiran: number | null; total_sesi: number; badal: number;
  form_terkirim: number; form_diharapkan: number;
  ziyadah_per_santri: number | null; selisih_ziyadah: number | null;
  kehadiran_santri: number | null; ujian_rata: number | null; ujian_lulus_persen: number | null;
  ziyadah_nol: number; diperkirakan_belum: number;
}
interface HalaqahUntukMusammi {
  halaqah: string; musammi: string; santri_aktif: number; santri_terekap: number;
  kehadiran_musammi: number | null; sesi_musammi: number; badal: number; form_terkirim: number; form_diharapkan: number;
  ziyadah_per_santri: number | null; selisih_ziyadah: number | null; kehadiran: number | null; ujian_rata: number | null; ujian_lulus_persen: number | null; ujian_n: number;
  ziyadah_nol: number; diperkirakan_belum: number;
}
const rataBerbobot = (xs: { v: number | null; w: number }[]) => {
  const ys = xs.filter((x) => x.v !== null && x.w > 0);
  const w = ys.reduce((a, x) => a + x.w, 0);
  return w ? bulat(ys.reduce((a, x) => a + (x.v as number) * x.w, 0) / w) : null;
};

export function kinerjaMusammi(hs: HalaqahUntukMusammi[]): BarisMusammi[] {
  const g = new Map<string, HalaqahUntukMusammi[]>();
  for (const h of hs) { const k = h.musammi || '-'; g.set(k, [...(g.get(k) || []), h]); }
  return [...g.entries()].map(([musammi, xs]) => {
    const sesi = xs.reduce((a, h) => a + h.sesi_musammi, 0);
    return {
      musammi, halaqah: xs.map((h) => h.halaqah), santri: xs.reduce((a, h) => a + h.santri_aktif, 0), santri_terekap: xs.reduce((a, h) => a + h.santri_terekap, 0),
      kehadiran: rataBerbobot(xs.map((h) => ({ v: h.kehadiran_musammi, w: h.sesi_musammi }))), total_sesi: sesi, badal: xs.reduce((a, h) => a + h.badal, 0),
      form_terkirim: xs.reduce((a, h) => a + h.form_terkirim, 0), form_diharapkan: xs.reduce((a, h) => a + h.form_diharapkan, 0),
      ziyadah_per_santri: rataBerbobot(xs.map((h) => ({ v: h.ziyadah_per_santri, w: h.santri_terekap }))),
      selisih_ziyadah: rataBerbobot(xs.map((h) => ({ v: h.selisih_ziyadah, w: h.santri_terekap }))),
      kehadiran_santri: rataBerbobot(xs.map((h) => ({ v: h.kehadiran, w: h.santri_terekap }))),
      ujian_rata: rataBerbobot(xs.map((h) => ({ v: h.ujian_rata, w: h.ujian_n }))),
      ujian_lulus_persen: rataBerbobot(xs.map((h) => ({ v: h.ujian_lulus_persen, w: h.ujian_n }))),
      ziyadah_nol: xs.reduce((a, h) => a + h.ziyadah_nol, 0), diperkirakan_belum: xs.reduce((a, h) => a + h.diperkirakan_belum, 0),
    };
  }).sort((a, b) => a.musammi.localeCompare(b.musammi, 'id'));
}

// ------------------------------------------------------------------ tindak lanjut
export interface TindakLanjut {
  label: string;
  /** santri di daftar perhatian periode lalu */
  total: number;
  membaik: { nama: string; halaqah: string; dulu: string[]; kini: string[] }[];
  tetap: { nama: string; halaqah: string; dulu: string[]; kini: string[] }[];
  memburuk: { nama: string; halaqah: string; dulu: string[]; kini: string[] }[];
  baru: number;
}
export function tindakLanjut(
  label: string, lalu: { santri_id: number; nama: string; halaqah: string; alasan: string[] }[],
  kini: { santri_id: number; nama: string; halaqah: string; alasan: string[] }[], berat: (x: string) => boolean,
): TindakLanjut {
  const mKini = new Map(kini.map((s) => [s.santri_id, s]));
  const idLalu = new Set(lalu.map((s) => s.santri_id));
  const out: TindakLanjut = { label, total: lalu.length, membaik: [], tetap: [], memburuk: [], baru: 0 };
  for (const s of lalu) {
    const k = mKini.get(s.santri_id);
    const dulu = s.alasan.filter(berat); const sekarang = (k?.alasan || []).filter(berat);
    const baris = { nama: s.nama, halaqah: k?.halaqah || s.halaqah, dulu, kini: sekarang };
    if (!k) continue; // tidak lagi di halaqah laporan ini
    if (!sekarang.length) out.membaik.push(baris);
    else if (sekarang.length > dulu.length) out.memburuk.push(baris);
    else out.tetap.push(baris);
  }
  out.total = out.membaik.length + out.tetap.length + out.memburuk.length;
  out.baru = kini.filter((s) => s.alasan.some(berat) && !idLalu.has(s.santri_id)).length;
  return out;
}

// ------------------------------------------------------------------ rekomendasi
export interface Rekomendasi { urut: number; bidang: string; temuan: string; saran: string; sasaran: string[] }
