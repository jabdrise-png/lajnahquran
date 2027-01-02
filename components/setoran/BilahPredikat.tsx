/**
 * Paket 29 · bilah predikat setoran: otomatis dari batas kesalahan, bisa diubah manual oleh musammi'.
 *   - otomatis: hijau (merah bila Ulang) + tautan "Ubah"
 *   - manual: kuning, bertanda "diubah manual", pilihan predikat lembaga, "Kembali otomatis"
 */
import React from 'react';

interface Pilihan { predikat: string; ulang: boolean }
interface Props {
  otomatis: { predicate: string; isRepeat: boolean };
  manual: string | null;
  pilihan: Pilihan[];
  buka: boolean;
  onBuka: (v: boolean) => void;
  onPilih: (p: string | null) => void;
}

const BilahPredikat: React.FC<Props> = ({ otomatis, manual, pilihan, buka, onBuka, onPilih }) => {
  const dipakai = manual ?? otomatis.predicate;
  const ulang = manual ? Boolean(pilihan.find((p) => p.predikat === manual)?.ulang) : otomatis.isRepeat;

  // Lembaga tanpa hitungan kesalahan: predikat selalu dipilih musammi'
  const tanpaHitungan = !otomatis.predicate;
  if (!manual && !buka && !tanpaHitungan) {
    return (
      <div className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-3 text-sm ${ulang ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
        <span>Predikat</span>
        <span className="flex items-center gap-3">
          <span className="font-medium">{dipakai}{ulang ? ' · Ulang' : ''}</span>
          <button type="button" className="btn-tautan text-sm font-semibold text-blue-700 sm:text-xs" onClick={() => onBuka(true)}>Ubah</button>
        </span>
      </div>
    );
  }

  return (
    <div className={`space-y-2.5 rounded-lg border px-3 py-3 text-sm ${tanpaHitungan ? 'border-slate-200 bg-white text-slate-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
      <div className="flex items-center justify-between gap-3">
        <span>Predikat{manual && !tanpaHitungan && <span className="text-xs text-amber-700"> · diubah manual</span>}</span>
        {!tanpaHitungan && (
          <button type="button" className="btn-tautan text-sm font-semibold text-blue-700 sm:text-xs"
            onClick={() => { onPilih(null); onBuka(false); }}>
            {manual ? 'Kembali otomatis' : 'Batal'}
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Pilih predikat">
        {pilihan.map((p) => {
          const aktif = p.predikat === dipakai;
          return (
            <button key={p.predikat} type="button" role="radio" aria-checked={aktif}
              onClick={() => onPilih(p.predikat === otomatis.predicate ? null : p.predikat)}
              className={`min-h-[40px] rounded-lg border px-3 font-medium ${aktif ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-700'}`}>
              {p.predikat}{p.ulang ? ' · Ulang' : ''}
            </button>
          );
        })}
      </div>
      {!tanpaHitungan && <p className="text-xs text-amber-700">Hitungan sistem: {otomatis.predicate}{otomatis.isRepeat ? ' · Ulang' : ''}</p>}
    </div>
  );
};

export default BilahPredikat;
