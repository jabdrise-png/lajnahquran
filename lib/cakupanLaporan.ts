/**
 * Cakupan Laporan Lembaga (urutan 1 perbaikan laporan):
 *  - pilihan cakupan: satu periode / semester Ganjil / semester Genap / satu tahun ajaran,
 *  - rentang tanggal semester dari tabel `semesters` (cadangan: pengaturan lama SEMESTER_DATES_<id>),
 *  - penyetaraan laju: angka ziyadah/murojaah disetarakan ke SEBULAN = 26 hari halaqah,
 *  - label periode untuk grafik: judul periode buatan lembaga (judul yang hanya berupa tanggal → nama bulan).
 */
import type { EvaluationPeriod, PeriodRecap } from './rekapAdapter';

export type Cakupan = 'periode' | 'Ganjil' | 'Genap' | 'tahun';
export const LABEL_CAKUPAN: Record<Cakupan, string> = {
  periode: 'Satu periode', Ganjil: 'Semester Ganjil', Genap: 'Semester Genap', tahun: 'Satu tahun ajaran',
};

/** Sebulan halaqah normal: 6 hari sepekan (1 hari libur) ≈ 26 hari. Ditetapkan lembaga, bukan diatur pengguna. */
export const HARI_HALAQAH_SEBULAN = 26;

export interface SemesterBaris { academic_year_id: number | string; name: string; start_date: string | null; end_date: string | null }
export type SumberRentang = 'tabel_semester' | 'pengaturan_lama' | null;
export interface Rentang { mulai: string | null; selesai: string | null; sumber: SumberRentang }

/** Tanggal satu semester untuk satu tahun ajaran. Nama semester dicocokkan persis (bukan "yang aktif"). */
export function rentangSemester(
  semesters: SemesterBaris[], pengaturan: { key: string; value: string }[], tahunId: number | string | null | undefined, nama: 'Ganjil' | 'Genap',
): Rentang {
  const baris = semesters.find((s) => String(s.academic_year_id) === String(tahunId) && s.name === nama);
  if (baris?.start_date && baris?.end_date) return { mulai: baris.start_date, selesai: baris.end_date, sumber: 'tabel_semester' };
  const set = pengaturan.find((x) => x.key === `SEMESTER_DATES_${tahunId}`);
  if (set?.value) {
    try {
      const v = JSON.parse(set.value)?.[nama];
      if (v?.startDate && v?.endDate) return { mulai: v.startDate, selesai: v.endDate, sumber: 'pengaturan_lama' };
    } catch { /* abaikan */ }
  }
  return { mulai: null, selesai: null, sumber: null };
}

/** Rentang satu tahun = awal Ganjil s.d. akhir Genap (bagian yang ada). */
export function rentangTahun(g: Rentang, n: Rentang): Rentang {
  const mulai = g.mulai || n.mulai; const selesai = n.selesai || g.selesai;
  return { mulai, selesai, sumber: g.sumber || n.sumber };
}

/** Periode tahun ajaran terpilih (periode tanpa tahun ajaran ikut bila tanggalnya cocok). */
export function periodeTahun(list: EvaluationPeriod[], tahunId: number | string | null | undefined, rentang?: Rentang): EvaluationPeriod[] {
  return list.filter((p) => {
    if (p.needs_review) return false;
    if (p.academic_year_id !== null && p.academic_year_id !== undefined) return String(p.academic_year_id) === String(tahunId);
    return !!rentang?.mulai && !!rentang.selesai && p.end_date >= rentang.mulai && p.start_date <= rentang.selesai;
  });
}

/** Periode yang SEBAGIAN BESAR harinya jatuh di rentang (periode di perbatasan semester tidak terhitung dua kali). */
export function periodeDalam(list: EvaluationPeriod[], r: Rentang): EvaluationPeriod[] {
  if (!r.mulai || !r.selesai) return [];
  return list.filter((p) => {
    const a = p.start_date > r.mulai! ? p.start_date : r.mulai!;
    const b = p.end_date < r.selesai! ? p.end_date : r.selesai!;
    if (a > b) return false;
    return hari(a, b) * 2 >= hari(p.start_date, p.end_date);
  });
}

export const hari = (a: string, b: string) => Math.round((new Date(`${b}T12:00:00`).getTime() - new Date(`${a}T12:00:00`).getTime()) / 864e5) + 1;

/**
 * "Bulan setara" satu rekap: jumlah HARI halaqah santri itu ÷ 26.
 * Paket 30: dulu memakai jumlah sesi absensi; lembaga dengan 2–3 waktu halaqah sehari jadi tercatat
 * 2–3× lebih lambat. Kini memakai period_recaps.hari_halaqah. Rekap lama tanpa hari_halaqah, atau tanpa
 * absensi (Mode Rekap): panjang periode ÷ 30 hari kalender. Jumlah sesi TIDAK lagi dipakai.
 */
export function bulanSetara(r: Pick<PeriodRecap, 'kehadiran_total'> & { hari_halaqah?: number | null }, p: Pick<EvaluationPeriod, 'start_date' | 'end_date'> | undefined): { b: number; dariSesi: boolean } {
  const hariH = Number(r.hari_halaqah);
  if (Number.isFinite(hariH) && hariH > 0) return { b: hariH / HARI_HALAQAH_SEBULAN, dariSesi: true };
  if (!p) return { b: 1, dariSesi: false };
  return { b: Math.max(1, hari(p.start_date, p.end_date)) / 30, dariSesi: false };
}

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const BULAN3 = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
/** Judul yang hanya berupa tanggal/angka ("30-11-2026", "2025-04", "11/2026"). */
export const judulHanyaTanggal = (nama: string) => /^[\s\d./-]+$/.test(nama.trim());

/** Label periode: judul buatan lembaga; judul berupa tanggal saja → "November 2026" (atau rentang tanggal). */
export function labelPeriode(p: Pick<EvaluationPeriod, 'name' | 'start_date' | 'end_date'>): string {
  const nama = String(p.name || '').trim();
  if (nama && !judulHanyaTanggal(nama)) return nama;
  const a = new Date(`${p.start_date}T12:00:00`); const b = new Date(`${p.end_date}T12:00:00`);
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) {
    const penuh = a.getDate() === 1 && new Date(b.getTime() + 864e5).getDate() === 1;
    return penuh ? `${BULAN[a.getMonth()]} ${a.getFullYear()}` : `${a.getDate()}–${b.getDate()} ${BULAN3[a.getMonth()]} ${a.getFullYear()}`;
  }
  return `${a.getDate()} ${BULAN3[a.getMonth()]} – ${b.getDate()} ${BULAN3[b.getMonth()]} ${b.getFullYear()}`;
}

/** Label sumbu grafik kecil: maks. 2 baris pendek ("November 2026" → ["Nov", "2026"]). */
export function labelSumbu(label: string, maks = 9): string[] {
  let s = label.trim();
  BULAN.forEach((b, i) => { s = s.replace(new RegExp(`\\b${b}\\b`, 'g'), BULAN3[i]); });
  const potong = (x: string) => (x.length > maks ? `${x.slice(0, maks - 1)}…` : x);
  if (s.length <= maks) return [s];
  const i = s.lastIndexOf(' ');
  if (i > 0) return [potong(s.slice(0, i)), potong(s.slice(i + 1))];
  return [potong(s)];
}

/** Keterangan panjang periode: "30 hari · 24 hari halaqah". */
export function ketPanjang(p: Pick<EvaluationPeriod, 'start_date' | 'end_date'>, sesi?: number | null): string {
  return `${hari(p.start_date, p.end_date)} hari${sesi ? ` · ${sesi} hari halaqah` : ''}`;
}
