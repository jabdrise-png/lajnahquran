/**
 * Laporan tahunan (urutan 3): tampil di Ringkasan bila "Satu tahun ajaran" dipilih.
 * Isi: pertumbuhan hafalan awal → akhir tahun, per kelas, sebaran kenaikan, dan Ganjil dibanding Genap.
 */
import React from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Kartu } from '../analitik/bersama';
import { StatCard } from '../../../components/ui/SaaSPrimitives';
import { fmtA, type Kpi } from '../../../lib/analisisMudir';
import { WARNA } from '../../../lib/warnaMudir';
import type { Pertumbuhan } from '../../../lib/pertumbuhanTahun';
import TabelUrut from '../../../components/ui/TabelUrut';

const SUMBU = { fontSize: 11, fill: WARNA.teksLemah };

export const PertumbuhanTahun: React.FC<{ p: Pertumbuhan; ganjil: Kpi | null; genap: Kpi | null; tahun: string }> = ({ p, ganjil, genap, tahun }) => {
  const baris: [string, (k: Kpi) => string][] = [
    ['Santri aktif', (k) => String(k.santri_aktif)],
    ['Data terisi', (k) => fmtA(k.kelengkapan, '%')],
    ['Ziyadah per santri per bulan', (k) => (k.ziyadah_per_santri === null ? '-' : `${fmtA(k.ziyadah_per_santri)} hal`)],
    ['Murojaah per santri per bulan', (k) => (k.murojaah_juz_per_santri === null ? '-' : `${fmtA(k.murojaah_juz_per_santri)} juz`)],
    ['Kehadiran santri', (k) => fmtA(k.kehadiran, '%')],
    ['Rata-rata total hafalan', (k) => (k.rata_total_juz === null ? '-' : `${fmtA(k.rata_total_juz)} juz`)],
    ['Target hafalan tercapai', (k) => (k.target_hafalan_dinilai ? `${k.target_hafalan_tercapai} dari ${k.target_hafalan_dinilai}` : '-')],
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Hafalan rata-rata" value={p.rataAwal === null ? '-' : `${fmtA(p.rataAwal)} → ${fmtA(p.rataAkhir)} juz`} meta={`${p.labelAwal} → ${p.labelAkhir}`} />
        <StatCard label="Bertambah setahun" value={p.rataNaik === null ? '-' : `+${fmtA(p.rataNaik)} juz`} meta="rata-rata per santri" />
        <StatCard label="Khatam 30 juz tahun ini" value={`${p.khatamBaru} santri`} meta={`tahun ajaran ${tahun}`} />
        <StatCard label="Santri yang dihitung" value={`${p.lengkap}`} meta={p.tidakLengkap ? `${p.tidakLengkap} santri datanya belum lengkap` : 'semua lengkap'} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Kartu judul="Pertambahan hafalan per kelas" ket="Rata-rata juz bertambah dari awal ke akhir tahun">
          <div style={{ height: Math.max(160, p.perKelas.length * 30 + 30) }}>
            <ResponsiveContainer>
              <BarChart data={p.perKelas} layout="vertical" margin={{ top: 4, right: 110, left: 4, bottom: 4 }} barCategoryGap={6}>
                <CartesianGrid horizontal={false} stroke={WARNA.grid} />
                <XAxis type="number" tick={SUMBU} tickLine={false} axisLine={false} />
                <YAxis type="category" dataKey="kelas" tick={SUMBU} tickLine={false} axisLine={false} width={80} interval={0} />
                <Tooltip cursor={{ fill: '#f5f5f5' }} formatter={(v: number) => [`+${fmtA(v)} juz`, 'Bertambah']} />
                <Bar dataKey="naik" fill={WARNA.ziyadah} radius={[0, 4, 4, 0]} maxBarSize={18} isAnimationActive={false}>
                  <LabelList dataKey="naik" position="right" content={(x: { x?: number | string; y?: number | string; width?: number | string; height?: number | string; index?: number }) => {
                    const k = p.perKelas[x.index ?? 0];
                    return <text x={Number(x.x) + Number(x.width) + 6} y={Number(x.y) + Number(x.height) / 2 + 4} fontSize={11} fill={WARNA.teks}>{`${fmtA(k.awal)} → ${fmtA(k.akhir)} juz`}</text>;
                  }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Kartu>
        <Kartu judul="Sebaran pertambahan hafalan" ket="Jumlah santri menurut juz yang bertambah setahun">
          <div className="h-[220px]">
            <ResponsiveContainer>
              <BarChart data={p.sebaran} margin={{ top: 18, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={WARNA.grid} />
                <XAxis dataKey="label" tick={SUMBU} tickLine={false} axisLine={false} interval={0} />
                <YAxis tick={SUMBU} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip cursor={{ fill: '#f5f5f5' }} formatter={(v: number) => [`${v} santri`, 'Jumlah']} />
                <Bar dataKey="n" fill={WARNA.ziyadah} radius={[4, 4, 0, 0]} maxBarSize={44} isAnimationActive={false}>
                  <LabelList dataKey="n" position="top" fontSize={11} fill={WARNA.teks} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Kartu>
      </div>

      <Kartu judul="Semester Ganjil dibanding Genap" tanpaPadding>
        <div className="overflow-x-auto">
          <TabelUrut className="tabel tabel-kartu">
            <thead><tr><th className="text-left">Ukuran</th><th className="text-right">Ganjil</th><th className="text-right">Genap</th></tr></thead>
            <tbody>
              {baris.map(([nama, f]) => (
                <tr key={nama}>
                  <td className="font-medium text-slate-800">{nama}</td>
                  <td data-label="Ganjil" className="text-right tabular-nums">{ganjil ? f(ganjil) : '-'}</td>
                  <td data-label="Genap" className="text-right tabular-nums">{genap ? f(genap) : 'belum ada data'}</td>
                </tr>
              ))}
            </tbody>
          </TabelUrut>
        </div>
      </Kartu>
    </div>
  );
};
