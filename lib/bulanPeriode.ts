/**
 * Paket 40 · Panjang periode dalam satuan bulan, dasar target murojaah per periode dan angka "per bulan".
 * Bulan penuh (dari tanggal mulai) dihitung 1, sisa harinya dibagi 30. Tidak bergantung pada absensi.
 *   1–28 Feb = 1 · 1 Jul–31 Agu = 2 · 1 Apr–10 Mei (40 hari) = 1,33 · 7 hari = 0,23
 */
const utc = (s: string) => new Date(`${s}T00:00:00Z`);

export function bulanPeriode(mulai: string, selesai: string): number {
  const a = utc(mulai); const akhir = utc(selesai).getTime() + 864e5;
  if (!Number.isFinite(a.getTime()) || !Number.isFinite(akhir) || akhir <= a.getTime()) return 1;
  const maju = (n: number) => {
    const b = a.getUTCMonth() + n; const hariAkhir = new Date(Date.UTC(a.getUTCFullYear(), b + 1, 0)).getUTCDate();
    return Date.UTC(a.getUTCFullYear(), b, Math.min(a.getUTCDate(), hariAkhir));
  };
  let penuh = 0;
  while (maju(penuh + 1) <= akhir) penuh += 1;
  return penuh + Math.round((akhir - maju(penuh)) / 864e5) / 30;
}
export const hariPeriode = (mulai: string, selesai: string) => Math.round((utc(selesai).getTime() - utc(mulai).getTime()) / 864e5) + 1;

/** Keterangan tooltip: angka asli periode yang panjangnya bukan tepat satu bulan; selain itu kosong. */
export function teksAsliPeriode(v: number | null, target: number | null, satuan: string, hari: number, bulan: number): string | undefined {
  if (v === null || Math.abs(bulan - 1) < 1e-9) return undefined;
  const f = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 });
  return `Asli ${f(v)}${target ? ` dari ${f(target)}` : ''} ${satuan} dalam ${hari} hari`;
}
