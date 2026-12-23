/**
 * Paket 20 · Arsipkan halaqah = keluarkan juga santrinya (satu langkah, di server).
 * Dulu: halaqah diarsipkan tetapi keanggotaan santri tetap terbuka → riwayat "sampai sekarang", halaqah sekarang salah.
 */
import React, { useState } from 'react';
import { Modal } from '../ui/Dialog';

export interface HalaqahArsip { id: number; nama: string; jumlahSantri: number; musammi?: string | null }

const ArsipHalaqahDialog: React.FC<{
  isOpen: boolean; halaqah: HalaqahArsip[]; sibuk?: boolean;
  onClose: () => void; onArsipkan: (tanggal: string) => void;
}> = ({ isOpen, halaqah, sibuk, onClose, onArsipkan }) => {
  const hariIni = new Date().toISOString().slice(0, 10);
  const [tanggal, setTanggal] = useState(hariIni);
  const total = halaqah.reduce((a, h) => a + h.jumlahSantri, 0);
  const satu = halaqah.length === 1;
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={satu ? `Arsipkan ${halaqah[0].nama}?` : `Arsipkan ${halaqah.length} halaqah?`}
      footer={<>
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={sibuk}>Batal</button>
        <button type="button" className="btn btn-danger" onClick={() => onArsipkan(tanggal)} disabled={sibuk || !tanggal || tanggal > hariIni}>
          {sibuk ? 'Mengarsipkan…' : total ? `Arsipkan & keluarkan ${total} santri` : 'Arsipkan'}
        </button>
      </>}>
      <div className="space-y-4 text-sm text-slate-700">
        {total > 0 ? (
          <p>{satu ? 'Semua santri di halaqah ini' : 'Semua santri di halaqah-halaqah ini'} akan <span className="font-semibold text-slate-900">dikeluarkan</span> per tanggal di bawah.
            Riwayat setoran, absensi, dan rekapnya tetap tersimpan.</p>
        ) : <p>Halaqah ini sudah tidak punya santri aktif.</p>}
        {!satu && (
          <ul className="max-h-40 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200">
            {halaqah.map((h) => (
              <li key={h.id} className="flex justify-between gap-3 px-3 py-2"><span className="truncate">{h.nama}</span><span className="shrink-0 tabular-nums text-slate-500">{h.jumlahSantri} santri</span></li>
            ))}
          </ul>
        )}
        {total > 0 && (
          <label className="block">
            <span className="field-label">Tanggal keluar</span>
            <input type="date" className="mt-1 block w-full rounded-lg border-slate-300 sm:w-56" value={tanggal} max={hariIni} onChange={(e) => setTanggal(e.target.value)} />
            <span className="mt-1 block text-xs text-slate-500">Hari terakhir santri tercatat di halaqah ini. Tidak boleh setelah hari ini.</span>
          </label>
        )}
        <p className="text-xs text-slate-500">Halaqah bisa dikembalikan dari filter Diarsipkan, dan saat itu Anda bisa memilih mengembalikan santrinya juga.</p>
      </div>
    </Modal>
  );
};

export default ArsipHalaqahDialog;
