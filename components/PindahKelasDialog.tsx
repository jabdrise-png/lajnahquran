/**
 * Pindah kelas bertanggal (urutan 5): riwayat kelas lama ditutup sehari sebelum tanggal berlaku,
 * kelas baru dimulai pada tanggal itu. Laporan per kelas & akses wali kelas mengikuti riwayat ini.
 * "Ubah data santri" tetap untuk memperbaiki salah input (tanpa riwayat).
 */
import { createPortal } from 'react-dom';
import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const tg = (d: string) => { const t = new Date(`${d}T12:00:00`); return `${t.getDate()} ${BULAN[t.getMonth()]} ${t.getFullYear()}`; };
const kemarin = (d: string) => new Date(new Date(`${d}T12:00:00`).getTime() - 864e5).toISOString().slice(0, 10);

export const PindahKelasDialog: React.FC<{
  nama: string; kelasLama: string; pilihanKelas: { id: string; nama: string }[];
  onBatal: () => void; onPindah: (o: { kelasId: string; berlaku: string; catatan: string }) => void;
}> = ({ nama, kelasLama, pilihanKelas, onBatal, onPindah }) => {
  const [kelasId, setKelasId] = useState('');
  const [berlaku, setBerlaku] = useState(new Date().toISOString().slice(0, 10));
  const [catatan, setCatatan] = useState('');
  const tujuan = pilihanKelas.find((k) => k.id === kelasId);
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-900/40 p-3 sm:items-center">
      <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
        <h2 className="text-base font-semibold text-slate-900">Pindah kelas · {nama}</h2>
        <div className="mt-4 space-y-3">
          <label className="field-label block">Kelas baru
            <select className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm" value={kelasId} onChange={(e) => setKelasId(e.target.value)}>
              <option value="">Pilih kelas…</option>
              {pilihanKelas.map((k) => <option key={k.id} value={k.id}>{k.nama}</option>)}
            </select>
          </label>
          <label className="field-label block">Mulai berlaku
            <input type="date" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm" value={berlaku} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setBerlaku(e.target.value)} />
          </label>
          <label className="field-label block">Catatan <span className="font-normal text-slate-500">(tidak wajib)</span>
            <input className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm" value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder="mis. naik kelas percepatan" />
          </label>
          {tujuan && (
            <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
              <div className="flex flex-wrap items-center gap-2 font-medium text-slate-900">{kelasLama} <ArrowRight size={14} /> {tujuan.nama}</div>
              <p className="mt-1 text-xs text-slate-600">Kelas {kelasLama} tercatat sampai {tg(kemarin(berlaku))}. Mulai {tg(berlaku)} santri masuk kelas {tujuan.nama} dan muncul di daftar wali kelasnya. Rekap lama tetap tersimpan.</p>
            </div>
          )}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onBatal}>Batal</button>
          <button type="button" className="btn btn-primary" disabled={!kelasId} onClick={() => onPindah({ kelasId, berlaku, catatan })}>Pindahkan</button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default PindahKelasDialog;
