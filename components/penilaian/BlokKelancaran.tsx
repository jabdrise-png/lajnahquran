/**
 * Paket 40 (Tahap 1) · Laporan Lembaga › Kelancaran hafalan.
 * Satu kelancaran saja: rata-rata semua setoran (ziyadah + murojaah) dan isian mode rekap. Hitungan kesalahan,
 * nilai kualitas, dan pemisahan ziyadah/murojaah tetap tersimpan tetapi tidak dilaporkan.
 */
import React from 'react';
import { Garis, KartuGrafik, type Seri } from '../../pages/Evaluasi/statistik/TabStatistik';
import { RAMP_KELANCARAN } from '../../lib/warnaMudir';
import type { RingkasanKelancaran } from '../../lib/penilaianSetoran';

const angka = (n: number | null | undefined) => (n === null || n === undefined ? '–' : n.toLocaleString('id-ID', { maximumFractionDigits: 1 }));
const warna = (i: number) => RAMP_KELANCARAN[Math.min(Math.max(i, 0), RAMP_KELANCARAN.length - 1)];
const SERI: Seri[] = [{ kunci: 'nilai', nama: 'Kelancaran', warna: '#2F6FE4', satuan: '' }];

interface Props {
  ringkasan: RingkasanKelancaran;
  perPeriode: { label: string; labelPanjang: string; n: number; nilai: number | null }[];
  urutanPredikat: string[];
}

export const BlokKelancaran: React.FC<Props> = ({ ringkasan: r, perPeriode, urutanPredikat }) => {
  // sumbu mulai 50; turun bila ada nilai yang lebih rendah
  const lantai = Math.min(50, Math.floor(Math.min(50, ...perPeriode.map((b) => b.nilai ?? 50)) / 10) * 10);
  const total = r.sebaran.reduce((t, s) => t + s.jumlah, 0);
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-3 [&>*:last-child]:xl:col-span-2">
      <section className="card card-body">
        <h3 className="judul-bagian">Kelancaran santri</h3>
        <p className="mt-3 flex items-baseline gap-2">
          <span className="text-2xl font-semibold tabular-nums text-slate-900">{angka(r.nilaiRata)}</span>
          <span className="text-sm font-medium text-slate-700">{r.predikat || 'Belum diisi'}</span>
        </p>
        <p className="keterangan mt-0.5">Nilai rata-rata, skala 0–100</p>
        {total > 0 && (
          <>
            <div className="mt-5 flex h-3 w-full overflow-hidden rounded-full bg-slate-100" role="img" aria-label={r.sebaran.map((s) => `${s.nama} ${s.jumlah}`).join(', ')}>
              {r.sebaran.map((s) => <span key={s.nama} className="h-full border-r border-white last:border-r-0" style={{ width: `${(100 * s.jumlah) / total}%`, background: warna(urutanPredikat.indexOf(s.nama)) }} />)}
            </div>
            <ul className="mt-4 space-y-2 text-sm">
              {r.sebaran.map((s) => (
                <li key={s.nama} className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2 text-slate-600"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: warna(urutanPredikat.indexOf(s.nama)) }} />{s.nama}</span>
                  <span className="tabular-nums text-slate-900">{angka((100 * s.jumlah) / total)}%</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <KartuGrafik judul="Kelancaran per periode" sub="Nilai rata-rata, skala 0–100">
        <Garis data={perPeriode.map((b) => ({ label: b.label, nilai: b.nilai }))} seri={SERI} maks={100} min={lantai} satuan="" titik={perPeriode} tinggi={240} />
      </KartuGrafik>
    </div>
  );
};
export default BlokKelancaran;
