/**
 * Tambah absensi manual satu santri (pindahan dari Analitik ke Buku Absensi).
 * Tanggal yang sudah lewat meminta alasan (tercatat di Audit Log), sama seperti koreksi lainnya.
 */
import React, { useMemo, useState } from 'react';
import Modal from '../Modal';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { useMintaAlasan } from '../ui/AlasanDialog';
import { NotificationStore } from '../../lib/NotificationStore';
import { tampilkanError } from '../../lib/pesanError';
import { Peran } from '../../types';

interface HalaqahRingkas {
  id: number; nama: string;
  santri?: { id: number; nama: string; kelas?: string }[];
  history?: { santri_id: number; start_date?: string | null; end_date?: string | null }[];
}

const hariIni = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const TambahAbsensiManual: React.FC<{ buka: boolean; onTutup: () => void; halaqahDiizinkan: HalaqahRingkas[] }> = ({ buka, onTutup, halaqahDiizinkan }) => {
  const { addAttendanceRecords, globalAttendanceStatus, globalWaktuHalaqah } = useSupabaseData() as unknown as {
    addAttendanceRecords: (r: unknown[], alasan?: string) => Promise<unknown>;
    globalAttendanceStatus?: string[]; globalWaktuHalaqah?: string[];
  };
  const [dialogAlasan, mintaAlasan] = useMintaAlasan();
  const [tanggal, setTanggal] = useState(hariIni());
  const [waktu, setWaktu] = useState((globalWaktuHalaqah || [])[0] || '');
  const [status, setStatus] = useState((globalAttendanceStatus || [])[0] || '');
  const [cari, setCari] = useState('');
  const [santriId, setSantriId] = useState<number | null>(null);
  const [menyimpan, setMenyimpan] = useState(false);

  const daftar = useMemo(() => {
    const m = new Map<number, { id: number; nama: string; kelas: string; halaqah: string }>();
    halaqahDiizinkan.forEach((h) => (h.santri || []).forEach((s) => {
      if (!m.has(s.id)) m.set(s.id, { id: s.id, nama: s.nama, kelas: s.kelas || '', halaqah: h.nama });
    }));
    const q = cari.toLowerCase().trim();
    return [...m.values()].filter((s) => !q || s.nama.toLowerCase().includes(q)).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  }, [halaqahDiizinkan, cari]);

  const halaqahPada = (id: number, tgl: string) =>
    halaqahDiizinkan.find((h) => (h.history || []).some((x) => x.santri_id === id && (!x.start_date || x.start_date <= tgl) && (!x.end_date || x.end_date >= tgl)))
    || halaqahDiizinkan.find((h) => (h.santri || []).some((s) => s.id === id));

  const simpan = async () => {
    if (!santriId || !waktu || !status || !tanggal) return;
    const h = halaqahPada(santriId, tanggal);
    if (!h) { NotificationStore.addNotification('Santri ini tidak berada di halaqah mana pun pada tanggal itu.', 'error'); return; }
    let alasan: string | undefined;
    if (tanggal < hariIni()) {
      const a = await mintaAlasan({ title: 'Tambah absensi tanggal lampau', description: 'Absensi tanggal yang sudah lewat hanya bisa dikoreksi Admin dengan alasan. Alasan tercatat di Audit Log.' });
      if (a === null) return;
      alasan = a;
    }
    setMenyimpan(true);
    try {
      await addAttendanceRecords([{ date: tanggal, waktu, personId: santriId, peran: Peran.Santri, status, halaqahId: h.id }], alasan);
      NotificationStore.addNotification('Absensi berhasil ditambahkan.', 'success');
      setSantriId(null);
      onTutup();
    } catch (e) {
      tampilkanError(e, 'Gagal menambah absensi');
    } finally {
      setMenyimpan(false);
    }
  };

  return (
    <>
      <Modal isOpen={buka} onClose={onTutup} title="Tambah absensi manual" maxWidth="lg">
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="field-label" htmlFor="tam-tgl">Tanggal</label>
              <input id="tam-tgl" type="date" className="field" value={tanggal} max={hariIni()} onChange={(e) => setTanggal(e.target.value)} />
            </div>
            <div>
              <label className="field-label" htmlFor="tam-sesi">Sesi</label>
              <select id="tam-sesi" className="field" value={waktu} onChange={(e) => setWaktu(e.target.value)}>
                {(globalWaktuHalaqah || []).map((w) => <option key={w} value={w}>{w}</option>)}
              </select>
            </div>
            <div>
              <label className="field-label" htmlFor="tam-status">Status</label>
              <select id="tam-status" className="field" value={status} onChange={(e) => setStatus(e.target.value)}>
                {(globalAttendanceStatus || []).map((w) => <option key={w} value={w}>{w}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="field-label" htmlFor="tam-cari">Santri</label>
            <input id="tam-cari" className="field" placeholder="Cari nama santri" value={cari} onChange={(e) => setCari(e.target.value)} />
            <ul className="mt-2 max-h-64 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
              {daftar.slice(0, 100).map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => setSantriId(s.id)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2 text-left text-sm ${santriId === s.id ? 'bg-blue-50 text-blue-800' : 'hover:bg-slate-50'}`}>
                    <span className="font-medium">{s.nama}</span>
                    <span className="keterangan">{s.kelas}{s.kelas ? ' · ' : ''}{s.halaqah}</span>
                  </button>
                </li>
              ))}
              {daftar.length === 0 && <li className="px-3 py-4 keterangan text-center">Tidak ada santri yang cocok.</li>}
            </ul>
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <button type="button" className="btn btn-secondary" onClick={onTutup}>Batal</button>
            <button type="button" className="btn btn-primary" disabled={!santriId || menyimpan} onClick={simpan}>
              {menyimpan ? 'Menyimpan…' : 'Simpan absensi'}
            </button>
          </div>
        </div>
      </Modal>
      {dialogAlasan}
    </>
  );
};

export default TambahAbsensiManual;
