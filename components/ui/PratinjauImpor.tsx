// Paket 10 · jendela pratinjau impor bersama: periksa setiap baris dulu, impor hanya yang valid,
// lalu tampilkan hasil per baris (termasuk alasan bila ditolak server).
import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, Upload } from 'lucide-react';
import Modal from '../Modal';
import { Checkbox } from './SaaSPrimitives';
import { SpinnerRing } from './IndikatorMuat';
import { exportToExcel } from '../../lib/utils';
import { LABEL_STATUS_IMPOR, ringkasImpor, type BarisImpor, type HasilSimpanBaris } from '../../lib/pratinjauImpor';

export interface PratinjauImporProps {
  buka: boolean;
  judul: string;
  /** Kolom data yang ditampilkan (kunci di BarisImpor.tampil). */
  kolom: string[];
  baris: BarisImpor[];
  /** Simpan baris terpilih. `lapor` dipanggil dengan jumlah yang sudah diproses. */
  onImpor: (baris: BarisImpor[], lapor: (selesai: number) => void) => Promise<HasilSimpanBaris[]>;
  onTutup: () => void;
  /** Teks tombol utama, mis. "Impor" atau "Muat ke draf". */
  labelAksi?: string;
  /** Satuan untuk teks tombol, mis. "santri". */
  satuan?: string;
  keterangan?: React.ReactNode;
  namaBerkasGalat?: string;
  /** Paket 26: ringkasan baris yang sengaja dilewati (kosong / tidak berubah), mis. "12 baris kosong dilewati". */
  dilewati?: string;
}

const TAMPIL_MAKS = 500;

const PratinjauImpor: React.FC<PratinjauImporProps> = ({
  buka, judul, kolom, baris, onImpor, onTutup, labelAksi = 'Impor', satuan = 'baris', keterangan, namaBerkasGalat = 'Galat_impor', dilewati,
}) => {
  const [hanyaGalat, setHanyaGalat] = useState(false);
  const [perbarui, setPerbarui] = useState(true);
  const [tahap, setTahap] = useState<'pratinjau' | 'menyimpan' | 'selesai'>('pratinjau');
  const [selesai, setSelesai] = useState(0);
  const [hasil, setHasil] = useState<Map<number, HasilSimpanBaris>>(new Map());

  useEffect(() => {
    if (!buka) return;
    setHanyaGalat(false); setPerbarui(true); setTahap('pratinjau'); setSelesai(0); setHasil(new Map());
  }, [buka, baris]);

  const r = ringkasImpor(baris);
  const dipilih = useMemo(
    () => baris.filter((b) => b.status === 'baru' || (b.status === 'perbarui' && perbarui)),
    [baris, perbarui],
  );
  const gagalSimpan = [...hasil.values()].filter((h) => !h.ok);
  const tersimpan = [...hasil.values()].filter((h) => h.ok).length;

  const statusBaris = (b: BarisImpor): { label: string; kelas: string; pesan: string } => {
    const h = hasil.get(b.no);
    if (h) return h.ok
      ? { label: 'Tersimpan', kelas: 'badge-hijau', pesan: b.pesan.join('; ') }
      : { label: 'Gagal', kelas: 'badge-merah', pesan: h.pesan || 'Ditolak server' };
    if (b.status === 'perbarui' && !perbarui) return { label: 'Dilewati', kelas: 'badge-netral', pesan: 'Data sudah ada; pembaruan dimatikan' };
    const kelas = b.status === 'galat' ? 'badge-merah' : b.status === 'perbarui' ? 'badge-biru' : 'badge-hijau';
    return { label: LABEL_STATUS_IMPOR[b.status], kelas, pesan: b.pesan.join('; ') };
  };

  const adaGalat = (b: BarisImpor) => b.status === 'galat' || hasil.get(b.no)?.ok === false;
  const tampil = (hanyaGalat ? baris.filter(adaGalat) : baris).slice(0, TAMPIL_MAKS);
  const jumlahGalatSemua = baris.filter(adaGalat).length;

  const unduhGalat = () => exportToExcel(baris.filter(adaGalat).map((b) => ({
    'Baris file': b.no,
    ...Object.fromEntries(kolom.map((k) => [k, b.tampil[k] ?? ''])),
    Alasan: statusBaris(b).pesan,
  })), namaBerkasGalat);

  const jalankan = async () => {
    if (!dipilih.length) return;
    setTahap('menyimpan'); setSelesai(0);
    try {
      const h = await onImpor(dipilih, setSelesai);
      setHasil(new Map(h.map((x) => [x.no, x])));
    } catch (e) {
      const pesan = e instanceof Error ? e.message : 'Gagal menyimpan';
      setHasil(new Map(dipilih.map((b) => [b.no, { no: b.no, ok: false, pesan }])));
    }
    setTahap('selesai');
    setHanyaGalat(false);
  };

  const tutup = () => { if (tahap !== 'menyimpan') onTutup(); };

  return (
    <Modal isOpen={buka} onClose={tutup} title={judul} maxWidth="4xl">
      <div className="space-y-4">
        {tahap === 'selesai' ? (
          <div className={`flex items-start gap-3 rounded-lg border p-3 text-sm ${gagalSimpan.length ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`} role="status">
            {gagalSimpan.length ? <AlertCircle size={18} className="mt-0.5 shrink-0 text-amber-600" /> : <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600" />}
            <div>
              <b>{tersimpan} {satuan} berhasil.</b>
              {gagalSimpan.length > 0 && <> {gagalSimpan.length} gagal disimpan; alasannya ada di tabel.</>}
              {r.galat > 0 && <> {r.galat} baris tidak diimpor karena galat.</>}
            </div>
          </div>
        ) : (
          <>
            {keterangan && <div className="text-sm text-slate-600">{keterangan}</div>}
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-slate-600">{r.total} baris dibaca:</span>
              {r.baru > 0 && <span className="badge badge-hijau">{r.baru} baru</span>}
              {r.perbarui > 0 && <span className="badge badge-biru">{r.perbarui} diperbarui</span>}
              {r.galat > 0 && <span className="badge badge-merah">{r.galat} galat</span>}
              {dilewati && <span className="text-slate-500">· {dilewati}</span>}
            </div>
            {r.perbarui > 0 && (
              <Checkbox checked={perbarui} onChange={setPerbarui} disabled={tahap !== 'pratinjau'}
                label={`Perbarui ${r.perbarui} data yang sudah ada`} description="Bila dimatikan, baris yang datanya sudah ada dilewati." />
            )}
          </>
        )}

        {jumlahGalatSemua > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="tabs">
              <button type="button" className={`tab ${!hanyaGalat ? 'tab-aktif' : ''}`} onClick={() => setHanyaGalat(false)}>Semua</button>
              <button type="button" className={`tab ${hanyaGalat ? 'tab-aktif' : ''}`} onClick={() => setHanyaGalat(true)}>Galat saja ({jumlahGalatSemua})</button>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={unduhGalat}><Download size={14} /> Unduh daftar galat</button>
          </div>
        )}

        {baris.length === 0 ? (
          <div className="rounded-lg border border-slate-200 p-6 text-center text-sm text-slate-500">{dilewati ? `Tidak ada data baru untuk diimpor (${dilewati}).` : 'Tidak ada baris data di file ini. Pastikan baris pertama berisi judul kolom seperti di template.'}</div>
        ) : (
          <div className="wadah-tabel max-h-[55vh] overflow-auto">
            <table className="tabel">
              <thead className="sticky top-0 z-10 bg-white">
                <tr>
                  <th className="w-14 text-left">Baris</th>
                  <th className="text-left">Status</th>
                  <th className="text-left">Keterangan</th>
                  {kolom.map((k) => <th key={k} className="text-left whitespace-nowrap">{k}</th>)}
                </tr>
              </thead>
              <tbody>
                {tampil.map((b) => {
                  const st = statusBaris(b);
                  return (
                    <tr key={b.no} className={adaGalat(b) ? 'bg-red-50/40' : ''}>
                      <td className="tabular-nums text-slate-500">{b.no}</td>
                      <td><span className={`badge ${st.kelas}`}>{st.label}</span></td>
                      <td className={`min-w-[220px] max-w-[320px] text-xs ${adaGalat(b) ? 'text-red-700' : 'text-slate-500'}`}>{st.pesan || '–'}</td>
                      {kolom.map((k) => <td key={k} className="whitespace-nowrap text-slate-700">{b.tampil[k] || <span className="text-slate-300">–</span>}</td>)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {(hanyaGalat ? jumlahGalatSemua : baris.length) > TAMPIL_MAKS && (
              <div className="p-3 text-center text-xs text-slate-500">Menampilkan {TAMPIL_MAKS} baris pertama. Unduh daftar galat untuk melihat semuanya.</div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
          {tahap === 'selesai' ? (
            <button type="button" className="btn btn-primary" onClick={onTutup}>Tutup</button>
          ) : (
            <>
              <button type="button" className="btn btn-secondary" onClick={tutup} disabled={tahap === 'menyimpan'}>Batal</button>
              <button type="button" className="btn btn-primary" onClick={jalankan} disabled={!dipilih.length || tahap === 'menyimpan'}>
                {tahap === 'menyimpan'
                  ? <><SpinnerRing size="xs" className="text-white" /> Menyimpan {selesai}/{dipilih.length}…</>
                  : <><Upload size={15} /> {labelAksi} {dipilih.length} {satuan}</>}
              </button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
};

export default PratinjauImpor;
