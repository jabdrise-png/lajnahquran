/**
 * Paket 32 · Keterangan untuk Admin di halaman Ujian Bulanan / Semester: santri yang belum masuk
 * halaqah ujian jenis itu tidak bisa diuji siapa pun (penguji = musammi' halaqah ujian).
 */
import React, { useMemo, useState } from 'react';
import { santriTanpaHalaqahUjian, jenisUntukUjian } from '../../lib/ujian';

interface Props {
  jenis: 'bulanan' | 'semester';
  santri: { id: number; nama: string; kelas?: string | null }[];
  halaqah: { id: number; jenis_id?: string | null; is_archived?: boolean; santri?: { id: number }[] }[];
  jenisHalaqah: { id?: string | null; ujian_bulanan?: boolean; ujian_semester?: boolean }[];
}

const SantriTanpaHalaqahUjian: React.FC<Props> = ({ jenis, santri, halaqah, jenisHalaqah }) => {
  const [buka, setBuka] = useState(false);
  const adaJenis = jenisUntukUjian(jenisHalaqah, jenis).size > 0;
  const daftar = useMemo(
    () => santriTanpaHalaqahUjian<Props['santri'][number]>(santri, halaqah, jenisHalaqah, jenis).sort((a, b) => a.nama.localeCompare(b.nama)),
    [santri, halaqah, jenisHalaqah, jenis],
  );
  const label = jenis === 'bulanan' ? 'ujian bulanan' : 'ujian semester';
  if (!adaJenis) {
    return (
      <div className="card p-4 text-sm text-slate-700">
        Belum ada jenis halaqah untuk {label}. Nyalakan sakelar <b>{jenis === 'bulanan' ? 'Ujian bulanan' : 'Ujian semester'}</b> pada jenis halaqah ujian di Data Master › Referensi › Jenis halaqah, agar musammi' halaqah itu bisa menguji.
      </div>
    );
  }
  if (!daftar.length) return null;
  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-700">
        <div><span className="font-semibold">{daftar.length} santri</span> belum masuk halaqah {label}, jadi belum bisa diuji.</div>
        <button type="button" className="text-sm font-medium text-blue-700" onClick={() => setBuka((v) => !v)}>{buka ? 'Tutup daftar' : 'Lihat daftar'}</button>
      </div>
      {buka && (
        <ul className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1 text-sm text-slate-700 sm:grid-cols-2 lg:grid-cols-3">
          {daftar.map((s) => <li key={s.id} className="truncate">{s.nama}<span className="text-slate-400">{s.kelas ? ` · ${s.kelas}` : ''}</span></li>)}
        </ul>
      )}
    </div>
  );
};

export default SantriTanpaHalaqahUjian;
