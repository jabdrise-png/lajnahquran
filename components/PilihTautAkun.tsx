import React from 'react';
import { labelTaut, type DataTaut } from '../lib/tautAkun';

/** Paket 17: pilih baris Musammi'/Wali Kelas yang memakai akun ini (hanya baris yang belum bertautan, atau milik akun ini). */
const PilihTautAkun: React.FC<{
  jenis: 'musammi' | 'wali_kelas';
  data: DataTaut[];
  nilai: string;
  userId?: string | null;
  onUbah: (id: string, nama?: string) => void;
}> = ({ jenis, data, nilai, userId, onUbah }) => (
  <label className="field-label mt-3 block">
    {jenis === 'wali_kelas' ? 'Kelas yang diwalikan' : "Data Musammi' (agar langsung melihat santri halaqahnya)"}
    <select className="mt-1 block w-full rounded-lg border-slate-300 sm:text-sm" value={nilai}
      onChange={(e) => onUbah(e.target.value, data.find((d) => String(d.id) === e.target.value)?.nama)}>
      <option value="">{jenis === 'wali_kelas' ? 'Pilih wali kelas…' : "Pilih musammi' (boleh nanti)"}</option>
      {data.filter((d) => !d.user_id || (userId && d.user_id === userId)).map((d) => (
        <option key={d.id} value={d.id}>{labelTaut(d, jenis)}</option>
      ))}
    </select>
    {jenis === 'wali_kelas' && !data.length && <span className="mt-1 block text-xs text-slate-500">Belum ada data wali kelas tahun ini. Isi dulu di menu Data Wali Kelas.</span>}
  </label>
);

export default PilihTautAkun;
