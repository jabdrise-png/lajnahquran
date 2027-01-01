/**
 * Buku Absensi · Rekap per santri (pindahan dari Analitik): jumlah tiap status, batang komposisi,
 * dan persentase kehadiran (hadir + terlambat). Klik baris untuk membuka matriks santri itu.
 */
import React from 'react';
import { StatusBadge } from '../components/ui/SaaSPrimitives';
import { BilahHalaman, TombolUrut, useTabelData } from '../components/ui/TabelData';
import type { StudentRow } from './BukuAbsensiPage.logika';

const KOLOM: { k: 'h' | 't' | 's' | 'i' | 'a'; l: string; c: string }[] = [
  { k: 'h', l: 'Hadir', c: '#10b981' },
  { k: 't', l: 'Terlambat', c: '#8b5cf6' },
  { k: 's', l: 'Sakit', c: '#f59e0b' },
  { k: 'i', l: 'Izin', c: '#3b82f6' },
  { k: 'a', l: 'Alpa', c: '#ef4444' },
];
type Ringkas = { h: number; i: number; s: number; a: number; t: number; totalRecorded: number; percentage: number };

const RekapPerSantri: React.FC<{
  baris: StudentRow[];
  ringkas: (id: number, peran: string, halaqahId: number | null) => Ringkas;
  bukaMatriks: (baris: StudentRow) => void;
}> = ({ baris, ringkas, bukaMatriks }) => {
  // Paket 23: urut nama A–Z bawaan, sortir per kolom, 50 baris per halaman
  const t = useTabelData<StudentRow>(baris, {
    kolom: {
      nama: (b) => b.nama, kelas: (b) => `${b.kelas} ${b.halaqahNama}`,
      h: (b) => ringkas(b.id, b.peran, b.halaqahId).h, t: (b) => ringkas(b.id, b.peran, b.halaqahId).t,
      s: (b) => ringkas(b.id, b.peran, b.halaqahId).s, i: (b) => ringkas(b.id, b.peran, b.halaqahId).i,
      a: (b) => ringkas(b.id, b.peran, b.halaqahId).a,
      persen: (b) => { const r = ringkas(b.id, b.peran, b.halaqahId); return r.totalRecorded ? r.percentage : null; },
    },
    cadangan: ['nama', 'kelas'],
  });
  return (
  <section className="card">
    <div className="card-header">
      <div>
        <h2 className="judul-bagian">Rekap per santri</h2>
        <p className="keterangan mt-0.5">{baris.length} orang · klik baris untuk membuka matriksnya dan mengoreksi absensi</p>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        {KOLOM.map((x) => (
          <span key={x.k} className="inline-flex items-center gap-1.5 text-xs text-slate-600"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: x.c }} />{x.l}</span>
        ))}
      </div>
    </div>
    <div className="wadah-tabel">
      <table className="tabel tabel-kartu">
        <thead>
          <tr>
            <th className="min-w-[180px]"><TombolUrut t={t} kunci="nama">Nama</TombolUrut></th><th><TombolUrut t={t} kunci="kelas">Kelas · halaqah</TombolUrut></th>
            {KOLOM.map((x) => <th key={x.k} className="text-right"><TombolUrut t={t} kunci={x.k}>{x.l}</TombolUrut></th>)}
            <th className="w-48">Komposisi</th><th className="text-right"><TombolUrut t={t} kunci="persen">Kehadiran</TombolUrut></th>
          </tr>
        </thead>
        <tbody>
          {t.isi.map((b) => {
            const r = ringkas(b.id, b.peran, b.halaqahId);
            const tot = r.totalRecorded || 1;
            return (
              <tr key={`${b.peran}_${b.id}_${b.halaqahId}`} className="cursor-pointer hover:bg-slate-50" onClick={() => bukaMatriks(b)}>
                <td data-label="Nama" className="font-medium text-slate-900">{b.nama}{b.peran !== 'Santri' && <span className="keterangan ml-1.5">{b.peran}</span>}</td>
                <td data-label="Kelas · halaqah">{b.kelas && b.kelas !== '-' ? `${b.kelas} · ` : ''}{b.halaqahNama}</td>
                {KOLOM.map((x) => (
                  <td key={x.k} data-label={x.l} className={`text-right tabular-nums ${x.k === 'a' && r.a >= 5 ? 'font-semibold text-red-700' : ''}`}>{r[x.k]}</td>
                ))}
                <td data-label="Komposisi">
                  <div className="flex h-2 w-full gap-[2px] overflow-hidden rounded-full bg-slate-100">
                    {KOLOM.map((x) => (r[x.k] ? <i key={x.k} style={{ width: `${(100 * r[x.k]) / tot}%`, background: x.c }} /> : null))}
                  </div>
                </td>
                <td data-label="Kehadiran" className="text-right">
                  {r.totalRecorded === 0 ? <span className="text-slate-400">–</span>
                    : <StatusBadge label={`${r.percentage}%`} tone={r.percentage >= 90 ? 'success' : r.percentage >= 80 ? 'warning' : 'danger'} />}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    <BilahHalaman t={t} />
  </section>
  );
};

export default RekapPerSantri;
