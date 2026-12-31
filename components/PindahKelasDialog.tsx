/**
 * Pindah kelas bertanggal (urutan 5): riwayat kelas lama ditutup sehari sebelum tanggal berlaku,
 * kelas baru dimulai pada tanggal itu. Laporan per kelas & akses wali kelas mengikuti riwayat ini.
 * "Ubah data santri" tetap untuk memperbaiki salah input (tanpa riwayat).
 */
import Modal from './Modal';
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
  return (
    <Modal isOpen onClose={onBatal} title={`Pindah kelas · ${nama}`} maxWidth="md">
        <div className="space-y-4">
          <label className="field-label block">Kelas baru
            <select className="field mt-1 font-normal" value={kelasId} onChange={(e) => setKelasId(e.target.value)}>
              <option value="">Pilih kelas…</option>
              {pilihanKelas.map((k) => <option key={k.id} value={k.id}>{k.nama}</option>)}
            </select>
          </label>
          <label className="field-label block">Mulai berlaku
            <input type="date" className="field mt-1 font-normal" value={berlaku} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setBerlaku(e.target.value)} />
          </label>
          <label className="field-label block">Catatan <span className="font-normal text-slate-500">(tidak wajib)</span>
            <input className="field mt-1 font-normal" value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder="mis. naik kelas percepatan" />
          </label>
          {tujuan && (
            <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
              <div className="flex flex-wrap items-center gap-2 font-medium text-slate-900">{kelasLama} <ArrowRight size={14} /> {tujuan.nama}</div>
              <p className="mt-1 text-xs text-slate-600">Kelas {kelasLama} tercatat sampai {tg(kemarin(berlaku))}. Mulai {tg(berlaku)} santri masuk kelas {tujuan.nama} dan muncul di daftar wali kelasnya. Rekap lama tetap tersimpan.</p>
            </div>
          )}
        </div>
        <div className="kaki-dialog">
          <button type="button" className="btn btn-secondary" onClick={onBatal}>Batal</button>
          <button type="button" className="btn btn-primary" disabled={!kelasId} onClick={() => onPindah({ kelasId, berlaku, catatan })}>Pindahkan</button>
        </div>
    </Modal>
  );
};

export default PindahKelasDialog;
