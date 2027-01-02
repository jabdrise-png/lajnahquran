/**
 * Paket 33 · Laporan Lembaga: bagian Ringkasan, tipe data laporan, dan grafik bersama (komposisi isian, garis per kelas).
 * Hitungan di lib/laporanLembaga.ts; kerangka grafik sama dengan tab Statistik (Progres Evaluasi).
 */
import React from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight } from 'lucide-react';
import { StatCard } from '../../../components/ui/SaaSPrimitives';
import { Garis, KartuGrafik, Legenda, RAMP_OPSI, fmt, HIJAU, ORANYE, AQUA, type Seri } from '../../Evaluasi/statistik/TabStatistik';
import {
  hitungTindakan, persenOpsiTerbaik,
  type DataLaporan, type IsianGabung, type TitikLaporan,
} from '../../../lib/laporanLembaga';

const KISI = '#f0f0f0'; const TINTA2 = '#737373';
const WARNA_KELAS = ['#257de0', '#f47230', '#2a9d8a', '#6a4ce2', '#f2a600', '#ee7fac', '#0f766e', '#a16207'];
const UNGU = '#6a4ce2';

export type { DataLaporan, TitikBulan } from '../../../lib/laporanLembaga';

const selisih = (a: number | null | undefined, b: number | null | undefined, satuan: string, labelAwal: string | null) => {
  if (a === null || a === undefined || b === null || b === undefined || !labelAwal) return undefined;
  const d = Math.round((a - b) * 10) / 10;
  return `${d > 0 ? '▲ +' : d < 0 ? '▼ ' : ''}${fmt(d)}${satuan} dari ${labelAwal}`;
};

// ------------------------------------------------------------------ Ringkasan
export const TabRingkasan: React.FC<{ d: DataLaporan; keTab: (t: string) => void }> = ({ d, keTab }) => {
  const akhir = d.titik[d.titik.length - 1]; const awal = d.titik.length > 1 ? d.titik[0] : undefined;
  const awalHadir = d.titik.length > 1 ? d.titik.find((t) => t.kehadiran !== null) : undefined;
  const kel = d.lama;
  const adaKel = !kel && d.titik.some((t) => t.kelancaran.jumlah);
  const lancar = persenOpsiTerbaik(akhir, kel); const lancarAwal = persenOpsiTerbaik(awal, kel);
  const tindak = hitungTindakan(d);

  const seri: Seri[] = [
    { kunci: 'capaian_hafalan', nama: 'Capaian target hafalan', warna: HIJAU, satuan: '%' },
    { kunci: 'murojaah_memenuhi', nama: 'Memenuhi target murojaah', warna: ORANYE, satuan: '%' },
    { kunci: 'kehadiran', nama: 'Kehadiran', warna: AQUA, satuan: '%' },
    ...(kel ? [{ kunci: 'lancar', nama: `${kel.label}: ${kel.opsi[0]}`, warna: UNGU, satuan: '%' }] : adaKel ? [{ kunci: 'kelancaran', nama: 'Kelancaran (nilai)', warna: UNGU, satuan: '' }] : []),
  ];
  const data = d.titik.map((t) => ({ label: t.label, capaian_hafalan: t.capaian_hafalan, murojaah_memenuhi: t.murojaah_memenuhi, kehadiran: t.kehadiran, lancar: persenOpsiTerbaik(t, kel), kelancaran: t.kelancaran.nilaiRata }));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label="Santri terekap" value={`${d.terekap} dari ${d.diharapkan}`} meta={`${d.baris.length} halaqah · ${akhir.labelPanjang}`} />
        <StatCard label="Rata-rata hafalan" value={`${fmt(akhir.hafalan_juz)} juz`} meta={selisih(akhir.hafalan_juz, awal?.hafalan_juz, ' juz', d.labelAwal) || akhir.labelPanjang} />
        <StatCard label="Target hafalan tercapai" value={`${akhir.target_tercapai} dari ${akhir.target_dinilai}`} meta={`rata-rata capaian ${fmt(akhir.capaian_hafalan)}%`} />
        <StatCard label="Memenuhi target murojaah" value={akhir.murojaah_memenuhi === null ? '—' : `${fmt(akhir.murojaah_memenuhi)}%`} meta={`rata-rata ${fmt(akhir.murojaah_juz)}${akhir.target_murojaah ? ` dari ${fmt(akhir.target_murojaah)} juz/periode` : ' juz/periode · target belum diatur'}`} />
        <StatCard label="Kehadiran santri" value={`${fmt(akhir.kehadiran)}%`} meta={selisih(akhir.kehadiran, awalHadir?.kehadiran, ' poin', awalHadir?.labelPanjang ?? null) || akhir.labelPanjang} />
        {adaKel && <StatCard label="Kelancaran hafalan" value={akhir.kelancaran.nilaiRata === null ? '—' : fmt(akhir.kelancaran.nilaiRata)} meta={akhir.kelancaran.predikat || 'Belum diisi'} />}
        {kel && <StatCard label={`${kel.label}: ${kel.opsi[0]}`} value={`${fmt(lancar)}%`} meta={selisih(lancar, lancarAwal, ' poin', d.labelAwal) || 'dari isian santri'} />}
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3 [&>*:first-child]:xl:col-span-2">
        <KartuGrafik judul="Perkembangan per periode" sub="Persen santri terekap · ketuk legenda untuk menampilkan/menyembunyikan">
          <Garis data={data} seri={seri} maks={100} satuan="%" titik={d.titik} tinggi={280} />
          <Legenda seri={seri} />
        </KartuGrafik>
        <section className="card p-4 sm:p-5">
          <h3 className="judul-bagian">Perlu tindakan</h3>
          <p className="text-xs text-slate-500">{akhir.labelPanjang}</p>
          {tindak.length ? (
            <ul className="mt-3 divide-y divide-slate-100">
              {tindak.map((x) => (
                <li key={x.teks}>
                  <button type="button" onClick={() => keTab(x.ke)} className="flex w-full items-center gap-3 py-3 text-left text-sm text-slate-700 hover:text-slate-900">
                    <b className="w-8 shrink-0 text-right tabular-nums text-slate-900">{x.n}</b>
                    <span className="min-w-0 flex-1">{x.teks}</span>
                    <ArrowRight size={14} className="shrink-0 text-slate-400" />
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 text-sm text-slate-500">Tidak ada yang perlu ditindaklanjuti.</p>}
        </section>
      </div>
    </div>
  );
};

// ------------------------------------------------------------------ komposisi isian (dipakai 2 tab)
export const KomposisiIsian: React.FC<{ g: IsianGabung; titik: TitikLaporan[]; judul?: string; sub?: string }> = ({ g, titik, judul, sub }) => {
  const data = titik.filter((t) => Object.keys(t.isian[g.kunci] || {}).length).map((t) => {
    const hit: Record<string, number> = t.isian[g.kunci] || {}; const total = Object.values(hit).reduce((a: number, b: number) => a + b, 0);
    return { label: t.label, total, ...Object.fromEntries(g.opsi.map((o) => [o, total ? Math.round((1000 * (hit[o] || 0)) / total) / 10 : 0])) };
  });
  const akhir = data[data.length - 1] as Record<string, number | string> | undefined;
  return (
    <KartuGrafik judul={judul || g.label} sub={sub || `Komposisi jawaban per bulan${akhir ? ` · ${akhir.total} santri dijawab bulan ${akhir.label}` : ''}`}
      aksi={akhir ? <span className="text-sm text-slate-700"><b className="tabular-nums">{fmt(Number(akhir[g.opsi[0]]), 0)}%</b> {g.opsi[0]}</span> : null}>
      {data.length ? (
        <>
          <div style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={KISI} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: TINTA2 }} axisLine={{ stroke: '#d4d4d4' }} tickLine={false} />
                <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tick={{ fontSize: 11, fill: '#a1a1a1' }} axisLine={false} tickLine={false} width={44} tickFormatter={(v: number) => `${v}%`} />
                <Tooltip cursor={{ fill: '#f8fafc' }} formatter={(v: number, n: string) => [`${fmt(v)}%`, n]} />
                {g.opsi.map((o, i) => (
                  <Bar key={o} dataKey={o} stackId="a" fill={RAMP_OPSI[Math.min(i, RAMP_OPSI.length - 1)]} stroke="#fff" strokeWidth={1}
                    radius={i === g.opsi.length - 1 ? [3, 3, 0, 0] : undefined} maxBarSize={48} isAnimationActive={false} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-600">
            {g.opsi.map((o, i) => <span key={o} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: RAMP_OPSI[Math.min(i, RAMP_OPSI.length - 1)] }} />{o}</span>)}
          </div>
        </>
      ) : <p className="py-8 text-center text-sm text-slate-500">Belum ada jawaban.</p>}
    </KartuGrafik>
  );
};

// garis per kelas (hafalan / kehadiran)
export const GarisKelas: React.FC<{ titik: TitikLaporan[]; ukuran: 'hafalan' | 'kehadiran'; maks: number; satuan: string; lantai?: number; tinggi?: number }> = ({ titik, ukuran, maks, satuan, lantai = 0, tinggi = 280 }) => {
  // kelas dengan kurang dari 3 santri terekap (bulan terakhir) tidak digambar; titik dengan < 3 santri dikosongkan
  const akhir = titik[titik.length - 1];
  const kelas: string[] = [...new Set<string>(titik.flatMap((t) => Object.keys(t.perKelas)))]
    .filter((k) => k !== '-' && (akhir.perKelas[k]?.n || 0) >= 3).sort((a, b) => a.localeCompare(b, 'id', { numeric: true })).slice(0, WARNA_KELAS.length);
  const seri: Seri[] = kelas.map((k, i) => ({ kunci: k, nama: k, warna: WARNA_KELAS[i % WARNA_KELAS.length], satuan: satuan === '%' ? '%' : ` ${satuan}` }));
  const data = titik.map((t) => ({ label: t.label, ...Object.fromEntries(kelas.map((k) => [k, (t.perKelas[k]?.n || 0) >= 3 ? t.perKelas[k]?.[ukuran] ?? null : null])) }));
  // batas bawah: turun sendiri (kelipatan 10) bila ada nilai di bawahnya
  const nilai = data.flatMap((d) => kelas.map((k) => (d as Record<string, unknown>)[k])).filter((v): v is number => typeof v === 'number');
  const min = lantai ? Math.max(0, Math.min(lantai, Math.floor(Math.min(lantai, ...nilai) / 10) * 10)) : 0;
  // lebih dari 4 garis: tanpa label ujung (nilai lewat tooltip & legenda)
  return (<><Garis data={data} seri={seri} maks={maks} satuan={satuan} titik={titik} tinggi={tinggi} min={min} labelUjung={seri.length <= 4} /><Legenda seri={seri} /></>);
};
