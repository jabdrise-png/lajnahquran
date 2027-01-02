/**
 * Paket 40 (Tahap 1) · kelancaran & penilaian satu santri di Form Evaluasi Periode.
 * - Mode rekap: satu kelancaran per santri (dipilih langsung) + komponen kualitas / ya-tidak yang dinyalakan Admin.
 * - Mode harian / terkunci: cukup hasil kelancarannya (rata-rata semua setoran periode itu).
 */
import React from 'react';
import { komponenDi, teksNilaiKomponen, type KomponenPenilaian, type NilaiKomponen, type PredikatKelancaran } from '../../lib/penilaianSetoran';

interface Props {
  label: string;
  /** Mode rekap → komponen kualitas / ya-tidak ikut tampil. */
  rekap: boolean;
  komponen: KomponenPenilaian[];
  predikat: PredikatKelancaran[];
  edit: boolean;
  nilai: NilaiKomponen;
  kelancaran: string;
  onUbah: (p: { kelancaran?: string; nilaiKomponen?: NilaiKomponen }) => void;
  /** Hasil tersimpan, ditampilkan bila tidak sedang diubah. */
  hasil: { nama: string | null; nilaiRata: number | null };
}

export const IsianRekapSantri: React.FC<Props> = ({ label, rekap, komponen, predikat, edit, nilai, kelancaran, onUbah, hasil }) => {
  const daftar = rekap ? [...komponenDi(komponen, 'ziyadah', 'rekap'), ...komponenDi(komponen, 'murojaah', 'rekap')] : [];
  const ganda = (k: KomponenPenilaian) => daftar.some((x) => x.id !== k.id && x.nama.toLowerCase() === k.nama.toLowerCase());
  if (!edit) {
    return (
      <>
        <div className="text-sm font-medium text-slate-900">{label}
          <div className="mt-1.5 text-sm font-semibold text-slate-800">{hasil.nama || '-'}{hasil.nama && hasil.nilaiRata !== null && <span className="font-normal text-slate-500"> · {hasil.nilaiRata.toLocaleString('id-ID', { maximumFractionDigits: 1 })}</span>}</div>
        </div>
        {daftar.filter((k) => nilai[k.id] !== null && nilai[k.id] !== undefined).map((k) => (
          <div key={k.id} className="text-sm font-medium text-slate-900">{k.nama}{ganda(k) ? ` ${k.kelompok}` : ''}
            <div className="mt-1.5 text-sm font-semibold text-slate-800">{teksNilaiKomponen(k, nilai[k.id])}</div>
          </div>
        ))}
      </>
    );
  }
  return (
    <>
      <label className="text-sm font-medium text-slate-900">{label}
        <select className="field mt-1.5" value={kelancaran} onChange={(e) => onUbah({ kelancaran: e.target.value })}>
          <option value="">—</option>
          {kelancaran && !predikat.some((p) => p.nama === kelancaran) && <option value={kelancaran}>{kelancaran}</option>}
          {[...predikat].sort((a, b) => a.urutan - b.urutan).map((p) => <option key={p.id} value={p.nama}>{p.nama}</option>)}
        </select>
      </label>
      {daftar.map((k) => (
        <label key={k.id} className="text-sm font-medium text-slate-900">{k.nama}{ganda(k) ? ` ${k.kelompok}` : ''}
          <select className="field mt-1.5" value={nilai[k.id] ?? ''} onChange={(e) => onUbah({ nilaiKomponen: { ...nilai, [k.id]: e.target.value === '' ? null : Number(e.target.value) } })}>
            <option value="">—</option>
            {(k.jenis === 'yatidak' ? [{ label: 'Ya', nilai: 1 }, { label: 'Tidak', nilai: 0 }] : k.skala || []).map((s) => <option key={s.label} value={s.nilai}>{s.label}</option>)}
          </select>
        </label>
      ))}
    </>
  );
};
export default IsianRekapSantri;
