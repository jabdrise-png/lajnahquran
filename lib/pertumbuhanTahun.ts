/**
 * Laporan tahunan (urutan 3): pertumbuhan hafalan setahun.
 * Pola NWEA "growth": bandingkan posisi awal & akhir rentang HANYA untuk santri yang punya data di keduanya;
 * santri yang datanya tidak lengkap disebut terpisah (tidak dihitung 0).
 */
import type { EvaluationPeriod, PeriodRecap } from './rekapAdapter';

export interface PertumbuhanSantri { santri_id: number; nama: string; kelas: string; awal: number; akhir: number; naik: number; khatam: boolean }
export interface PertumbuhanKelas { kelas: string; n: number; awal: number; akhir: number; naik: number }
export interface Pertumbuhan {
  labelAwal: string; labelAkhir: string;
  lengkap: number; tidakLengkap: number;
  rataAwal: number | null; rataAkhir: number | null; rataNaik: number | null;
  khatamBaru: number;
  perKelas: PertumbuhanKelas[];
  sebaran: { label: string; n: number }[];
  perSantri: PertumbuhanSantri[];
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const rata = (xs: number[]) => (xs.length ? r1(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

export function pertumbuhanTahun(o: {
  periode: EvaluationPeriod[]; recaps: PeriodRecap[];
  santri: { id: number | string; nama: string; marhalah?: string | null; kelas?: string | null }[];
  label: (p: EvaluationPeriod) => string;
}): Pertumbuhan {
  const urut = [...o.periode].sort((a, b) => a.start_date.localeCompare(b.start_date));
  const posisi = new Map(urut.map((p, i) => [p.id, i]));
  const ids = new Set(o.santri.map((s) => Number(s.id)));
  const jejak = new Map<number, { i: number; juz: number }[]>();
  for (const r of o.recaps) {
    const i = posisi.get(r.period_id);
    if (i === undefined || !ids.has(Number(r.santri_id)) || r.total_juz === null || r.total_juz === undefined || r.total_juz === '' as unknown) continue;
    const j = Number(r.total_juz); if (!Number.isFinite(j)) continue;
    // baris kosong hasil pemindahan data (0 juz tanpa isian lain) bukan posisi awal yang sah
    if (j === 0 && (r.ziyadah_pages === null || r.ziyadah_pages === undefined)) continue;
    const x = jejak.get(Number(r.santri_id)) || []; x.push({ i, juz: j }); jejak.set(Number(r.santri_id), x);
  }
  const perSantri: PertumbuhanSantri[] = [];
  let tidakLengkap = 0;
  for (const s of o.santri) {
    const x = (jejak.get(Number(s.id)) || []).sort((a, b) => a.i - b.i);
    if (x.length < 2 || x[0].i === x[x.length - 1].i) { tidakLengkap += 1; continue; }
    const awal = x[0].juz; const akhir = x[x.length - 1].juz;
    perSantri.push({ santri_id: Number(s.id), nama: s.nama, kelas: `${s.marhalah || ''} ${s.kelas || ''}`.trim() || '-', awal, akhir, naik: r1(Math.max(0, akhir - awal)), khatam: awal < 30 && akhir >= 30 });
  }
  const kelas = new Map<string, PertumbuhanSantri[]>();
  perSantri.forEach((p) => kelas.set(p.kelas, [...(kelas.get(p.kelas) || []), p]));
  const perKelas = [...kelas.entries()].map(([k, xs]) => ({ kelas: k, n: xs.length, awal: rata(xs.map((x) => x.awal))!, akhir: rata(xs.map((x) => x.akhir))!, naik: rata(xs.map((x) => x.naik))! }))
    .sort((a, b) => a.kelas.localeCompare(b.kelas, 'id', { numeric: true }));
  const kel = [['Tidak bertambah', (n: number) => n <= 0], ['< 1 juz', (n: number) => n > 0 && n < 1], ['1–2 juz', (n: number) => n >= 1 && n < 2], ['2–4 juz', (n: number) => n >= 2 && n < 4], ['≥ 4 juz', (n: number) => n >= 4]] as const;
  return {
    labelAwal: urut[0] ? o.label(urut[0]) : '-', labelAkhir: urut.length ? o.label(urut[urut.length - 1]) : '-',
    lengkap: perSantri.length, tidakLengkap,
    rataAwal: rata(perSantri.map((p) => p.awal)), rataAkhir: rata(perSantri.map((p) => p.akhir)), rataNaik: rata(perSantri.map((p) => p.naik)),
    khatamBaru: perSantri.filter((p) => p.khatam).length,
    perKelas, sebaran: kel.map(([label, f]) => ({ label, n: perSantri.filter((p) => f(p.naik)).length })),
    perSantri: perSantri.sort((a, b) => b.naik - a.naik),
  };
}
