/**
 * Paket 30 · Analitik nilai (tab di Nilai & Raport). Murni dari data yang sudah termuat:
 * percobaan ujian (bulanan & semester), komponen raport, dan raport terbit. Tidak ada isian baru.
 * Nilai ujian per santri per periode = percobaan yang masuk raport (tertinggi yang sah), sama seperti raport.
 */
import { percobaanRaport, type PercobaanUjian, type PeriodeUjianBulanan } from './ujian';

export interface SantriAnalitik { id: number; nama: string; kelas?: string | null; marhalah?: string | null }
export interface MasukanAnalitik {
  santri: SantriAnalitik[];
  halaqahSantri: Map<number, string>;
  periode: PeriodeUjianBulanan[];
  percobaan: PercobaanUjian[];
  kkm: number;
  nilaiAkhir: Map<number, { nilai: number | null; predikat: string | null }>;
  jumlahTerbit: number;
}

export interface TitikTren { label: string; nilai: Record<string, number | null> }
export interface HasilAnalitik {
  periodeTerakhir: string | null;
  rataTerakhir: number | null;
  selisih: number | null;
  diuji: number;
  lulus: number;
  belumLulusAwal: number;
  sudahRemedial: number;
  terbit: number;
  totalSantri: number;
  marhalah: string[];
  tren: TitikTren[];
  perHalaqah: { nama: string; rata: number; jumlah: number }[];
  predikat: { nama: string; jumlah: number }[];
  jumlahRaport: number;
  naik: { nama: string; kelas: string; awal: number; akhir: number; beda: number }[];
  turun: { nama: string; kelas: string; awal: number; akhir: number; beda: number }[];
}

const rata = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const b1 = (v: number | null) => (v === null ? null : Math.round(v * 10) / 10);

export function hitungAnalitikNilai(m: MasukanAnalitik): HasilAnalitik {
  const ids = new Set(m.santri.map((s) => s.id));
  const percobaan = m.percobaan.filter((a) => ids.has(Number(a.santri_id)));
  const periode = [...m.periode].sort((a, b) => a.ke - b.ke);

  // nilai[periodeId][santriId]
  const nilai = new Map<string, Map<number, number>>();
  for (const p of periode) {
    const per = new Map<number, number>();
    for (const s of m.santri) {
      const a = percobaanRaport(percobaan, s.id, 'monthly', p.id);
      if (a && a.final_score !== null && a.final_score !== undefined) per.set(s.id, Number(a.final_score));
    }
    nilai.set(p.id, per);
  }
  const berisi = periode.filter((p) => (nilai.get(p.id)?.size || 0) > 0);
  const akhir = berisi[berisi.length - 1];
  const sebelum = berisi[berisi.length - 2];
  const rataP = (p?: PeriodeUjianBulanan) => (p ? rata([...(nilai.get(p.id)?.values() || [])]) : null);
  const rataTerakhir = rataP(akhir);
  const rataSebelum = rataP(sebelum);

  const nilaiAkhirP = akhir ? nilai.get(akhir.id)! : new Map<number, number>();
  const lulus = [...nilaiAkhirP.values()].filter((v) => v >= m.kkm).length;

  // remedial: santri yang percobaan pertamanya (bulanan/semester) di bawah KKM; sudah diulang bila ada percobaan remedial
  const belumLulus = new Set<number>(); const diulang = new Set<number>();
  for (const a of percobaan) {
    if (a.status !== 'valid') continue;
    if (a.attempt_no === 1 && a.final_score !== null && Number(a.final_score) < m.kkm) belumLulus.add(Number(a.santri_id));
    if (a.is_remedial) diulang.add(Number(a.santri_id));
  }

  const marhalah = [...new Set(m.santri.map((s) => s.marhalah || 'Lainnya'))].sort();
  const marhalahSantri = new Map(m.santri.map((s) => [s.id, s.marhalah || 'Lainnya']));
  const tren: TitikTren[] = berisi.map((p) => {
    const per = nilai.get(p.id)!;
    const obj: Record<string, number | null> = {};
    for (const mh of marhalah) obj[mh] = b1(rata([...per.entries()].filter(([sid]) => marhalahSantri.get(sid) === mh).map(([, v]) => v)));
    return { label: p.label, nilai: obj };
  });

  const kelHalaqah = new Map<string, number[]>();
  for (const [sid, v] of nilaiAkhirP) {
    const h = m.halaqahSantri.get(sid) || 'Tanpa halaqah';
    if (!kelHalaqah.has(h)) kelHalaqah.set(h, []);
    kelHalaqah.get(h)!.push(v);
  }
  const perHalaqah = [...kelHalaqah.entries()].map(([nama, xs]) => ({ nama, rata: b1(rata(xs))!, jumlah: xs.length }))
    .sort((a, b) => b.rata - a.rata);

  const kelPred = new Map<string, number>();
  const jumlahNilaiPred = new Map<string, number>();
  let jumlahRaport = 0;
  for (const s of m.santri) {
    const n = m.nilaiAkhir.get(s.id);
    if (!n || n.nilai === null) continue;
    jumlahRaport++;
    const nama = n.nilai < m.kkm ? 'Belum lulus' : (n.predikat || 'Tanpa predikat');
    kelPred.set(nama, (kelPred.get(nama) || 0) + 1);
    jumlahNilaiPred.set(nama, (jumlahNilaiPred.get(nama) || 0) + n.nilai);
  }
  // urut predikat terbaik → terendah (rata-rata nilai kelompoknya), "Belum lulus" selalu terakhir
  const rataPred = (nama: string) => (jumlahNilaiPred.get(nama) || 0) / (kelPred.get(nama) || 1);
  const predikat = [...kelPred.entries()].map(([nama, jumlah]) => ({ nama, jumlah }))
    .sort((a, b) => (a.nama === 'Belum lulus' ? 1 : b.nama === 'Belum lulus' ? -1 : rataPred(b.nama) - rataPred(a.nama)));

  const perubahan: HasilAnalitik['naik'] = [];
  for (const s of m.santri) {
    const seri = berisi.map((p) => nilai.get(p.id)!.get(s.id)).filter((v): v is number => v !== undefined);
    if (seri.length < 2) continue;
    const awal = seri[0]; const akhirV = seri[seri.length - 1];
    perubahan.push({ nama: s.nama, kelas: s.kelas || '-', awal, akhir: akhirV, beda: b1(akhirV - awal)! });
  }
  const naik = perubahan.filter((x) => x.beda > 0).sort((a, b) => b.beda - a.beda).slice(0, 5);
  const turun = perubahan.filter((x) => x.beda < 0).sort((a, b) => a.beda - b.beda).slice(0, 5);

  return {
    periodeTerakhir: akhir?.label || null,
    rataTerakhir: b1(rataTerakhir),
    selisih: rataTerakhir !== null && rataSebelum !== null ? b1(rataTerakhir - rataSebelum) : null,
    diuji: nilaiAkhirP.size, lulus,
    belumLulusAwal: belumLulus.size, sudahRemedial: [...belumLulus].filter((x) => diulang.has(x)).length,
    terbit: m.jumlahTerbit, totalSantri: m.santri.length,
    marhalah, tren, perHalaqah, predikat, jumlahRaport, naik, turun,
  };
}
