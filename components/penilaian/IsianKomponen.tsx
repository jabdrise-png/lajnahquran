/**
 * Paket 40 (Tahap 1) · isian komponen penilaian di form setoran harian (musammi' di HP).
 * - Hitungan kesalahan: tombol − / + (sama dengan Stepper khoto sebelumnya).
 * - Nilai kualitas: tombol pilihan skala dalam satu baris; ketuk lagi untuk mengosongkan.
 * - Ya/tidak: sakelar.
 */
import React from 'react';
import { Minus, Plus } from 'lucide-react';
import type { KomponenPenilaian, NilaiKomponen } from '../../lib/penilaianSetoran';

export const Penghitung: React.FC<{ label: string; value: number; onChange: (n: number) => void }> = ({ label, value, onChange }) => (
  <div className="min-w-0">
    <div className="field-label">{label}</div>
    <div className="flex h-12 items-stretch overflow-hidden rounded-lg border border-slate-200 bg-white">
      <button type="button" aria-label={`Kurangi ${label}`} onClick={() => onChange(Math.max(0, value - 1))} className="flex w-12 items-center justify-center text-slate-600 active:bg-slate-100"><Minus size={18} /></button>
      <input type="number" inputMode="numeric" min={0} value={value} aria-label={label} onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
        className="w-full min-w-0 border-0 text-center text-base font-medium text-slate-900 focus:ring-0" />
      <button type="button" aria-label={`Tambah ${label}`} onClick={() => onChange(value + 1)} className="flex w-12 items-center justify-center text-slate-600 active:bg-slate-100"><Plus size={18} /></button>
    </div>
  </div>
);

interface Props {
  komponen: KomponenPenilaian[];
  nilai: NilaiKomponen;
  onUbah: (id: string, v: number | null) => void;
}

export const IsianKomponen: React.FC<Props> = ({ komponen, nilai, onUbah }) => {
  const aktif = komponen.filter((k) => k.aktif).sort((a, b) => a.urutan - b.urutan);
  const kesalahan = aktif.filter((k) => k.jenis === 'kesalahan');
  const kualitas = aktif.filter((k) => k.jenis === 'kualitas');
  const yatidak = aktif.filter((k) => k.jenis === 'yatidak');
  return (
    <div className="space-y-4">
      {kesalahan.length > 0 && (
        <div className={`grid gap-3 ${kesalahan.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {kesalahan.map((k) => (
            <Penghitung key={k.id} label={k.nama} value={Number(nilai[k.id]) || 0} onChange={(n) => onUbah(k.id, n)} />
          ))}
        </div>
      )}
      {kualitas.map((k) => (
        <div key={k.id}>
          <div className="field-label">{k.nama}</div>
          <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.max(1, k.skala?.length || 1)}, minmax(0, 1fr))` }} role="radiogroup" aria-label={k.nama}>
            {(k.skala || []).map((s) => {
              const pilih = nilai[k.id] === s.nilai;
              return (
                <button key={s.label} type="button" role="radio" aria-checked={pilih}
                  onClick={() => onUbah(k.id, pilih ? null : s.nilai)}
                  className={`h-11 rounded-lg border text-sm font-medium transition-colors ${pilih ? 'border-slate-400 bg-slate-100 text-slate-900' : 'border-slate-200 bg-white text-slate-600'}`}>
                  {s.label}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {yatidak.map((k) => (
        <label key={k.id} className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
          <span className="text-sm font-medium text-slate-900">{k.nama}</span>
          <input type="checkbox" className="sakelar" checked={nilai[k.id] === 1} onChange={(e) => onUbah(k.id, e.target.checked ? 1 : 0)} />
        </label>
      ))}
    </div>
  );
};

export default IsianKomponen;
