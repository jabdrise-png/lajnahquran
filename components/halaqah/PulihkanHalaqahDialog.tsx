/** Paket 20 · Pulihkan halaqah arsip, boleh sekalian mengembalikan santri yang dikeluarkan saat diarsipkan. */
import React, { useEffect, useState } from 'react';
import { Modal } from '../ui/Dialog';

const PulihkanHalaqahDialog: React.FC<{
  isOpen: boolean; nama: string; jumlahSantri: number; sibuk?: boolean;
  onClose: () => void; onPulihkan: (kembalikan: boolean, tanggal: string) => void;
}> = ({ isOpen, nama, jumlahSantri, sibuk, onClose, onPulihkan }) => {
  const hariIni = new Date().toISOString().slice(0, 10);
  const [kembalikan, setKembalikan] = useState(jumlahSantri > 0);
  const [tanggal, setTanggal] = useState(hariIni);
  useEffect(() => { setKembalikan(jumlahSantri > 0); }, [jumlahSantri]);
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Pulihkan ${nama}?`}
      footer={<>
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={sibuk}>Batal</button>
        <button type="button" className="btn btn-primary" onClick={() => onPulihkan(kembalikan, tanggal)} disabled={sibuk || (kembalikan && (!tanggal || tanggal > hariIni))}>
          {sibuk ? 'Memulihkan…' : 'Pulihkan'}
        </button>
      </>}>
      <div className="space-y-4 text-sm text-slate-700">
        <p>Halaqah akan aktif kembali dan tampil di semua halaman.</p>
        {jumlahSantri > 0 ? (
          <>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-0.5" checked={kembalikan} onChange={(e) => setKembalikan(e.target.checked)} />
              <span>Kembalikan juga <span className="font-semibold text-slate-900">{jumlahSantri} santri</span> yang dikeluarkan saat diarsipkan.
                <span className="block text-xs text-slate-500">Santri yang sekarang sudah di halaqah lain berjenis sama, atau sudah tidak aktif, dilewati.</span></span>
            </label>
            {kembalikan && (
              <label className="block">
                <span className="field-label">Masuk kembali mulai</span>
                <input type="date" className="mt-1 block w-full rounded-lg border-slate-300 sm:w-56" value={tanggal} max={hariIni} onChange={(e) => setTanggal(e.target.value)} />
              </label>
            )}
          </>
        ) : <p className="text-xs text-slate-500">Tidak ada catatan santri yang dikeluarkan saat halaqah ini diarsipkan.</p>}
      </div>
    </Modal>
  );
};

export default PulihkanHalaqahDialog;
