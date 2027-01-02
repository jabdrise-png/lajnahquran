/**
 * Paket 40 (Tahap 1) · tambah / ubah satu komponen penilaian.
 * Nama, jenis, skala, satuan, dan tempat mengisinya (harian / rekap) semuanya ditentukan Admin.
 */
import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import Modal from '../Modal';
import { LABEL_JENIS, SKALA_1_5, type JenisKomponen, type KelompokSetoran, type KomponenPenilaian, type PilihanSkala } from '../../lib/penilaianSetoran';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  kelompok: KelompokSetoran;
  /** Kosong = tambah baru. */
  komponen?: KomponenPenilaian | null;
  namaTerpakai: string[];
  onSimpan: (k: Omit<KomponenPenilaian, 'id' | 'urutan' | 'aktif'>) => void;
  sibuk?: boolean;
}

const KET: Record<JenisKomponen, string> = {
  kesalahan: 'Dihitung jumlahnya untuk menentukan kelancaran.',
  kualitas: 'Dinilai dengan skala buatan sendiri.',
  yatidak: 'Cukup ditandai ya atau tidak.',
};
const SKALA_HURUF: PilihanSkala[] = [{ label: 'Baik', nilai: 3 }, { label: 'Cukup', nilai: 2 }, { label: 'Kurang', nilai: 1 }];

export const DialogKomponen: React.FC<Props> = ({ isOpen, onClose, kelompok, komponen, namaTerpakai, onSimpan, sibuk }) => {
  const [nama, setNama] = useState(komponen?.nama || '');
  const [jenis, setJenis] = useState<JenisKomponen>(komponen?.jenis || 'kesalahan');
  const [satuan, setSatuan] = useState<'per_halaman' | 'per_setoran'>(komponen?.satuan || 'per_halaman');
  const [skala, setSkala] = useState<PilihanSkala[]>(komponen?.skala || SKALA_1_5);
  const [rekap, setRekap] = useState(komponen?.diRekap !== false);
  const terpakai = Boolean(komponen?.dipakai);
  const ganda = namaTerpakai.some((n) => n.trim().toLowerCase() === nama.trim().toLowerCase() && n !== komponen?.nama);
  const kembar = new Set(skala.map((s) => s.nilai)).size < skala.length || new Set(skala.map((s) => s.label.trim().toLowerCase())).size < skala.length;
  const skalaSah = jenis !== 'kualitas' || (skala.length >= 2 && skala.length <= 10 && skala.every((s) => s.label.trim()) && !kembar);
  const sah = Boolean(nama.trim()) && !ganda && skalaSah;
  const ubahSkala = (i: number, patch: Partial<PilihanSkala>) => setSkala(skala.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`${komponen ? 'Ubah' : 'Tambah'} komponen ${kelompok}`} maxWidth="lg">
      <div className="space-y-5">
        <label className="block">
          <span className="field-label">Nama komponen</span>
          <input className="field" value={nama} placeholder="Mis. Lahn jali, Tajwid, Adab setoran" onChange={(e) => setNama(e.target.value)} />
          {ganda ? <span className="mt-1 block text-xs text-red-600">Nama ini sudah dipakai di {kelompok}.</span>
            : terpakai && <span className="field-bantuan">Nama baru langsung berlaku di form dan daftar setoran, termasuk data lama.</span>}
        </label>

        <div>
          <span className="field-label">Cara menilai</span>
          <div className="divide-y divide-slate-200 rounded-lg border border-slate-200" role="radiogroup" aria-label="Cara menilai">
            {(Object.keys(LABEL_JENIS) as JenisKomponen[]).map((j) => (
              <label key={j} className={`flex items-start gap-3 px-4 py-3 ${terpakai ? 'opacity-60' : 'cursor-pointer'}`}>
                <input type="radio" name="jenis-komponen" className="mt-0.5" checked={jenis === j} disabled={terpakai} onChange={() => setJenis(j)} />
                <span><span className="block text-sm font-medium text-slate-900">{LABEL_JENIS[j]}</span><span className="keterangan block">{KET[j]}</span></span>
              </label>
            ))}
          </div>
          {terpakai && <span className="field-bantuan">Cara menilai dikunci karena komponen sudah dipakai. Untuk cara lain, buat komponen baru.</span>}
        </div>

        {jenis === 'kesalahan' && (
          <label className="block">
            <span className="field-label">Batas dihitung</span>
            <select className="field" value={satuan} onChange={(e) => setSatuan(e.target.value as 'per_halaman' | 'per_setoran')}>
              <option value="per_halaman">Per halaman</option>
              <option value="per_setoran">Per setoran</option>
            </select>
          </label>
        )}

        {jenis === 'kualitas' && (
          <div>
            <div className="flex items-center justify-between gap-3">
              <span className="field-label mb-0">Skala, dari terbaik</span>
              <span className="flex gap-3">
                <button type="button" className="btn-tautan text-sm text-blue-700" onClick={() => setSkala(SKALA_1_5)}>Pakai 5–1</button>
                <button type="button" className="btn-tautan text-sm text-blue-700" onClick={() => setSkala(SKALA_HURUF)}>Pakai Baik–Kurang</button>
              </span>
            </div>
            <div className="mt-2 space-y-2">
              {skala.map((s, i) => (
                <div key={i} className="grid grid-cols-[1fr_5.5rem_2.5rem] items-center gap-2">
                  <input className="field" value={s.label} aria-label={`Nama pilihan ${i + 1}`} onChange={(e) => ubahSkala(i, { label: e.target.value })} />
                  <input className="field text-right tabular-nums" type="number" value={s.nilai} aria-label={`Nilai pilihan ${i + 1}`} onChange={(e) => ubahSkala(i, { nilai: Number(e.target.value) || 0 })} />
                  <button type="button" className="btn-icon" aria-label={`Hapus pilihan ${i + 1}`} disabled={skala.length <= 2} onClick={() => setSkala(skala.filter((_, j) => j !== i))}><X size={16} /></button>
                </div>
              ))}
            </div>
            {kembar && <span className="mt-1 block text-xs text-red-600">Nama dan nilai tiap pilihan harus berbeda.</span>}
            {skala.length < 10 && <button type="button" className="btn btn-ghost btn-sm -ml-2 mt-1" onClick={() => setSkala([...skala, { label: '', nilai: Math.min(...skala.map((s) => s.nilai)) - 1 }])}><Plus size={16} /> Tambah pilihan</button>}
          </div>
        )}

        {jenis !== 'kesalahan' && (
          <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-4 py-3">
            <span><span className="block text-sm font-medium text-slate-900">Isi juga di halaqah mode rekap</span><span className="keterangan block">Sekali per periode di Form Evaluasi.</span></span>
            <input type="checkbox" className="sakelar" checked={rekap} onChange={(e) => setRekap(e.target.checked)} />
          </label>
        )}

        <div className="kaki-dialog">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Batal</button>
          <button type="button" className="btn btn-primary" disabled={!sah || sibuk}
            onClick={() => onSimpan({ kelompok, nama: nama.trim(), jenis, diRekap: jenis !== 'kesalahan' && rekap, dipakai: komponen?.dipakai,
              ...(jenis === 'kesalahan' ? { satuan } : {}), ...(jenis === 'kualitas' ? { skala } : {}) })}>Simpan</button>
        </div>
      </div>
    </Modal>
  );
};
export default DialogKomponen;
