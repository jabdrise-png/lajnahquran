/** Paket 40 (Tahap 1) · tambah / ubah satu predikat: nama, nilai 0–100, dan batas tiap komponen kesalahan. */
import React, { useState } from 'react';
import Modal from '../Modal';
import type { KomponenPenilaian, PredikatKelancaran } from '../../lib/penilaianSetoran';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  predikat?: PredikatKelancaran | null;
  kesalahan: KomponenPenilaian[];
  lain: PredikatKelancaran[];
  onSimpan: (p: Pick<PredikatKelancaran, 'nama' | 'nilai' | 'batas'>) => void;
  sibuk?: boolean;
}

export const DialogPredikat: React.FC<Props> = ({ isOpen, onClose, predikat, kesalahan, lain, onSimpan, sibuk }) => {
  const [nama, setNama] = useState(predikat?.nama || '');
  const [nilai, setNilai] = useState(predikat ? String(predikat.nilai) : '');
  const [batas, setBatas] = useState<Record<string, number | null>>(predikat?.batas || {});
  const n = Number(nilai);
  const ganda = lain.some((p) => p.nama.toLowerCase() === nama.trim().toLowerCase());
  const nilaiSama = nilai !== '' && lain.some((p) => p.nilai === n);
  const salahUrutan = nilai !== '' && !nilaiSama && (predikat?.ulang ? lain.some((p) => n >= p.nilai) : lain.some((p) => p.ulang && n <= p.nilai));
  const tanpaBatas = !predikat?.ulang && kesalahan.length > 0 && !kesalahan.some((k) => batas[k.id] !== null && batas[k.id] !== undefined);
  const sah = Boolean(nama.trim()) && nilai !== '' && n >= 0 && n <= 100 && !ganda && !nilaiSama && !salahUrutan && !tanpaBatas;
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`${predikat ? 'Ubah' : 'Tambah'} predikat`} maxWidth="md">
      <div className="space-y-5">
        <label className="block">
          <span className="field-label">Nama predikat</span>
          <input className="field" value={nama} placeholder="Mis. Mumtaz, Lancar, A" onChange={(e) => setNama(e.target.value)} />
          {ganda && <span className="mt-1 block text-xs text-red-600">Nama ini sudah dipakai.</span>}
        </label>
        <label className="block">
          <span className="field-label">Nilai di laporan (0–100)</span>
          <input className="field" type="number" min={0} max={100} value={nilai} onChange={(e) => setNilai(e.target.value)} />
          {nilaiSama && <span className="mt-1 block text-xs text-red-600">Nilai ini sudah dipakai predikat lain.</span>}
          {salahUrutan && <span className="mt-1 block text-xs text-red-600">Predikat untuk setoran diulang harus punya nilai paling rendah.</span>}
        </label>
        {predikat?.ulang ? (
          <p className="text-sm text-slate-600">Predikat ini dipakai bila kesalahan melewati semua batas. Setorannya diulang.</p>
        ) : (['ziyadah', 'murojaah'] as const).map((kel) => {
          const ks = kesalahan.filter((k) => k.kelompok === kel);
          return ks.length > 0 && (
            <fieldset key={kel}>
              <legend className="field-label">Batas kesalahan {kel}</legend>
              <div className="space-y-2">
                {ks.map((k) => (
                  <label key={k.id} className="grid grid-cols-[1fr_6.5rem] items-center gap-3">
                    <span className="text-sm text-slate-700">{k.nama} <span className="text-slate-500">{k.satuan === 'per_setoran' ? 'per setoran' : 'per halaman'}</span></span>
                    <input className="field text-right tabular-nums" type="number" min={0} placeholder="–" aria-label={`Maksimal ${k.nama} ${kel}`} value={batas[k.id] ?? ''}
                      onChange={(e) => setBatas({ ...batas, [k.id]: e.target.value === '' ? null : Math.max(0, Number(e.target.value) || 0) })} />
                  </label>
                ))}
              </div>
            </fieldset>
          );
        })}
        {predikat && <p className="keterangan">Nama dan nilai baru berlaku di semua laporan. Batas baru hanya berlaku untuk setoran berikutnya; predikat setoran lama tidak berubah.</p>}
        <div className="kaki-dialog">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Batal</button>
          <button type="button" className="btn btn-primary" disabled={!sah || sibuk} onClick={() => onSimpan({ nama: nama.trim(), nilai: n, batas })}>Simpan</button>
        </div>
      </div>
    </Modal>
  );
};
export default DialogPredikat;
