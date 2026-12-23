/**
 * Paket 13 · Analisis Laporan Mudir — angka keputusan untuk mudir/koordinator.
 * Dipakai layar Laporan Mudir (grafik) dan PDF (lib/laporanMudirPdf.ts). Diuji di tests/v2/paket13.test.ts.
 *
 * Paket 14: TANPA ambang batas buatan. Laporan hanya menyajikan angka, perbandingan, urutan, dan
 *  target milik lembaga sendiri (target hafalan kelas, target murojaah, KKM rubrik).
 *
 * Aturan ketepatan:
 *  - Penyebut = santri yang SEHARUSNYA ada di halaqah utama selama periode (keanggotaan beririsan dengan periode),
 *    bukan hanya santri yang punya rekap. Santri tanpa rekap tetap terhitung dan muncul di kelengkapan data.
 *  - Nilai kosong (belum diisi) ≠ 0: rata-rata hanya dari santri yang nilainya terisi; yang kosong dihitung di kelengkapan.
 *  - Ziyadah & murojaah dibandingkan PER SANTRI PER BULAN agar halaqah besar/kecil dan laporan bulanan/semester sebanding.
 *  - Kehadiran = Σhadir / Σsesi (bila jumlah sesi tidak ada: rata-rata persen).
 *  - Total hafalan, kelancaran, halaqah = dari periode TERAKHIR yang punya nilai.
 *  - Target hafalan = target total juz kelas untuk semester aktif (Target & Periode Evaluasi).
 *  - Target murojaah = target bulanan (juz) per marhalah menurut capaian hafalan (TARGET_MUROJAAH_GLOBAL).
 */
import { bulanSetara, labelPeriode, HARI_HALAQAH_SEBULAN } from './cakupanLaporan';
import type { PeriodRecap, PeriodForm, EvaluationPeriod } from './rekapAdapter';
import type { PercobaanUjian } from './ujian';
import {
  riwayatSantri, polaBerulang, lajuZiyadah, proyeksiTarget, sisaBulan, kinerjaMusammi, tindakLanjut,
  type Proyeksi, type BarisMusammi, type TindakLanjut, type Rekomendasi, type StatusProyeksi,
} from './analisisLanjut';
export { LABEL_PROYEKSI } from './analisisLanjut';
export type { Proyeksi, BarisMusammi, TindakLanjut, Rekomendasi, StatusProyeksi } from './analisisLanjut';

// ------------------------------------------------------------------ tipe masukan
export interface SantriMasuk { id: number | string; nama: string; kode?: string | null; kelas?: string | null; marhalah?: string | null; kelas_id?: string | null; marhalah_id?: string | null }
export interface HalaqahMasuk { id: number | string; nama: string; musammi?: { nama?: string } | null; santri?: { id: number | string }[] | null; is_active?: boolean | null }
export interface AnggotaMasuk { halaqah_id: number | string; student_id: number | string; status?: string | null; valid_from?: string | null; valid_to?: string | null }
export interface TargetKelasMasuk { semester?: string | null; marhalah?: string | null; kelas?: string | null; marhalah_id?: string | null; kelas_id?: string | null; target_hafalan?: number | string | null }
export type AturanMurojaah = Record<string, { min_capaian: number; target: number }[]>;
export interface KehadiranMusammiMasuk { halaqah_id: number | string; total: number; hadir: number; badal: number }
export interface UjianMasuk {
  percobaan: PercobaanUjian[];
  periodeUjian: { id: string; ke: number; label: string; semester: string }[];
  kkm: number;
  semester: string;
}

export interface InputAnalisis {
  jenis: 'bulanan' | 'semester';
  /** periode laporan (bulanan: satu; semester: semua dalam tanggal semester) */
  periode: EvaluationPeriod[];
  /** semua periode yang sah (untuk tren & pembanding) */
  semuaPeriode: EvaluationPeriod[];
  recaps: PeriodRecap[];
  forms: PeriodForm[];
  /** halaqah utama yang ikut laporan (sudah disaring) */
  halaqah: HalaqahMasuk[];
  /** santri aktif yang ikut laporan (sudah disaring) */
  santri: SantriMasuk[];
  anggota: AnggotaMasuk[];
  target: TargetKelasMasuk[];
  semester: string;
  aturanMurojaah: AturanMurojaah | null;
  urutanKelancaran?: string[];
  ujian?: UjianMasuk | null;
  kehadiranMusammi?: KehadiranMusammiMasuk[] | null;
  /** jumlah periode dalam rentang yang ditandai "perlu dicek" (tidak dihitung) */
  periodePerluDicek?: number;
  /** tanggal akhir semester (untuk proyeksi target) */
  akhirSemester?: string | null;
  /** internal: analisis periode lalu untuk tindak lanjut (tanpa analisis lanjutan) */
  _ringan?: boolean;
}

// ------------------------------------------------------------------ tipe keluaran
export interface Kpi {
  santri_aktif: number; santri_terekap: number; halaqah: number;
  ziyadah_per_santri: number | null; ziyadah_total: number;
  murojaah_juz_per_santri: number | null;
  kehadiran: number | null; kehadiran_musammi: number | null;
  rata_total_juz: number | null;
  target_hafalan_tercapai: number; target_hafalan_dinilai: number; capaian_hafalan: number | null;
  murojaah_memenuhi: number; murojaah_dinilai: number;
  kelengkapan: number | null;
  form_terkirim: number; form_diharapkan: number;
}
export interface BarisSantriMudir {
  santri_id: number; nama: string; nis: string; marhalah: string; kelas: string;
  halaqah_id: number | null; halaqah: string;
  terekap: boolean;
  ziyadah: number | null; ziyadah_per_bulan: number | null;
  murojaah_juz_per_bulan: number | null; target_murojaah: number | null;
  kehadiran: number | null; total_juz: number | null; target_hafalan: number | null; capaian_hafalan: number | null;
  kelancaran: string | null;
  ujian_rata: number | null; ujian_lulus: boolean | null;
  proyeksi: Proyeksi | null;
  pola: { ziyadahNol: number; hadirTurun: number; hadirTurunPoin: number };
  alasan: string[];
}
export interface BarisHalaqahMudir {
  halaqah_id: number; halaqah: string; musammi: string;
  santri_aktif: number; santri_terekap: number; kelengkapan: number | null;
  ziyadah_per_santri: number | null; ziyadah_total: number; ziyadah_nol: number;
  murojaah_juz_per_santri: number | null; murojaah_memenuhi_persen: number | null;
  kehadiran: number | null; kehadiran_musammi: number | null; badal: number;
  rata_total_juz: number | null; capaian_hafalan: number | null; target_tercapai: number; target_dinilai: number;
  ujian_rata: number | null; ujian_lulus_persen: number | null; ujian_n: number; ujian_belum_lulus: number;
  sesi_musammi: number; diperkirakan_belum: number; belum_direkap: number;
  form_terkirim: number; form_diharapkan: number;
  selisih_ziyadah: number | null; selisih_kehadiran: number | null;
  kelancaran: Record<string, number>;
  alasan: string[];
  /** halaqah sudah dinonaktifkan/diganti (laporan tetap memuat masa aktifnya) */
  nonaktif?: boolean;
  /** santri yang pernah di halaqah ini dalam rentang lalu pindah ke halaqah lain */
  santri_pindah?: number;
}
export interface TitikTren { periode_id: string; label: string; ziyadah_per_santri: number | null; murojaah_juz_per_santri: number | null; kehadiran: number | null; santri_terekap: number; rata_total_juz: number | null }
export interface BarisKelas { marhalah: string; kelas: string; santri: number; ziyadah_per_santri: number | null; rata_total_juz: number | null; target_hafalan: number | null; capaian_hafalan: number | null; tercapai: number; dinilai: number }
export interface RingkasUjianBulanan {
  n: number; rata: number | null; lulus_persen: number | null; kkm: number;
  perPeriode: { ke: number; label: string; n: number; rata: number | null; lulus_persen: number | null }[];
  semester: { n: number; rata: number | null; lulus_persen: number | null };
}
export interface AnalisisMudir {
  kpi: Kpi;
  kpiLalu: Kpi | null;
  labelLalu: string | null;
  tren: TitikTren[];
  perHalaqah: BarisHalaqahMudir[];
  perSantri: BarisSantriMudir[];
  perKelas: BarisKelas[];
  kelancaran: { label: string; n: number }[];
  urutanKelancaran: string[];
  sebaranJuz: { label: string; n: number }[];
  ujian: RingkasUjianBulanan | null;
  kelengkapan: {
    persen: number | null; santri_periode: number; santri_periode_terisi: number;
    santri_tanpa_rekap: number; ziyadah_kosong: number; form_belum: { halaqah: string; musammi: string; periode: string }[];
    periode_perlu_dicek: number;
  };
  perhatian: { halaqah: BarisHalaqahMudir[]; santri: BarisSantriMudir[] };
  kesimpulan: string[];
  /** Paket 14 */
  musammi: BarisMusammi[];
  proyeksi: {
    hitung: Record<StatusProyeksi, number>; dinilai: number; sisa_bulan: number | null;
    perHalaqah: { halaqah: string; hitung: Record<StatusProyeksi, number> }[];
    perKelas: { kelas: string; hitung: Record<StatusProyeksi, number> }[];
  };
  kehadiranTerendah: BarisSantriMudir[];
  tindakLanjut: TindakLanjut | null;
}

// ------------------------------------------------------------------ bantu
const bulat = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const ada = (v: unknown): v is number => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const rata = (xs: (number | null | undefined)[], d = 2): number | null => {
  const ys = xs.filter(ada).map(Number);
  return ys.length ? bulat(ys.reduce((a, b) => a + b, 0) / ys.length, d) : null;
};
const persen = (a: number, b: number, d = 1): number | null => (b > 0 ? bulat((100 * a) / b, d) : null);
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase();

/** Label periode: judul buatan lembaga (lib/cakupanLaporan). */
export { labelPeriode };

/** Rekap yang benar-benar berisi (bukan baris kosong). */
export const rekapBerisi = (r: Pick<PeriodRecap, 'ziyadah_pages' | 'murojaah_pages' | 'total_juz' | 'kehadiran_persen' | 'hadir_count'>) =>
  ada(r.ziyadah_pages) || ada(r.murojaah_pages) || ada(r.total_juz) || ada(r.kehadiran_persen) || ada(r.hadir_count);

/** Σhadir/Σtotal; tanpa jumlah sesi → rata-rata persen. Mengembalikan juga pembilang/penyebut untuk digabung. */
function kehadiran(rs: Pick<PeriodRecap, 'hadir_count' | 'kehadiran_total' | 'kehadiran_persen'>[]): number | null {
  const dgn = rs.filter((r) => ada(r.kehadiran_total) && Number(r.kehadiran_total) > 0 && ada(r.hadir_count));
  if (dgn.length) {
    const h = dgn.reduce((a, r) => a + Number(r.hadir_count), 0);
    const t = dgn.reduce((a, r) => a + Number(r.kehadiran_total), 0);
    return bulat((100 * h) / t, 1);
  }
  return rata(rs.map((r) => r.kehadiran_persen), 1);
}

/** Santri yang seharusnya ada di halaqah utama selama rentang → halaqah (keanggotaan terbaru yang beririsan). */
/** Cache per panggilan analisis (kunci: objek Set santri yang dibuat sekali per analisis). */
const memoHarap = new WeakMap<Set<number>, Map<string, Map<number, number>>>();
export function santriDiharapkan(
  mulai: string, selesai: string, anggota: AnggotaMasuk[], halaqah: HalaqahMasuk[], santriIds: Set<number>,
): Map<number, number> {
  const kunci = `${mulai}|${selesai}`;
  let m = memoHarap.get(santriIds);
  if (!m) { m = new Map(); memoHarap.set(santriIds, m); }
  const ada0 = m.get(kunci);
  if (ada0) return new Map(ada0);
  const hasil = santriDiharapkan0(mulai, selesai, anggota, halaqah, santriIds);
  m.set(kunci, hasil);
  return new Map(hasil);
}
function santriDiharapkan0(
  mulai: string, selesai: string, anggota: AnggotaMasuk[], halaqah: HalaqahMasuk[], santriIds: Set<number>,
): Map<number, number> {
  const hIds = new Set(halaqah.map((h) => Number(h.id)));
  const keluar = new Map<number, { hid: number; dari: string }>();
  if (anggota.length) {
    for (const a of anggota) {
      const sid = Number(a.student_id); const hid = Number(a.halaqah_id);
      if (!hIds.has(hid) || !santriIds.has(sid)) continue;
      const dari = a.valid_from || '0000-01-01';
      const sampai = a.valid_to || '9999-12-31';
      if (dari > selesai || sampai < mulai) continue;
      const lama = keluar.get(sid);
      if (!lama || dari > lama.dari) keluar.set(sid, { hid, dari });
    }
  } else {
    // data lama tanpa riwayat keanggotaan: pakai anggota halaqah saat ini
    for (const h of halaqah) for (const s of h.santri || []) if (santriIds.has(Number(s.id))) keluar.set(Number(s.id), { hid: Number(h.id), dari: '' });
  }
  return new Map([...keluar.entries()].map(([sid, v]) => [sid, v.hid]));
}

/** Target total juz kelas santri untuk semester aktif. */
export function targetHafalanSantri(s: SantriMasuk, target: TargetKelasMasuk[], semester: string): number | null {
  const cocok = target.filter((t) => (!t.semester || norm(t.semester) === norm(semester))
    && ((t.kelas_id && s.kelas_id && String(t.kelas_id) === String(s.kelas_id)) || (norm(t.kelas) && norm(t.kelas) === norm(s.kelas)))
    && ((t.marhalah_id && s.marhalah_id && String(t.marhalah_id) === String(s.marhalah_id)) || (norm(t.marhalah) && norm(t.marhalah) === norm(s.marhalah)) || (!t.marhalah && !t.marhalah_id)));
  const t = cocok.find((x) => norm(x.semester) === norm(semester)) || cocok[0];
  const v = t ? Number(t.target_hafalan) : 0;
  return v > 0 ? v : null;
}

/** Target murojaah bulanan (juz) menurut marhalah & capaian hafalan. */
export function targetMurojaahSantri(marhalah: string | null | undefined, totalJuz: number | null, aturan: AturanMurojaah | null): number | null {
  if (!aturan) return null;
  const kunci = Object.keys(aturan).find((k) => norm(k) === norm(marhalah));
  const rules = kunci ? aturan[kunci] : aturan['*'] || null;
  if (!Array.isArray(rules) || !rules.length) return null;
  const tj = totalJuz ?? 0;
  const r = [...rules].sort((a, b) => (Number(b.min_capaian) || 0) - (Number(a.min_capaian) || 0)).find((x) => tj >= (Number(x.min_capaian) || 0));
  return r && Number(r.target) > 0 ? Number(r.target) : null;
}

// ------------------------------------------------------------------ agregat satu jendela periode
interface AgSantri {
  hid: number | null; berisi: boolean;
  /** zB/mB = "bulan setara" (hari halaqah ÷ 26) dari rekap yang berisi ziyadah/murojaah */
  zSum: number; zN: number; zB: number; mSum: number; mN: number; mB: number;
  rs: PeriodRecap[]; total_juz: number | null; kelancaran: string | null;
}

function agregat(periode: EvaluationPeriod[], recaps: PeriodRecap[], santriIds: Set<number>, hIds: Set<number> | null) {
  const ids = new Set(periode.map((p) => p.id));
  const akhir = new Map(periode.map((p) => [p.id, p.end_date]));
  const pMap = new Map(periode.map((p) => [p.id, p]));
  const bs = (r: PeriodRecap) => bulanSetara(r, pMap.get(r.period_id)).b;
  const per = new Map<number, PeriodRecap[]>();
  for (const r of recaps) {
    if (!ids.has(r.period_id) || !santriIds.has(Number(r.santri_id))) continue;
    if (hIds && r.halaqah_id !== null && r.halaqah_id !== undefined && !hIds.has(Number(r.halaqah_id))) continue;
    const k = Number(r.santri_id);
    per.set(k, [...(per.get(k) || []), r]);
  }
  const hasil = new Map<number, AgSantri>();
  for (const [sid, rs0] of per) {
    const rs = [...rs0].sort((a, b) => String(akhir.get(b.period_id)).localeCompare(String(akhir.get(a.period_id))));
    const terakhir = <K extends keyof PeriodRecap>(k: K) => rs.find((r) => r[k] !== null && r[k] !== undefined && r[k] !== '')?.[k] ?? null;
    const zs = rs.filter((r) => ada(r.ziyadah_pages)); const ms = rs.filter((r) => ada(r.murojaah_pages));
    const tj = terakhir('total_juz');
    hasil.set(sid, {
      hid: ada(terakhir('halaqah_id')) ? Number(terakhir('halaqah_id')) : null,
      berisi: rs.some(rekapBerisi),
      zSum: zs.reduce((a, r) => a + Number(r.ziyadah_pages), 0), zN: zs.length, zB: zs.reduce((a, r) => a + bs(r), 0),
      mSum: ms.reduce((a, r) => a + Number(r.murojaah_pages), 0), mN: ms.length, mB: ms.reduce((a, r) => a + bs(r), 0),
      rs, total_juz: ada(tj) ? Number(tj) : null, kelancaran: (terakhir('kelancaran') as string | null) || null,
    });
  }
  return hasil;
}

/** KPI ringkas untuk satu jendela (dipakai periode ini, periode lalu, dan tren). */
/**
 * populasi diisi = mode PEMBANDING (periode lalu & tren): santri laporan ini, rekap dari halaqah mana pun
 * (halaqah tahun lalu berbeda id), tanpa hitungan kelengkapan/form.
 */
function hitungKpi(inp: InputAnalisis, periode: EvaluationPeriod[], santriIds: Set<number>, hIds: Set<number>, sMap: Map<number, SantriMasuk>, populasi?: Map<number, number>): { kpi: Kpi; ag: Map<number, AgSantri>; harap: Map<number, number>; cakupan: { n: number; isi: number; zKosong: number; tanpa: Set<number> } } {
  if (populasi) {
    const ag = agregat(periode, inp.recaps, new Set(populasi.keys()), null);
    const harap = new Map([...populasi.entries()].filter(([sid]) => ag.get(sid)?.berisi));
    const k = kpiDari(inp, ag, harap, sMap);
    return { ag, harap, cakupan: { n: 0, isi: 0, zKosong: 0, tanpa: new Set() }, kpi: { ...k, santri_aktif: populasi.size, halaqah: new Set(harap.values()).size, kelengkapan: null, kehadiran_musammi: null, form_terkirim: 0, form_diharapkan: 0 } };
  }
  const ag = agregat(periode, inp.recaps, santriIds, hIds);
  const mulai = periode.reduce((a, p) => (p.start_date < a ? p.start_date : a), '9999-12-31');
  const selesai = periode.reduce((a, p) => (p.end_date > a ? p.end_date : a), '0000-01-01');
  const harap = santriDiharapkan(mulai, selesai, inp.anggota, inp.halaqah, santriIds);
  for (const [sid, a] of ag) if (a.berisi && !harap.has(sid) && a.hid !== null) harap.set(sid, a.hid);
  for (const [sid, a] of ag) if (a.hid !== null && harap.has(sid)) harap.set(sid, a.hid); // rekap menang (pindah halaqah)

  // cakupan per periode: santri-periode yang terisi
  let n = 0; let isi = 0; let zKosong = 0; const tanpa = new Set<number>();
  for (const p of periode) {
    const hp = santriDiharapkan(p.start_date, p.end_date, inp.anggota, inp.halaqah, santriIds);
    const rp = inp.recaps.filter((r) => r.period_id === p.id && santriIds.has(Number(r.santri_id)));
    for (const r of rp) if (rekapBerisi(r) && !hp.has(Number(r.santri_id)) && (r.halaqah_id === null || hIds.has(Number(r.halaqah_id)))) hp.set(Number(r.santri_id), Number(r.halaqah_id));
    const berisi = new Map(rp.map((r) => [Number(r.santri_id), r]));
    for (const sid of hp.keys()) {
      n += 1;
      const r = berisi.get(sid);
      if (r && rekapBerisi(r)) { isi += 1; if (!ada(r.ziyadah_pages)) zKosong += 1; } else { zKosong += 1; if (p === periode[periode.length - 1]) tanpa.add(sid); }
    }
  }

  const hDgnSantri = new Set(harap.values());
  let fd = 0; let ft = 0;
  for (const p of periode) {
    const hp = new Set(santriDiharapkan(p.start_date, p.end_date, inp.anggota, inp.halaqah, santriIds).values());
    for (const hid of hIds) {
      if (!hp.has(hid) && !inp.forms.some((f) => f.period_id === p.id && Number(f.halaqah_id) === hid)) continue;
      fd += 1;
      if (inp.forms.some((f) => f.period_id === p.id && Number(f.halaqah_id) === hid && f.status === 'submitted')) ft += 1;
    }
  }
  const km = (inp.kehadiranMusammi || []).filter((k) => hIds.has(Number(k.halaqah_id)));
  const kmTotal = km.reduce((a, k) => a + Number(k.total), 0);
  return {
    ag, harap, cakupan: { n, isi, zKosong, tanpa },
    kpi: {
      ...kpiDari(inp, ag, harap, sMap), santri_aktif: harap.size, halaqah: hDgnSantri.size,
      kehadiran_musammi: inp.kehadiranMusammi ? persen(km.reduce((a, k) => a + Number(k.hadir), 0), kmTotal) : null,
      kelengkapan: persen(isi, n),
      form_terkirim: ft, form_diharapkan: fd,
    },
  };
}

/** Laju per bulan (disetarakan ke 26 hari halaqah). */
const lajuZ = (a: Pick<AgSantri, 'zSum' | 'zB'>) => (a.zB > 0 ? a.zSum / a.zB : null);
const lajuMJuz = (a: Pick<AgSantri, 'mSum' | 'mB'>) => (a.mB > 0 ? a.mSum / a.mB / 20 : null);

/** Santri khatam (≥ 30 juz) tidak punya ziyadah: tidak ikut rata-rata ziyadah. */
const khatam = (a: Pick<AgSantri, 'total_juz'>) => a.total_juz !== null && a.total_juz >= 30;

function kpiDari(inp: InputAnalisis, ag: Map<number, AgSantri>, harap: Map<number, number>, sMap: Map<number, SantriMasuk>) {
  const baris = [...harap.keys()].map((sid) => ag.get(sid)).filter((x): x is AgSantri => !!x && x.berisi);
  const zPer = baris.filter((a) => a.zN > 0 && !khatam(a)).map(lajuZ);
  const mPer = baris.filter((a) => a.mN > 0).map(lajuMJuz);
  let tTercapai = 0; let tDinilai = 0; const capai: number[] = []; let mMemenuhi = 0; let mDinilai = 0;
  for (const sid of harap.keys()) {
    const a = ag.get(sid); const s = sMap.get(sid);
    if (!a || !s) continue;
    const th = targetHafalanSantri(s, inp.target, inp.semester);
    if (th && a.total_juz !== null) { tDinilai += 1; if (a.total_juz >= th) tTercapai += 1; capai.push(Math.min(a.total_juz / th, 1) * 100); }
    const tm = targetMurojaahSantri(s.marhalah, a.total_juz, inp.aturanMurojaah);
    if (tm && a.mN > 0) { mDinilai += 1; if ((lajuMJuz(a) ?? 0) >= tm) mMemenuhi += 1; }
  }
  return {
    santri_terekap: baris.length,
    ziyadah_per_santri: rata(zPer, 1), ziyadah_total: bulat(baris.reduce((a, x) => a + x.zSum, 0), 1),
    murojaah_juz_per_santri: rata(mPer, 1),
    kehadiran: kehadiran(baris.flatMap((a) => a.rs)),
    rata_total_juz: rata(baris.map((a) => a.total_juz), 1),
    target_hafalan_tercapai: tTercapai, target_hafalan_dinilai: tDinilai, capaian_hafalan: rata(capai, 1),
    murojaah_memenuhi: mMemenuhi, murojaah_dinilai: mDinilai,
  };
}

// ------------------------------------------------------------------ ujian
function ringkasUjian(u: UjianMasuk, santriIds: Set<number>) {
  const sah = u.percobaan.filter((a) => a.status === 'valid' && santriIds.has(Number(a.santri_id)) && (u.semester === '*' || norm(a.semester_name) === norm(u.semester)));
  const lulus = (a: PercobaanUjian) => (a.passed !== null && a.passed !== undefined ? a.passed : ada(a.final_score) && Number(a.final_score) >= u.kkm);
  // satu nilai per santri per ujian: nilai tertinggi (sama dengan raport)
  const terbaik = new Map<string, PercobaanUjian>();
  for (const a of sah) {
    const k = `${a.exam_type}|${a.period_id ?? ''}|${a.santri_id}`;
    const lama = terbaik.get(k);
    if (!lama || Number(a.final_score ?? -1) > Number(lama.final_score ?? -1) || (Number(a.final_score ?? -1) === Number(lama.final_score ?? -1) && a.attempt_no > lama.attempt_no)) terbaik.set(k, a);
  }
  const semua = [...terbaik.values()].filter((a) => ada(a.final_score));
  const bulanan = semua.filter((a) => a.exam_type === 'monthly');
  const sem = semua.filter((a) => a.exam_type === 'semester');
  const ring = (xs: PercobaanUjian[]) => ({ n: xs.length, rata: rata(xs.map((a) => Number(a.final_score)), 1), lulus_persen: persen(xs.filter(lulus).length, xs.length) });
  const perPeriode = [...u.periodeUjian].filter((p) => u.semester === '*' || norm(p.semester) === norm(u.semester)).sort((a, b) => a.ke - b.ke)
    .map((p) => ({ ke: p.ke, label: p.label, ...ring(bulanan.filter((a) => a.period_id === p.id)) }));
  const perSantri = new Map<number, { nilai: number[]; lulus: boolean[] }>();
  for (const a of bulanan) {
    const x = perSantri.get(Number(a.santri_id)) || { nilai: [], lulus: [] };
    x.nilai.push(Number(a.final_score)); x.lulus.push(lulus(a));
    perSantri.set(Number(a.santri_id), x);
  }
  return { ringkas: { ...ring(bulanan), kkm: u.kkm, perPeriode, semester: ring(sem) } as RingkasUjianBulanan, perSantri, bulanan, lulus };
}

/** Alasan "berat" yang memasukkan santri ke daftar perhatian (fakta, tanpa ambang). */
export const alasanBerat = (x: string) => x === 'Belum ada rekap' || x.startsWith('Ziyadah 0') || x.startsWith('Kehadiran turun') || x === 'Belum lulus ujian';

// ------------------------------------------------------------------ utama
const KELOMPOK_JUZ: [number, number, string][] = [[0, 1, '< 1'], [1, 3, '1–2'], [3, 5, '3–4'], [5, 10, '5–9'], [10, 15, '10–14'], [15, 20, '15–19'], [20, 30, '20–29'], [30, 99, '30']];

export function analisisMudir(inp: InputAnalisis): AnalisisMudir {
  const santriIds = new Set(inp.santri.map((s) => Number(s.id)));
  const hIds = new Set(inp.halaqah.map((h) => Number(h.id)));
  const sMap = new Map(inp.santri.map((s) => [Number(s.id), s]));
  const hMap = new Map(inp.halaqah.map((h) => [Number(h.id), h]));
  const semuaUrut = [...inp.semuaPeriode].filter((p) => !p.needs_review).sort((a, b) => a.start_date.localeCompare(b.start_date));

  const ini = hitungKpi(inp, inp.periode, santriIds, hIds, sMap);

  // pembanding: bulanan → periode sebelumnya
  let lalu: ReturnType<typeof hitungKpi> | null = null; let labelLalu: string | null = null;
  if (inp.jenis === 'bulanan' && inp.periode[0]) {
    const i = semuaUrut.findIndex((p) => p.id === inp.periode[0].id);
    const p = i > 0 ? semuaUrut[i - 1] : null;
    if (p) { lalu = hitungKpi(inp, [p], santriIds, hIds, sMap, ini.harap); labelLalu = labelPeriode(p); }
  }

  // tren
  const akhirIni = inp.periode.reduce((a, p) => (p.end_date > a ? p.end_date : a), '0000-01-01');
  const trenPeriode = inp.jenis === 'semester'
    ? [...inp.periode].sort((a, b) => a.start_date.localeCompare(b.start_date)).slice(-12)
    : semuaUrut.filter((p) => p.end_date <= akhirIni).slice(-6);
  const tren: TitikTren[] = trenPeriode.map((p) => {
    const k = inp.periode.some((x) => x.id === p.id) && inp.periode.length === 1 ? ini.kpi : hitungKpi(inp, [p], santriIds, hIds, sMap, ini.harap).kpi;
    return { periode_id: p.id, label: labelPeriode(p), ziyadah_per_santri: k.ziyadah_per_santri, murojaah_juz_per_santri: k.murojaah_juz_per_santri, kehadiran: k.kehadiran, santri_terekap: k.santri_terekap, rata_total_juz: k.rata_total_juz };
  });

  const uj = inp.ujian ? ringkasUjian(inp.ujian, santriIds) : null;

  // riwayat (pola berulang & laju ziyadah) dan sisa bulan semester
  const akhirLaporan = inp.periode.reduce((x, p) => (p.end_date > x ? p.end_date : x), '0000-01-01');
  const riw = riwayatSantri(inp.recaps, inp.semuaPeriode, akhirLaporan, santriIds);
  const sisa = sisaBulan(akhirLaporan, inp.akhirSemester);

  // per santri
  const perSantri: BarisSantriMudir[] = [...ini.harap.entries()].map(([sid, hid]) => {
    const a = ini.ag.get(sid); const s = sMap.get(sid)!;
    const th = targetHafalanSantri(s, inp.target, inp.semester);
    const tj = a?.total_juz ?? null;
    const mjb = a && a.mN > 0 && lajuMJuz(a) !== null ? bulat(lajuMJuz(a)!, 2) : null;
    const tm = targetMurojaahSantri(s.marhalah, tj, inp.aturanMurojaah);
    const ujs = uj?.perSantri.get(sid);
    const kh = a ? kehadiran(a.rs) : null;
    const terekap = !!a?.berisi;
    const alasan: string[] = [];
    if (!terekap || (inp.jenis === 'bulanan' && ini.cakupan.tanpa.has(sid))) alasan.push('Belum ada rekap');
    const pola = polaBerulang(riw.get(sid));
    const pr = inp._ringan ? null : proyeksiTarget(tj, th, lajuZiyadah(riw.get(sid)), sisa);
    if (a && a.zN > 0 && a.zSum === 0 && !khatam(a)) alasan.push(pola.ziyadahNol >= 2 ? `Ziyadah 0 (${pola.ziyadahNol} periode berturut-turut)` : 'Ziyadah 0');
    if (pola.hadirTurun >= 2) alasan.push(`Kehadiran turun ${pola.hadirTurun} periode berturut-turut (${String(pola.hadirTurunPoin).replace('.', ',')} poin)`);
    if (ujs && ujs.lulus.length && !ujs.lulus[ujs.lulus.length - 1]) alasan.push('Belum lulus ujian');
    if (tm && mjb !== null && mjb < tm) alasan.push('Murojaah di bawah target');
    if (pr?.status === 'diperkirakan_belum') alasan.push('Diperkirakan belum mencapai target');
    return {
      santri_id: sid, nama: s.nama, nis: s.kode || '', marhalah: s.marhalah || '', kelas: s.kelas || '',
      halaqah_id: hid, halaqah: hMap.get(hid)?.nama || '-', terekap,
      ziyadah: a && a.zN ? bulat(a.zSum, 1) : null, ziyadah_per_bulan: a && a.zN && !khatam(a) && lajuZ(a) !== null ? bulat(lajuZ(a)!, 1) : null,
      murojaah_juz_per_bulan: mjb, target_murojaah: tm, kehadiran: kh, total_juz: tj, target_hafalan: th,
      capaian_hafalan: th && tj !== null ? bulat(Math.min(tj / th, 1) * 100, 0) : null,
      kelancaran: a?.kelancaran ?? null,
      ujian_rata: ujs ? rata(ujs.nilai, 1) : null, ujian_lulus: ujs && ujs.lulus.length ? ujs.lulus[ujs.lulus.length - 1] : null,
      proyeksi: pr, pola, alasan,
    };
  }).sort((x, y) => x.halaqah.localeCompare(y.halaqah) || x.nama.localeCompare(y.nama));

  // urutan kelancaran: aturan lembaga, lalu label lain yang muncul
  const urutanKelancaran = [...(inp.urutanKelancaran || [])];
  for (const s of perSantri) if (s.kelancaran && !urutanKelancaran.some((u) => norm(u) === norm(s.kelancaran))) urutanKelancaran.push(s.kelancaran);
  const labelK = (v: string) => urutanKelancaran.find((u) => norm(u) === norm(v)) || v;

  // per halaqah
  const kmMap = new Map((inp.kehadiranMusammi || []).map((k) => [Number(k.halaqah_id), k]));
  const formBelum: { halaqah: string; musammi: string; periode: string }[] = [];
  // Halaqah per PERIODE: santri dihitung di halaqah tempat rekap periode itu dicatat (tanpa rekap: riwayat keanggotaan).
  // Halaqah yang berganti 2–3 kali dalam semester masing-masing mendapat masa aktifnya sendiri.
  const anggotaH = new Map<number, Set<number>>();
  for (const p of inp.periode) {
    const hp = santriDiharapkan(p.start_date, p.end_date, inp.anggota, inp.halaqah, santriIds);
    for (const r of inp.recaps) {
      if (r.period_id !== p.id || !santriIds.has(Number(r.santri_id)) || !ada(r.halaqah_id) || !rekapBerisi(r)) continue;
      hp.set(Number(r.santri_id), Number(r.halaqah_id));
    }
    for (const [sid, hid] of hp) { if (!hIds.has(hid) || !ini.harap.has(sid)) continue; const x = anggotaH.get(hid) || new Set<number>(); x.add(sid); anggotaH.set(hid, x); }
  }
  const psMap = new Map(perSantri.map((x) => [x.santri_id, x]));
  const perHalaqah: BarisHalaqahMudir[] = [...anggotaH.keys()].map((hid) => {
    const h = hMap.get(hid)!;
    const sids = anggotaH.get(hid)!;
    const agH = agregat(inp.periode, inp.recaps.filter((r) => Number(r.halaqah_id) === hid), sids, null);
    const semuaS = [...sids].map((sid) => psMap.get(sid)).filter((x): x is BarisSantriMudir => !!x);
    const ss = semuaS.filter((x) => x.halaqah_id === hid); // posisi akhir di halaqah ini (untuk target, ujian, daftar perhatian)
    const ter = semuaS.filter((x) => agH.get(x.santri_id)?.berisi);
    const rsH = [...agH.values()].flatMap((a) => a.rs);
    const dinilaiT = ss.filter((s) => s.capaian_hafalan !== null);
    const mDinilai = ss.filter((s) => s.target_murojaah && s.murojaah_juz_per_bulan !== null);
    const ujH = uj ? uj.bulanan.filter((a) => ss.some((s) => s.santri_id === Number(a.santri_id))) : [];
    let fd = 0; let ft = 0;
    for (const p of inp.periode) {
      const hp = new Set(santriDiharapkan(p.start_date, p.end_date, inp.anggota, inp.halaqah, santriIds).values());
      const f = inp.forms.find((x) => x.period_id === p.id && Number(x.halaqah_id) === hid);
      if (!hp.has(hid) && !f) continue;
      fd += 1;
      if (f?.status === 'submitted') ft += 1; else formBelum.push({ halaqah: h.nama, musammi: h.musammi?.nama || '-', periode: labelPeriode(p) });
    }
    const kel: Record<string, number> = {};
    for (const s of ter) { const k = s.kelancaran ? labelK(s.kelancaran) : 'Belum dinilai'; kel[k] = (kel[k] || 0) + 1; }
    const km = kmMap.get(hid);
    // pembanding: kelompok santri yang sama pada periode lalu
    const lHal = lalu ? (() => {
      const ags = ss.map((x) => lalu!.ag.get(x.santri_id)).filter((x): x is AgSantri => !!x && x.berisi);
      return { z: rata(ags.filter((a) => a.zN && !khatam(a)).map(lajuZ), 1), k: kehadiran(ags.flatMap((a) => a.rs)) };
    })() : null;
    const agS = [...agH.values()].filter((a) => a.berisi);
    const zps = rata(agS.filter((a) => a.zN > 0 && !khatam(a)).map(lajuZ), 1);
    const kh = kehadiran(rsH);
    const kmP = km ? persen(Number(km.hadir), Number(km.total)) : null;
    const lulusP = ujH.length && uj ? persen(ujH.filter(uj.lulus).length, ujH.length) : null;
    const mPersen = mDinilai.length ? persen(mDinilai.filter((s) => s.murojaah_juz_per_bulan! >= s.target_murojaah!).length, mDinilai.length) : null;
    const lengkap = persen(ter.length, semuaS.length);
    const nBelumRekap = ss.filter((x) => x.alasan.includes('Belum ada rekap')).length;
    const nZ0 = ss.filter((x) => x.alasan.some((y) => y.startsWith('Ziyadah 0'))).length;
    const nBelumLulus = ss.filter((x) => x.alasan.includes('Belum lulus ujian')).length;
    const selZ = lHal && lHal.z !== null && zps !== null ? bulat(zps - lHal.z, 1) : null;
    const selK = lHal && lHal.k !== null && kh !== null ? bulat(kh - lHal.k, 1) : null;
    // hanya fakta (tanpa ambang): form, santri belum direkap/ziyadah 0/belum lulus, dan penurunan dari periode lalu
    const alasan: string[] = [];
    if (ft < fd) alasan.push('Form belum terkirim');
    if (nBelumRekap) alasan.push(`${nBelumRekap} santri belum direkap`);
    if (nZ0) alasan.push(`${nZ0} santri ziyadah 0`);
    if (nBelumLulus) alasan.push(`${nBelumLulus} santri belum lulus ujian`);
    if (selZ !== null && selZ < 0) alasan.push(`Ziyadah/santri turun ${String(-selZ).replace('.', ',')} hal dari ${labelLalu}`);
    if (selK !== null && selK <= -0.1) alasan.push(`Kehadiran santri turun ${String(-selK).replace('.', ',')} poin dari ${labelLalu}`);
    return {
      halaqah_id: hid, halaqah: h.nama, musammi: h.musammi?.nama || '-',
      santri_aktif: semuaS.length, santri_terekap: ter.length, kelengkapan: lengkap,
      ziyadah_per_santri: zps, ziyadah_total: bulat(agS.reduce((a, x) => a + x.zSum, 0), 1),
      ziyadah_nol: nZ0, belum_direkap: nBelumRekap, ujian_belum_lulus: nBelumLulus,
      sesi_musammi: km ? Number(km.total) : 0, diperkirakan_belum: ss.filter((x) => x.proyeksi?.status === 'diperkirakan_belum').length,
      murojaah_juz_per_santri: rata(agS.filter((a) => a.mN > 0).map(lajuMJuz), 1), murojaah_memenuhi_persen: mPersen,
      kehadiran: kh, kehadiran_musammi: kmP, badal: km ? Number(km.badal) : 0,
      rata_total_juz: rata(agS.map((a) => a.total_juz), 1),
      capaian_hafalan: rata(dinilaiT.map((s) => s.capaian_hafalan), 1),
      target_tercapai: dinilaiT.filter((s) => s.capaian_hafalan === 100).length, target_dinilai: dinilaiT.length,
      ujian_rata: rata(ujH.map((a) => Number(a.final_score)), 1), ujian_lulus_persen: lulusP, ujian_n: ujH.length,
      form_terkirim: ft, form_diharapkan: fd,
      selisih_ziyadah: selZ, selisih_kehadiran: selK,
      kelancaran: kel, alasan,
      nonaktif: h.is_active === false, santri_pindah: semuaS.length - ss.length,
    };
  }).sort((a, b) => Number(!!a.nonaktif) - Number(!!b.nonaktif) || a.halaqah.localeCompare(b.halaqah, 'id', { numeric: true }));

  // per kelas
  const kKey = (s: BarisSantriMudir) => `${s.marhalah}|${s.kelas}`;
  const perKelas: BarisKelas[] = [...new Set(perSantri.map(kKey))].map((k) => {
    const ss = perSantri.filter((s) => kKey(s) === k);
    const dn = ss.filter((s) => s.capaian_hafalan !== null);
    const th = ss.map((s) => s.target_hafalan).find(ada) ?? null;
    return {
      marhalah: ss[0].marhalah, kelas: ss[0].kelas, santri: ss.length,
      ziyadah_per_santri: rata(ss.map((s) => s.ziyadah_per_bulan), 1), rata_total_juz: rata(ss.map((s) => s.total_juz), 1),
      target_hafalan: th, capaian_hafalan: rata(dn.map((s) => s.capaian_hafalan), 1),
      tercapai: dn.filter((s) => s.capaian_hafalan === 100).length, dinilai: dn.length,
    };
  }).sort((a, b) => a.marhalah.localeCompare(b.marhalah) || a.kelas.localeCompare(b.kelas, 'id', { numeric: true }));

  // sebaran kelancaran & total hafalan (santri terekap)
  const ter = perSantri.filter((s) => s.terekap);
  const kelancaran = [...urutanKelancaran, 'Belum dinilai'].map((label) => ({
    label, n: label === 'Belum dinilai' ? ter.filter((s) => !s.kelancaran).length : ter.filter((s) => s.kelancaran && norm(s.kelancaran) === norm(label)).length,
  })).filter((x) => x.n > 0 || x.label !== 'Belum dinilai');
  const sebaranJuz = KELOMPOK_JUZ.map(([a, b, label]) => ({ label, n: ter.filter((s) => s.total_juz !== null && s.total_juz >= a && s.total_juz < b).length }));

  // perhatian
  const bobot = (al: string[]) => al.reduce((x, y) => x + (y === 'Belum ada rekap' ? 3 : y.startsWith('Ziyadah 0 (') ? 4 : y === 'Ziyadah 0' ? 3 : y.startsWith('Kehadiran turun') ? 2 : y === 'Belum lulus ujian' ? 2 : 0), 0);
  const perhatianSantri = perSantri.filter((x) => x.alasan.some(alasanBerat)).sort((a, b) => bobot(b.alasan) - bobot(a.alasan) || a.halaqah.localeCompare(b.halaqah) || a.nama.localeCompare(b.nama));
  const perhatianHalaqah = perHalaqah.filter((h) => h.alasan.length).sort((a, b) => b.alasan.length - a.alasan.length || a.halaqah.localeCompare(b.halaqah, 'id', { numeric: true }));

  // Paket 14: musammi', proyeksi, kehadiran terendah, tindak lanjut
  const hitung0 = (): Record<StatusProyeksi, number> => ({ tercapai: 0, diperkirakan_tercapai: 0, diperkirakan_belum: 0, belum_bisa: 0 });
  const hitungP = (xs: BarisSantriMudir[]) => { const h = hitung0(); for (const x of xs) if (x.proyeksi) h[x.proyeksi.status] += 1; return h; };
  const proyeksi = {
    hitung: hitungP(perSantri), dinilai: perSantri.filter((x) => x.proyeksi).length, sisa_bulan: sisa,
    perHalaqah: perHalaqah.map((h) => ({ halaqah: h.halaqah, hitung: hitungP(perSantri.filter((x) => x.halaqah_id === h.halaqah_id)) })).filter((x) => Object.values(x.hitung).some(Boolean)),
    perKelas: [...new Set(perSantri.map((x) => `${x.marhalah} ${x.kelas}`.trim()))].sort((a, b) => a.localeCompare(b, 'id', { numeric: true }))
      .map((kls) => ({ kelas: kls, hitung: hitungP(perSantri.filter((x) => `${x.marhalah} ${x.kelas}`.trim() === kls)) })).filter((x) => Object.values(x.hitung).some(Boolean)),
  };
  const musammi = kinerjaMusammi(perHalaqah.map((h) => ({ ...h, kehadiran_musammi: h.kehadiran_musammi })));
  const kehadiranTerendah = perSantri.filter((x) => x.kehadiran !== null).sort((a, b) => a.kehadiran! - b.kehadiran! || a.nama.localeCompare(b.nama)).slice(0, 15);
  let tl: TindakLanjut | null = null;
  if (!inp._ringan && inp.jenis === 'bulanan' && labelLalu && inp.periode[0]) {
    const i = semuaUrut.findIndex((p) => p.id === inp.periode[0].id);
    const prev = i > 0 ? semuaUrut[i - 1] : null;
    if (prev) {
      const al = analisisMudir({ ...inp, periode: [prev], kehadiranMusammi: null, _ringan: true });
      tl = tindakLanjut(labelLalu, al.perhatian.santri, perSantri, alasanBerat);
    }
  }

  const k = ini.kpi;
  const kelengkapan = {
    persen: k.kelengkapan, santri_periode: ini.cakupan.n, santri_periode_terisi: ini.cakupan.isi,
    santri_tanpa_rekap: perSantri.filter((s) => s.alasan.includes('Belum ada rekap')).length,
    ziyadah_kosong: ini.cakupan.zKosong, form_belum: formBelum, periode_perlu_dicek: inp.periodePerluDicek || 0,
  };

  return {
    kpi: k, kpiLalu: lalu?.kpi ?? null, labelLalu, tren, perHalaqah, perSantri, perKelas,
    kelancaran, urutanKelancaran, sebaranJuz, ujian: uj?.ringkas ?? null, kelengkapan,
    perhatian: { halaqah: perhatianHalaqah, santri: perhatianSantri },
    kesimpulan: susunKesimpulan(k, lalu?.kpi ?? null, labelLalu, perHalaqah, perhatianHalaqah, perhatianSantri, kelengkapan, uj?.ringkas ?? null, proyeksi, tl),
    musammi, proyeksi, kehadiranTerendah, tindakLanjut: tl,
  };
}

// ------------------------------------------------------------------ kesimpulan otomatis
const f1 = (n: number | null | undefined, s = '') => (n === null || n === undefined ? '-' : `${n.toLocaleString('id-ID', { maximumFractionDigits: 1 })}${s}`);

function susunKesimpulan(
  k: Kpi, l: Kpi | null, labelLalu: string | null, ph: BarisHalaqahMudir[], perhH: BarisHalaqahMudir[], perhS: BarisSantriMudir[],
  kel: AnalisisMudir['kelengkapan'], uj: RingkasUjianBulanan | null,
  pr: AnalisisMudir['proyeksi'], tl: TindakLanjut | null,
): string[] {
  const out: string[] = [];
  if (k.kelengkapan !== null && k.kelengkapan < 100) {
    const bag = [kel.santri_tanpa_rekap ? `${kel.santri_tanpa_rekap} santri belum direkap` : '', kel.form_belum.length ? `${kel.form_belum.length} form belum terkirim` : ''].filter(Boolean).join(', ');
    out.push(`Data terisi ${f1(k.kelengkapan, '%')}${bag ? ` (${bag})` : ''}.`);
  }
  if (k.ziyadah_per_santri !== null) {
    let t = `Ziyadah rata-rata ${f1(k.ziyadah_per_santri)} halaman per santri per bulan`;
    if (l?.ziyadah_per_santri) {
      const d = ((k.ziyadah_per_santri - l.ziyadah_per_santri) / l.ziyadah_per_santri) * 100;
      t += Math.abs(d) < 1 ? `, sama dengan ${labelLalu}` : `, ${d > 0 ? 'naik' : 'turun'} ${f1(Math.abs(d), '%')} dari ${labelLalu}`;
    }
    out.push(`${t}.`);
  }
  if (k.kehadiran !== null) {
    let t = `Kehadiran santri ${f1(k.kehadiran, '%')}`;
    if (l?.kehadiran !== null && l?.kehadiran !== undefined) {
      const d = k.kehadiran - l.kehadiran;
      t += Math.abs(d) < 0.5 ? `, stabil dibanding ${labelLalu}` : `, ${d > 0 ? 'naik' : 'turun'} ${f1(Math.abs(d))} poin dari ${labelLalu}`;
    }
    if (k.kehadiran_musammi !== null) t += `; kehadiran musammi' ${f1(k.kehadiran_musammi, '%')}`;
    out.push(`${t}.`);
  }
  if (k.target_hafalan_dinilai) out.push(`${k.target_hafalan_tercapai} dari ${k.target_hafalan_dinilai} santri (${f1(persen(k.target_hafalan_tercapai, k.target_hafalan_dinilai), '%')}) sudah mencapai target hafalan semester; rata-rata capaian ${f1(k.capaian_hafalan, '%')}.`);
  if (k.murojaah_dinilai) {
    const mp = persen(k.murojaah_memenuhi, k.murojaah_dinilai)!;
    out.push(`${f1(mp, '%')} santri memenuhi target murojaah bulanan (${k.murojaah_memenuhi} dari ${k.murojaah_dinilai}).`);
  }
  if (pr.dinilai) {
    const h = pr.hitung;
    out.push(`Proyeksi akhir semester${pr.sisa_bulan !== null ? ` (sisa ${f1(pr.sisa_bulan)} bulan)` : ''}: ${h.tercapai} santri sudah mencapai target, ${h.diperkirakan_tercapai} diperkirakan tercapai, ${h.diperkirakan_belum} diperkirakan belum tercapai${h.belum_bisa ? `, ${h.belum_bisa} belum bisa diperkirakan` : ''}.`);
  }
  const urutZ = ph.filter((h) => h.ziyadah_per_santri !== null && h.santri_terekap >= 3).sort((a, b) => b.ziyadah_per_santri! - a.ziyadah_per_santri!);
  if (urutZ.length >= 2) out.push(`Ziyadah per santri tertinggi di ${urutZ[0].halaqah} (${f1(urutZ[0].ziyadah_per_santri)} hal), terendah di ${urutZ[urutZ.length - 1].halaqah} (${f1(urutZ[urutZ.length - 1].ziyadah_per_santri)} hal).`);
  if (uj && uj.n) out.push(`Ujian bulanan semester ini: ${uj.n} nilai, rata-rata ${f1(uj.rata)}, ${f1(uj.lulus_persen, '%')} lulus KKM ${uj.kkm}.`);
  if (tl && tl.total) out.push(`Dari ${tl.total} santri dalam daftar perhatian ${tl.label}: ${tl.membaik.length} membaik, ${tl.tetap.length} tetap, ${tl.memburuk.length} memburuk; ${tl.baru} santri baru masuk daftar.`);
  if (perhH.length || perhS.length) out.push(`Daftar perhatian: ${perhS.length} santri dan ${perhH.length} halaqah (rincian di tab Santri dan Halaqah).`);
  return out;
}

/** 12.5 → "12,5"; null → "-" */
export const fmtA = (n: number | null | undefined, satuan = '', d = 1) =>
  n === null || n === undefined || !Number.isFinite(Number(n)) ? '-' : `${Number(n).toLocaleString('id-ID', { maximumFractionDigits: d })}${satuan}`;

/** Baca TARGET_MUROJAAH_GLOBAL (format per marhalah; format lama {threshold_juz,…} berlaku untuk semua = '*'). */
export function bacaAturanMurojaah(nilai: string | null | undefined): AturanMurojaah | null {
  if (!nilai) return null;
  try {
    const p = JSON.parse(nilai) as Record<string, unknown>;
    if (p && typeof p === 'object' && 'threshold_juz' in p) {
      const q = p as { threshold_juz: number; target_above_juz: number; target_below_juz: number };
      return { '*': [{ min_capaian: Number(q.threshold_juz) || 0, target: Number(q.target_above_juz) || 0 }, { min_capaian: 0, target: Number(q.target_below_juz) || 0 }] };
    }
    return p as AturanMurojaah;
  } catch { return null; }
}

// ------------------------------------------------------------------ tampilan bersama (layar & PDF)
const persenUbah = (a: number | null, b: number | null) => (a !== null && b ? ((a - b) / b) * 100 : null);

/** Angka utama. panah=true → ▲▼ (layar); false → +/- (PDF, huruf standar). */
export function kartuAngka(a: AnalisisMudir, opsi: { panah: boolean; ringkasRaport?: { santri: number; lengkap: number; terbit: number } | null }) {
  const k = a.kpi; const l = a.kpiLalu; const lbl = a.labelLalu ? ` dari ${a.labelLalu}` : '';
  const tanda = (v: number) => (opsi.panah ? (v > 0 ? '▲ ' : v < 0 ? '▼ ' : '') : v > 0 ? '+' : v < 0 ? '-' : '');
  const sel = (v: number | null, satuan: string) => (v === null ? '' : Math.abs(v) < 0.05 ? `sama${lbl}` : `${tanda(v)}${fmtA(Math.abs(v))}${satuan}${lbl}`);
  const ub = persenUbah(k.ziyadah_per_santri, l?.ziyadah_per_santri ?? null);
  return [
    { kunci: 'santri', judul: 'Santri aktif', nilai: String(k.santri_aktif), ket: `${k.santri_terekap} terekap · ${k.halaqah} halaqah`, nada: 'neutral' as const },
    { kunci: 'lengkap', judul: 'Kelengkapan data', nilai: fmtA(k.kelengkapan, '%'), ket: `form ${k.form_terkirim}/${k.form_diharapkan} terkirim`, nada: 'neutral' as const },
    { kunci: 'ziyadah', judul: 'Ziyadah / santri / bulan', nilai: fmtA(k.ziyadah_per_santri, ' hal'), ket: ub !== null ? sel(ub, '%') : `total ${fmtA(k.ziyadah_total)} hal`, nada: 'neutral' as const },
    { kunci: 'murojaah', judul: 'Murojaah / santri / bulan', nilai: fmtA(k.murojaah_juz_per_santri, ' juz'), ket: k.murojaah_dinilai ? `${k.murojaah_memenuhi}/${k.murojaah_dinilai} memenuhi target` : 'target belum diatur', nada: 'neutral' as const },
    { kunci: 'hadir', judul: 'Kehadiran santri', nilai: fmtA(k.kehadiran, '%'), ket: l && l.kehadiran !== null && k.kehadiran !== null ? sel(k.kehadiran - l.kehadiran, ' poin') : '', nada: 'neutral' as const },
    { kunci: 'musammi', judul: "Kehadiran musammi'", nilai: fmtA(k.kehadiran_musammi, '%'), ket: k.kehadiran_musammi === null ? 'belum tersedia' : 'hadir sendiri (bukan badal)', nada: 'neutral' as const },
    { kunci: 'target', judul: 'Target hafalan tercapai', nilai: k.target_hafalan_dinilai ? `${k.target_hafalan_tercapai}/${k.target_hafalan_dinilai}` : '-', ket: k.target_hafalan_dinilai ? `rata-rata capaian ${fmtA(k.capaian_hafalan, '%')}` : 'target belum diatur', nada: 'neutral' as const },
    { kunci: 'ujian', judul: 'Ujian bulanan', nilai: a.ujian?.n ? fmtA(a.ujian.rata) : '-', ket: a.ujian?.n ? `${fmtA(a.ujian.lulus_persen, '%')} lulus KKM ${a.ujian.kkm}` : 'belum ada nilai', nada: 'neutral' as const },
    ...(opsi.ringkasRaport ? [{ kunci: 'raport', judul: 'Raport lengkap / terbit', nilai: `${opsi.ringkasRaport.lengkap}/${opsi.ringkasRaport.terbit}`, ket: `dari ${opsi.ringkasRaport.santri} santri`, nada: 'neutral' as const }] : []),
  ];
}

/** Metrik perbandingan halaqah (layar & PDF). */
export interface MetrikHalaqah { kunci: keyof BarisHalaqahMudir; label: string; pendek: string; satuan: string; warna: 'ziyadah' | 'murojaah' | 'hadir'; maks?: number; rujukan: (a: AnalisisMudir) => number | null; labelRujukan: string }
export const METRIK_HALAQAH: MetrikHalaqah[] = [
  { kunci: 'ziyadah_per_santri', label: 'Ziyadah per santri per bulan', pendek: 'Ziyadah', satuan: ' hal', warna: 'ziyadah', rujukan: (a) => a.kpi.ziyadah_per_santri, labelRujukan: 'rata-rata lembaga' },
  { kunci: 'murojaah_juz_per_santri', label: 'Murojaah per santri per bulan', pendek: 'Murojaah', satuan: ' juz', warna: 'murojaah', rujukan: (a) => a.kpi.murojaah_juz_per_santri, labelRujukan: 'rata-rata lembaga' },
  { kunci: 'kehadiran', label: 'Kehadiran santri', pendek: 'Kehadiran', satuan: '%', warna: 'hadir', maks: 100, rujukan: (a) => a.kpi.kehadiran, labelRujukan: 'rata-rata lembaga' },
  { kunci: 'kehadiran_musammi', label: "Kehadiran musammi'", pendek: "Musammi'", satuan: '%', warna: 'hadir', maks: 100, rujukan: (a) => a.kpi.kehadiran_musammi, labelRujukan: 'rata-rata lembaga' },
  { kunci: 'capaian_hafalan', label: 'Capaian target hafalan', pendek: 'Target hafalan', satuan: '%', warna: 'ziyadah', maks: 100, rujukan: () => 100, labelRujukan: 'target' },
  { kunci: 'ujian_rata', label: 'Nilai ujian bulanan', pendek: 'Ujian', satuan: '', warna: 'ziyadah', maks: 100, rujukan: (a) => a.ujian?.kkm ?? null, labelRujukan: 'KKM' },
  { kunci: 'kelengkapan', label: 'Kelengkapan data', pendek: 'Kelengkapan', satuan: '%', warna: 'ziyadah', maks: 100, rujukan: (a) => a.kpi.kelengkapan, labelRujukan: 'rata-rata lembaga' },
];

/** Catatan cara menghitung (layar & PDF). */
export function catatanMetodologi(jenis: 'bulanan' | 'semester'): string[] {
  return [
    "Sumber: Rekap Periode (Mode Harian dihitung otomatis dari setoran & absensi; Mode Rekap diisi musammi'). Hanya halaqah utama; halaqah ujian tidak dihitung.",
    'Laporan ini tidak memakai ambang batas: yang disajikan adalah angka, perbandingan dengan periode lalu, urutan, dan target milik lembaga (target hafalan kelas, target murojaah, KKM rubrik).',
    'Santri aktif = santri yang tercatat di halaqah utama selama periode (riwayat keanggotaan), termasuk yang belum direkap. Kelengkapan = santri-periode yang rekapnya terisi.',
    'Halaqah: setiap periode dihitung di halaqah tempat rekapnya dicatat (tanpa rekap: riwayat keanggotaan). Halaqah yang sudah dinonaktifkan/diganti tetap tampil untuk masa aktifnya; santri yang pindah dihitung di kedua halaqah sesuai masanya.',
    `"Per bulan" = disetarakan ke ${HARI_HALAQAH_SEBULAN} hari halaqah (6 hari sepekan): ziyadah ÷ jumlah hari halaqah santri × ${HARI_HALAQAH_SEBULAN}. Periode pendek, panjang, atau berisi libur jadi sebanding. Bila jumlah hari halaqah tidak tercatat, dipakai panjang periode (÷ 30 hari).`,
    'Nilai kosong tidak dihitung sebagai 0. Santri yang sudah 30 juz tidak ikut rata-rata ziyadah. Total ziyadah tetap jumlah halaman apa adanya.',
    ...(jenis === 'semester' ? ['Semester/tahun: ziyadah & murojaah per bulan dihitung dari seluruh hari halaqah dalam rentang; kehadiran = total hadir / total sesi; total hafalan & kelancaran dari periode terakhir.'] : ['Pembanding = periode sebelumnya, untuk kelompok santri yang sama.']),
    'Proyeksi target = total hafalan sekarang + laju ziyadah (rata-rata 3 periode terakhir yang terisi) x sisa bulan semester, dibanding target total juz kelas.',
    "Kehadiran musammi' = sesi yang dihadiri musammi' sendiri (badal dihitung terpisah). Ujian bulanan: nilai tertinggi tiap santri per ujian; lulus = sesuai KKM rubrik.",
    'Daftar perhatian santri: belum direkap, ziyadah 0 (ditandai bila berturut-turut), kehadiran turun 2 periode atau lebih berturut-turut, atau belum lulus ujian. Halaqah: form belum terkirim, ada santri belum direkap/ziyadah 0/belum lulus, atau angka turun dari periode lalu.',
    'Rekomendasi adalah saran yang disusun dari temuan di atas; keputusan tetap di tangan pimpinan.',
  ];
}

// ------------------------------------------------------------------ rekomendasi (saran dari fakta; tanpa ambang)
interface IsianUntukSaran { label: string; perubahan: { naik: number; turun: number }; nilai: number | null; nilaiLalu: number | null }

/** Susun saran tindakan dari temuan laporan. Urutan = urutan prioritas yang disarankan. */
export function susunRekomendasi(a: AnalisisMudir, isian: IsianUntukSaran[] = [], labelIsian: string | null = null): Rekomendasi[] {
  const out: Omit<Rekomendasi, 'urut'>[] = [];
  const nama = (xs: { nama: string }[], n = 8) => xs.slice(0, n).map((x) => x.nama).concat(xs.length > n ? [`+${xs.length - n} lainnya`] : []);
  const uniq = (xs: string[]) => [...new Set(xs)];

  const z0b = a.perSantri.filter((s) => s.pola.ziyadahNol >= 2);
  if (z0b.length) out.push({ bidang: 'Santri', temuan: `${z0b.length} santri ziyadah 0 selama 2 periode atau lebih berturut-turut.`, saran: "Bimbingan khusus bersama musammi'; bila perlu libatkan wali santri.", sasaran: nama(z0b.map((s) => ({ nama: `${s.nama} (${s.halaqah})` }))) });

  const tl = a.tindakLanjut;
  if (tl && (tl.tetap.length || tl.memburuk.length)) out.push({ bidang: 'Tindak lanjut', temuan: `${tl.tetap.length + tl.memburuk.length} santri dari daftar perhatian ${tl.label} belum membaik (${tl.memburuk.length} memburuk).`, saran: 'Tinjau cara penanganan yang sudah dilakukan; pertimbangkan pendekatan lain.', sasaran: nama([...tl.memburuk, ...tl.tetap].map((s) => ({ nama: `${s.nama} (${s.halaqah})` }))) });

  const pb = a.perSantri.filter((s) => s.proyeksi?.status === 'diperkirakan_belum');
  if (pb.length) {
    const perlu = rata(pb.map((s) => s.proyeksi!.perlu_hal), 1); const laju = rata(pb.map((s) => s.proyeksi!.laju_hal), 1);
    const perH = uniq(pb.map((s) => s.halaqah)).map((h) => ({ h, n: pb.filter((s) => s.halaqah === h).length })).sort((x, y) => y.n - x.n);
    out.push({ bidang: 'Target', temuan: `${pb.length} santri diperkirakan belum mencapai target hafalan semester. Rata-rata perlu ${fmtA(perlu)} hal/bulan, laju sekarang ${fmtA(laju)} hal/bulan.`, saran: 'Rencanakan percepatan (tambahan waktu/setoran) atau tinjau target kelas bila tidak realistis.', sasaran: perH.slice(0, 8).map((x) => `${x.h} (${x.n})`) });
  }

  const ktb = a.perSantri.filter((s) => s.pola.hadirTurun >= 2);
  if (ktb.length) out.push({ bidang: 'Santri', temuan: `${ktb.length} santri kehadirannya turun 2 periode atau lebih berturut-turut.`, saran: 'Cari tahu penyebabnya (kesehatan, motivasi, kegiatan lain) dan komunikasikan dengan wali.', sasaran: nama(ktb.map((s) => ({ nama: `${s.nama} (${s.halaqah})` }))) });

  const turunDua = a.perHalaqah.filter((h) => (h.selisih_ziyadah ?? 0) < 0 && (h.selisih_kehadiran ?? 0) < 0);
  if (turunDua.length) out.push({ bidang: 'Halaqah', temuan: `${turunDua.length} halaqah turun ziyadah dan kehadirannya sekaligus dibanding ${a.labelLalu}.`, saran: 'Kunjungi/supervisi halaqah tersebut dan diskusikan kendalanya dengan musammi\'.', sasaran: turunDua.map((h) => `${h.halaqah} (${h.musammi})`) });

  const mus = a.musammi.filter((m) => m.kehadiran !== null && m.total_sesi > 0);
  const rataMus = rata(mus.map((m) => m.kehadiran), 1);
  const rendah = mus.filter((m) => rataMus !== null && m.kehadiran! < rataMus).sort((x, y) => x.kehadiran! - y.kehadiran!).slice(0, 3);
  if (rendah.length) out.push({ bidang: "Musammi'", temuan: `Kehadiran musammi' terendah: ${rendah.map((m) => `${m.musammi} ${fmtA(m.kehadiran, '%')}${m.badal ? `, ${m.badal} badal` : ''}`).join('; ')} (rata-rata lembaga ${fmtA(rataMus, '%')}).`, saran: 'Bicarakan kendala jadwal; atur badal tetap bila memang dibutuhkan.', sasaran: rendah.map((m) => m.musammi) });

  const nBL = a.perSantri.filter((s) => s.alasan.includes('Belum lulus ujian'));
  if (nBL.length) out.push({ bidang: 'Ujian', temuan: `${nBL.length} santri belum lulus ujian bulanan terakhirnya (KKM ${a.ujian?.kkm ?? '-'}).`, saran: 'Jadwalkan remedial dan murojaah materi ujian.', sasaran: uniq(nBL.map((s) => s.halaqah)) });

  const k = a.kpi;
  if (k.murojaah_dinilai && k.murojaah_memenuhi * 2 < k.murojaah_dinilai) out.push({ bidang: 'Target', temuan: `Hanya ${k.murojaah_memenuhi} dari ${k.murojaah_dinilai} santri memenuhi target murojaah bulanan.`, saran: 'Tinjau kembali besaran target murojaah atau alokasi waktu murojaah.', sasaran: [] });

  for (const q of isian) if (q.perubahan.turun > q.perubahan.naik) out.push({ bidang: 'Isian santri', temuan: `"${q.label}": ${q.perubahan.turun} santri menurun, ${q.perubahan.naik} membaik dibanding ${labelIsian}.`, saran: "Bahas aspek ini dalam rapat musammi'.", sasaran: [] });

  if (a.kelengkapan.form_belum.length) out.push({ bidang: 'Data', temuan: `${a.kelengkapan.form_belum.length} form periode belum terkirim.`, saran: "Ingatkan musammi' untuk mengirim form agar laporan dan raport lengkap.", sasaran: uniq(a.kelengkapan.form_belum.map((f) => f.musammi)) });
  if (a.kelengkapan.santri_tanpa_rekap) out.push({ bidang: 'Data', temuan: `${a.kelengkapan.santri_tanpa_rekap} santri belum direkap.`, saran: 'Lengkapi rekap periode santri tersebut.', sasaran: uniq(a.perSantri.filter((s) => s.alasan.includes('Belum ada rekap')).map((s) => s.halaqah)) });

  return out.map((x, i) => ({ urut: i + 1, ...x }));
}
