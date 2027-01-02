/**
 * Paket 32 · Tab Statistik (Progres Evaluasi) — angka per periode dari Rekap Periode resmi.
 *
 * Aturan (sama dengan Laporan Lembaga, lib/analisisMudir):
 *  - Hanya periode tahun ajaran terpilih (periode tanpa tahun ajaran / perlu dicek tidak ikut).
 *  - Hanya santri yang TEREKAP pada periode itu; jumlahnya selalu disebut (n). Santri tanpa rekap tidak dihitung 0.
 *  - Halaqah menurut rekap periode itu (pr.halaqah_id), bukan halaqah santri hari ini.
 *  - Ziyadah & murojaah = angka rekap periode itu. Target murojaah mengikuti panjang periode (Paket 40); untuk
 *    grafik keduanya disetarakan per bulan (kolom *_bln) supaya periode berbeda panjang sebanding. Ziyadah 0 ikut dihitung;
 *    santri khatam (≥ 30 juz) tidak ikut rata-rata ziyadah.
 *  - Capaian target hafalan = rata-rata min(total juz ÷ target kelas, 100%).
 *  - Capaian target murojaah = rata-rata min(juz murojaah ÷ target aturan murojaah × panjang periode, 100%).
 *  - Kehadiran = Σhadir ÷ Σsesi; titik disembunyikan bila datanya terlalu sedikit.
 *  - Isian pilihan = PERSEN SANTRI per jawaban (bukan skor rata-rata). Pilihan pertama dianggap yang terbaik.
 */
import type { EvaluationPeriod, PeriodFormField, PeriodRecap } from './rekapAdapter';
import { bulanPeriode, hariPeriode } from './bulanPeriode';
import { targetHafalanSantri, targetMurojaahSantri, type SantriMasuk, type TargetKelasMasuk } from './analisisMudir';

type AturanMurojaah = Parameters<typeof targetMurojaahSantri>[2];

export interface FilterStatistik { marhalah: string; kelas: string; halaqah: string; cari: string }

export interface TitikStatistik {
  periode_id: string; label: string; labelPanjang: string;
  n: number;
  hafalan_juz: number | null; target_hafalan: number | null; capaian_hafalan: number | null; n_hafalan: number;
  murojaah_juz: number | null; target_murojaah: number | null; capaian_murojaah: number | null; n_murojaah: number;
  ziyadah: number | null; n_ziyadah: number;
  kehadiran: number | null; n_kehadiran: number;
  /** disetarakan per bulan, untuk grafik */
  murojaah_bln: number | null; target_bln: number | null; ziyadah_bln: number | null; hari: number;
  /** id isian → { label pilihan → jumlah santri } */
  isian: Record<string, Record<string, number>>;
}

export interface IsianPilihan { id: string; label: string; opsi: string[] }

export interface BarisHalaqahStatistik {
  halaqah_id: number; nama: string; n: number;
  capaian_hafalan: number | null; capaian_murojaah: number | null; ziyadah: number | null; kehadiran: number | null;
  isian: Record<string, number | null>;
}

const ada = (v: unknown) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const bulat = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const rata = (xs: number[], d = 1) => (xs.length ? bulat(xs.reduce((a, b) => a + b, 0) / xs.length, d) : null);
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase();
const BULAN3 = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/** Label sumbu = bulan akhir periode ("Nov"); bila dua periode di bulan yang sama, tambahkan tanggal. */
export function labelPeriodeStat(ps: Pick<EvaluationPeriod, 'end_date'>[]): { pendek: string; panjang: string }[] {
  const bln = ps.map((p) => p.end_date.slice(0, 7));
  return ps.map((p, i) => {
    const [y, m, d] = p.end_date.split('-').map(Number);
    const ganda = bln.filter((b) => b === bln[i]).length > 1;
    const tahunBeda = new Set(ps.map((x) => x.end_date.slice(0, 4))).size > 1 && (i === 0 || ps[i - 1].end_date.slice(0, 4) !== String(y));
    return {
      pendek: `${ganda ? `${d} ` : ''}${BULAN3[m - 1]}${tahunBeda ? ` ${String(y).slice(2)}` : ''}`,
      panjang: `${ganda ? `${d} ` : ''}${BULAN[m - 1]} ${y}`,
    };
  });
}

/** Isian pilihan santri yang punya jawaban (atau aktif), urut tampil. */
export function isianPilihan(fields: PeriodFormField[], recaps: PeriodRecap[]): IsianPilihan[] {
  return fields
    .filter((f) => f.scope === 'santri' && !f.system_key && f.field_type === 'choice')
    .filter((f) => f.is_active || recaps.some((r) => ada(r.free_answers?.[f.id]) || (typeof r.free_answers?.[f.id] === 'string' && r.free_answers[f.id].trim())))
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((f) => ({ id: f.id, label: f.label, opsi: (f.options || []).map((o) => o.label) }));
}

interface Konteks {
  periods: EvaluationPeriod[]; recaps: PeriodRecap[]; santri: Map<number, SantriMasuk>;
  target: TargetKelasMasuk[]; semester: string; aturan: AturanMurojaah | null; isian: IsianPilihan[];
}

/** Periode tahun ajaran terpilih, urut menurut tanggal akhir. */
export function periodeTahun(periods: EvaluationPeriod[], tahunId: number | null | undefined) {
  return periods
    .filter((p) => !p.needs_review && p.academic_year_id !== null && Number(p.academic_year_id) === Number(tahunId))
    .sort((a, b) => a.end_date.localeCompare(b.end_date) || a.start_date.localeCompare(b.start_date));
}

/** Saring rekap menurut filter halaman (marhalah/kelas dari data santri tahun ini, halaqah dari rekap). */
export function saringRekap(recaps: PeriodRecap[], santri: Map<number, SantriMasuk>, f: FilterStatistik, izinkan?: (sid: number, hid: number | null) => boolean) {
  const q = norm(f.cari);
  return recaps.filter((r) => {
    const s = santri.get(Number(r.santri_id));
    if (!s) return false;
    if (f.marhalah !== 'all' && norm(s.marhalah) !== norm(f.marhalah)) return false;
    if (f.kelas !== 'all' && norm(s.kelas) !== norm(f.kelas)) return false;
    if (f.halaqah !== 'all' && String(r.halaqah_id) !== String(f.halaqah)) return false;
    if (q && !norm(s.nama).includes(q)) return false;
    return izinkan ? izinkan(Number(r.santri_id), r.halaqah_id === null ? null : Number(r.halaqah_id)) : true;
  });
}

interface Ukuran {
  hafalan?: { juz: number; target: number | null; capai: number | null };
  murojaah?: { juz: number; target: number | null; capai: number | null };
  ziyadah?: number; hadir?: { h: number; t: number } | { p: number };
}

function ukur(r: PeriodRecap, k: Konteks): Ukuran {
  const pp = k.periods.find((p) => p.id === r.period_id);
  const s = k.santri.get(Number(r.santri_id));
  const out: Ukuran = {};
  const tj = ada(r.total_juz) ? Number(r.total_juz) : null;
  if (tj !== null && s) {
    const th = targetHafalanSantri(s, k.target, k.semester);
    out.hafalan = { juz: tj, target: th, capai: th ? Math.min(tj / th, 1) * 100 : null };
  }
  if (ada(r.murojaah_pages) && s) {
    const mj = Number(r.murojaah_pages) / 20;
    const perBulan = targetMurojaahSantri(s.marhalah, tj, k.aturan);
    const tm = perBulan === null ? null : perBulan * (pp ? bulanPeriode(pp.start_date, pp.end_date) : 1);
    out.murojaah = { juz: mj, target: tm, capai: tm ? Math.min(mj / tm, 1) * 100 : null };
  }
  if (ada(r.ziyadah_pages) && !(tj !== null && tj >= 30)) out.ziyadah = Number(r.ziyadah_pages);
  if (ada(r.kehadiran_total) && Number(r.kehadiran_total) > 0 && ada(r.hadir_count)) out.hadir = { h: Number(r.hadir_count), t: Number(r.kehadiran_total) };
  else if (ada(r.kehadiran_persen)) out.hadir = { p: Number(r.kehadiran_persen) };
  return out;
}

function kumpul(rs: PeriodRecap[], k: Konteks) {
  const u = rs.map((r) => ({ r, m: ukur(r, k) }));
  const hf = u.filter((x) => x.m.hafalan).map((x) => x.m.hafalan!);
  const mr = u.filter((x) => x.m.murojaah).map((x) => x.m.murojaah!);
  const zy = u.filter((x) => x.m.ziyadah !== undefined).map((x) => x.m.ziyadah!);
  const kh = u.filter((x) => x.m.hadir).map((x) => x.m.hadir!);
  const khSesi = kh.filter((x): x is { h: number; t: number } => 'h' in x);
  const kehadiran = khSesi.length
    ? bulat((100 * khSesi.reduce((a, x) => a + x.h, 0)) / khSesi.reduce((a, x) => a + x.t, 0), 1)
    : rata(kh.map((x) => ('p' in x ? x.p : 0)), 1);
  const isian: Record<string, Record<string, number>> = {};
  for (const f of k.isian) {
    const hit: Record<string, number> = {};
    for (const r of rs) {
      const v = r.free_answers?.[f.id];
      const t = typeof v === 'string' ? v.trim() : '';
      const opsi = f.opsi.find((o) => norm(o) === norm(t));
      if (opsi) hit[opsi] = (hit[opsi] || 0) + 1;
    }
    isian[f.id] = hit;
  }
  // Kehadiran: sembunyikan bila datanya terlalu sedikit (kurang dari 3 santri atau < 20% santri terekap)
  const cukupHadir = kh.length >= 3 && kh.length >= 0.2 * rs.length;
  return {
    n: rs.length,
    hafalan_juz: rata(hf.map((x) => x.juz), 2), target_hafalan: rata(hf.filter((x) => x.target).map((x) => x.target!), 2),
    capaian_hafalan: rata(hf.filter((x) => x.capai !== null).map((x) => x.capai!), 1), n_hafalan: hf.length,
    murojaah_juz: rata(mr.map((x) => x.juz), 2), target_murojaah: rata(mr.filter((x) => x.target).map((x) => x.target!), 2),
    capaian_murojaah: rata(mr.filter((x) => x.capai !== null).map((x) => x.capai!), 1), n_murojaah: mr.length,
    ziyadah: rata(zy, 1), n_ziyadah: zy.length,
    kehadiran: cukupHadir ? kehadiran : null, n_kehadiran: kh.length,
    isian,
  };
}

export function statistikPerPeriode(o: {
  periods: EvaluationPeriod[]; recaps: PeriodRecap[]; santri: Map<number, SantriMasuk>; target: TargetKelasMasuk[];
  semester: string; aturan: AturanMurojaah | null; isian: IsianPilihan[];
}): TitikStatistik[] {
  const k: Konteks = o;
  const label = labelPeriodeStat(o.periods);
  const perP = new Map<string, PeriodRecap[]>();
  for (const r of o.recaps) { const l = perP.get(r.period_id); if (l) l.push(r); else perP.set(r.period_id, [r]); }
  return o.periods.map((p, i) => {
    const x = kumpul(perP.get(p.id) || [], k); const b = bulanPeriode(p.start_date, p.end_date);
    const per = (v: number | null) => (v === null ? null : bulat(v / b, 2));
    return { periode_id: p.id, label: label[i].pendek, labelPanjang: label[i].panjang, ...x,
      murojaah_bln: per(x.murojaah_juz), target_bln: per(x.target_murojaah), ziyadah_bln: per(x.ziyadah), hari: hariPeriode(p.start_date, p.end_date) };
  })
    // periode yang belum punya rekap sama sekali tidak ditampilkan (mis. libur, atau belum diisi)
    .filter((t) => t.n > 0);
}

/** Persen santri yang menjawab pilihan pertama (terbaik) pada satu isian di satu titik. */
export const persenTerbaik = (t: TitikStatistik, f: IsianPilihan): number | null => {
  const hit = t.isian[f.id] || {};
  const total = Object.values(hit).reduce((a, b) => a + b, 0);
  return total ? bulat((100 * (hit[f.opsi[0]] || 0)) / total, 1) : null;
};

export function perbandinganHalaqah(o: {
  periode: EvaluationPeriod | undefined; recaps: PeriodRecap[]; santri: Map<number, SantriMasuk>; target: TargetKelasMasuk[];
  semester: string; aturan: AturanMurojaah | null; isian: IsianPilihan[]; namaHalaqah: Map<number, string>;
}): BarisHalaqahStatistik[] {
  if (!o.periode) return [];
  const k: Konteks = { ...o, periods: [o.periode] };
  const perH = new Map<number, PeriodRecap[]>();
  for (const r of o.recaps) {
    if (r.period_id !== o.periode.id || r.halaqah_id === null) continue;
    const h = Number(r.halaqah_id); const l = perH.get(h); if (l) l.push(r); else perH.set(h, [r]);
  }
  return [...perH.entries()].map(([hid, rs]) => {
    const a = kumpul(rs, k);
    const t = { ...a, periode_id: '', label: '', labelPanjang: '' } as unknown as TitikStatistik;
    return {
      halaqah_id: hid, nama: o.namaHalaqah.get(hid) || `Halaqah ${hid}`, n: a.n,
      capaian_hafalan: a.capaian_hafalan, capaian_murojaah: a.capaian_murojaah, ziyadah: a.ziyadah, kehadiran: a.kehadiran,
      isian: Object.fromEntries(o.isian.map((f) => [f.id, persenTerbaik(t, f)])),
    };
  }).sort((x, y) => x.nama.localeCompare(y.nama, 'id', { numeric: true }));
}
