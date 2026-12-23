/**
 * Paket 20 · Konfirmasi sebelum menyimpan anggota halaqah: santri yang sudah di halaqah lain berjenis sama
 * akan DIPINDAHKAN (bukan tercatat di dua halaqah), yang lain DITAMBAHKAN. Tanggal berlaku bisa dipilih.
 */
import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Modal } from '../ui/Dialog';

export interface RencanaTambah { id: number; nama: string; dari?: string | null }

const KonfirmasiTambahSantri: React.FC<{
  isOpen: boolean; halaqah: string; jenis?: string | null; tambah: RencanaTambah[]; keluar: RencanaTambah[]; sibuk?: boolean;
  onClose: () => void; onSimpan: (tanggal: string) => void;
}> = ({ isOpen, halaqah, jenis, tambah, keluar, sibuk, onClose, onSimpan }) => {
  const hariIni = new Date().toISOString().slice(0, 10);
  const [tanggal, setTanggal] = useState(hariIni);
  const pindah = tambah.filter((x) => x.dari);
  const baru = tambah.filter((x) => !x.dari);
  const Daftar: React.FC<{ judul: string; isi: RencanaTambah[]; ket?: string }> = ({ judul, isi, ket }) => isi.length ? (
    <section>
      <h3 className="font-semibold text-slate-900">{judul} <span className="font-normal text-slate-500">({isi.length})</span></h3>
      {ket && <p className="text-xs text-slate-500">{ket}</p>}
      <ul className="mt-1.5 max-h-36 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200">
        {isi.map((x) => (
          <li key={x.id} className="flex items-center gap-2 px-3 py-2">
            <span className="min-w-0 flex-1 truncate">{x.nama}</span>
            {x.dari && <span className="flex shrink-0 items-center gap-1 text-xs text-slate-500">{x.dari} <ArrowRight size={12} /> {halaqah}</span>}
          </li>
        ))}
      </ul>
    </section>
  ) : null;
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Simpan anggota ${halaqah}?`}
      footer={<>
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={sibuk}>Batal</button>
        <button type="button" className="btn btn-primary" onClick={() => onSimpan(tanggal)} disabled={sibuk || !tanggal || tanggal > hariIni}>{sibuk ? 'Menyimpan…' : 'Simpan'}</button>
      </>}>
      <div className="space-y-4 text-sm text-slate-700">
        <Daftar judul="Dipindahkan ke halaqah ini" isi={pindah}
          ket={`Sudah di halaqah ${jenis ? `${jenis} ` : ''}lain. Satu santri hanya boleh di satu halaqah untuk jenis yang sama, jadi halaqah lamanya ditutup.`} />
        <Daftar judul="Ditambahkan" isi={baru} />
        <Daftar judul="Dikeluarkan dari halaqah ini" isi={keluar} />
        <label className="block">
          <span className="field-label">Berlaku mulai</span>
          <input type="date" className="mt-1 block w-full rounded-lg border-slate-300 sm:w-56" value={tanggal} max={hariIni} onChange={(e) => setTanggal(e.target.value)} />
        </label>
      </div>
    </Modal>
  );
};

export default KonfirmasiTambahSantri;
