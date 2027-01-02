/**
 * Paket 40 (Tahap 1) · Hubungkan isian kelancaran lama (Form Evaluasi buatan lembaga) ke predikat baru.
 * Admin memilih isian lama, sistem menampilkan jawaban yang ada + jumlahnya dan menyarankan pasangan yang
 * namanya sama. Jawaban yang tidak cocok ditandai "tidak dipindah". Isian asli tidak diubah; bisa dibatalkan.
 */
import React, { useMemo, useState } from 'react';
import Modal from '../Modal';
import { saranPemetaan, type PredikatKelancaran } from '../../lib/penilaianSetoran';

export interface IsianLama {
  id: string;
  label: string;
  /** Jawaban yang ada (sudah dirapikan huruf kecil/spasi) beserta jumlahnya. */
  jawaban: { teks: string; jumlah: number }[];
  /** Isian berupa angka (sisa pemindahan data lama): tidak ditawarkan untuk dipetakan. */
  angka?: number;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  isian: IsianLama[];
  predikat: PredikatKelancaran[];
  onPindahkan?: (isianId: string, peta: Record<string, string | null>) => void;
  isianAwal?: string;
  /** Pemetaan yang sudah pernah disimpan (membuka ulang untuk mengubah). */
  petaAwal?: Record<string, string | null>;
  sibuk?: boolean;
}

export const HubungkanIsianLama: React.FC<Props> = ({ isOpen, onClose, isian, predikat, onPindahkan, isianAwal, petaAwal, sibuk }) => {
  const [pilih, setPilih] = useState<string>(isianAwal || isian[0]?.id || '');
  const sumber = isian.find((x) => x.id === pilih);
  const daftarPred = useMemo(() => [...predikat].sort((a, b) => a.urutan - b.urutan), [predikat]);
  const [peta, setPeta] = useState<Record<string, string | null>>(() => ({ ...(sumber ? saranPemetaan(sumber.jawaban.map((j) => j.teks), predikat) : {}), ...(petaAwal || {}) }));
  const gantiIsian = (id: string) => {
    setPilih(id);
    const s = isian.find((x) => x.id === id);
    setPeta(s ? saranPemetaan(s.jawaban.map((j) => j.teks), predikat) : {});
  };
  const dipindah = (sumber?.jawaban || []).filter((j) => peta[j.teks]).reduce((t, j) => t + j.jumlah, 0);
  const dilewati = (sumber?.jawaban || []).filter((j) => !peta[j.teks]).reduce((t, j) => t + j.jumlah, 0);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Hubungkan isian lama" maxWidth="xl">
      <div className="space-y-5">
        <p className="text-sm text-slate-600">
          Pilih isian Form Evaluasi yang dulu dipakai untuk kelancaran, lalu tentukan arti tiap jawabannya.
          Isian aslinya tidak diubah, dan perpindahan ini bisa dibatalkan.
        </p>

        <label className="block">
          <span className="field-label">Isian lama</span>
          <select className="field" value={pilih} onChange={(e) => gantiIsian(e.target.value)}>
            {isian.map((x) => <option key={x.id} value={x.id}>{x.label} · {x.jawaban.reduce((t, j) => t + j.jumlah, 0).toLocaleString('id-ID')} jawaban</option>)}
          </select>
        </label>

        {sumber && (
          <div className="wadah-tabel">
            <table className="tabel tabel-kartu">
              <thead>
                <tr><th>Jawaban lama</th><th className="text-right">Jumlah</th><th>Jadi predikat</th></tr>
              </thead>
              <tbody>
                {sumber.jawaban.map((j) => (
                  <tr key={j.teks}>
                    <td><span className="font-medium text-slate-900">{j.teks}</span></td>
                    <td data-label="Jumlah" className="text-right tabular-nums">{j.jumlah.toLocaleString('id-ID')}</td>
                    <td data-label="Jadi predikat">
                      <select className="kontrol w-full sm:w-56" value={peta[j.teks] || ''} onChange={(e) => setPeta({ ...peta, [j.teks]: e.target.value || null })}
                        aria-label={`Predikat untuk jawaban ${j.teks}`}>
                        <option value="">Tidak dipindah</option>
                        {daftarPred.map((p) => <option key={p.id} value={p.nama}>{p.nama} ({p.nilai})</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
          <b className="tabular-nums">{dipindah.toLocaleString('id-ID')}</b> jawaban dipindah ke Kelancaran,{' '}
          <b className="tabular-nums">{dilewati.toLocaleString('id-ID')}</b> dilewati.
          <span className="mt-1 block text-xs text-slate-500">
            {sumber?.angka ? `${sumber.angka.toLocaleString('id-ID')} isian berupa angka tidak ikut, karena bukan jawaban kelancaran. ` : ''}Jawaban yang dilewati tetap tersimpan di isian lama dan tidak ikut dihitung di laporan kelancaran.
          </span>
        </div>

        <div className="kaki-dialog">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Batal</button>
          <button type="button" className="btn btn-primary" disabled={!dipindah || sibuk} onClick={() => onPindahkan?.(pilih, peta)}>Pindahkan</button>
        </div>
      </div>
    </Modal>
  );
};

export default HubungkanIsianLama;
