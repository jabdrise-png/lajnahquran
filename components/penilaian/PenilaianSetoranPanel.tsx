/**
 * Paket 40 (Tahap 1) · Data Master › Referensi › Penilaian setoran.
 * Menggantikan bagian "Kelancaran": satu daftar predikat; komponen & batasnya terpisah untuk Ziyadah dan Murojaah.
 * Komponen kesalahan menentukan predikat; komponen kualitas & ya/tidak hanya dicatat. Laporan memuat kelancaran saja.
 */
import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { MenuLainnya } from '../ActionDropdown';
import {
  LABEL_JENIS, hitungPredikatKomponen, rentangPredikat,
  type KelompokSetoran, type KomponenPenilaian, type PredikatKelancaran,
} from '../../lib/penilaianSetoran';

interface Props {
  komponen: KomponenPenilaian[];
  predikat: PredikatKelancaran[];
  /** Nama jenis setoran yang masuk kelompok murojaah (untuk keterangan), mis. ['Murojaah', 'Sabqi']. */
  jenisMurojaah?: string[];
  isAdmin: boolean;
  /** Jumlah jawaban isian kelancaran lama yang belum dihubungkan (0 = kartu tidak tampil). */
  isianLamaBelum?: number;
  kelompokAwal?: KelompokSetoran;
  onTambahKomponen?: (k: KelompokSetoran) => void;
  onUbahKomponen?: (k: KomponenPenilaian) => void;
  onArsipKomponen?: (k: KomponenPenilaian) => void;
  onTambahPredikat?: () => void;
  onUbahPredikat?: (p: PredikatKelancaran) => void;
  onHapusPredikat?: (p: PredikatKelancaran) => void;
  onPakaiTemplat?: (k: KelompokSetoran) => void;
  onSalinDari?: (k: KelompokSetoran) => void;
  onHubungkanIsianLama?: () => void;
  onPulihkanKomponen?: (k: KomponenPenilaian) => void;
  /** Isian lama yang sudah dihubungkan (nama & jumlah), bisa diubah atau dibatalkan. */
  isianTerhubung?: { nama: string; jumlah: number } | null;
  onBatalkanIsianLama?: () => void;
}

/** Di mana komponen diisi musammi'. */
const tempatIsi = (k: KomponenPenilaian) => (k.jenis === 'kesalahan' ? '' : k.diRekap === false ? 'Hanya mode harian' : 'Harian & rekap');

const keteranganKomponen = (k: KomponenPenilaian) => {
  if (k.jenis === 'kesalahan') return k.satuan === 'per_setoran' ? 'Dihitung per setoran' : 'Dihitung per halaman';
  if (k.jenis === 'kualitas') return k.skala?.length ? `Skala ${k.skala.map((s) => s.label).join(' · ')}` : 'Skala belum diatur';
  return '';
};

export const PenilaianSetoranPanel: React.FC<Props> = (p) => {
  const [kelompok, setKelompok] = useState<KelompokSetoran>(p.kelompokAwal || 'ziyadah');
  const komp = useMemo(() => p.komponen.filter((k) => k.kelompok === kelompok).sort((a, b) => a.urutan - b.urutan), [p.komponen, kelompok]);
  const aktif = komp.filter((k) => k.aktif);
  const diarsip = komp.filter((k) => !k.aktif);
  const kesalahan = aktif.filter((k) => k.jenis === 'kesalahan');
  const pred = useMemo(() => [...p.predikat].sort((a, b) => a.urutan - b.urutan), [p.predikat]);
  const rentang = useMemo(() => new Map(rentangPredikat(pred).map((r) => [r.nama, r])), [pred]);
  const [uji, setUji] = useState<Record<string, number>>({});
  const [halUji, setHalUji] = useState(1);
  const hasilUji = hitungPredikatKomponen(pred, aktif, uji, halUji);

  return (
    <div className="space-y-5">
      <p className="text-sm text-slate-600">
        Atur apa saja yang dinilai musammi' saat santri setor. Hitungan kesalahan dipakai untuk menentukan kelancaran,
        dan yang tampil di laporan hanya kelancarannya.
      </p>

      {/* Predikat */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="judul-bagian">Predikat kelancaran</h2>
            <p className="keterangan mt-0.5">Satu daftar untuk seluruh lembaga: ziyadah, murojaah, dan halaqah mode rekap.</p>
          </div>
          {p.isAdmin && <button type="button" className="btn btn-secondary btn-sm" onClick={() => p.onTambahPredikat?.()}><Plus /> Tambah predikat</button>}
        </div>
        <div className="overflow-x-auto">
          <table className="tabel tabel-kartu">
            <thead><tr><th>Predikat</th><th className="text-right">Nilai</th><th className="text-right">Rentang di laporan</th>{p.isAdmin && <th className="text-right"><span className="sr-only">Aksi</span></th>}</tr></thead>
            <tbody>
              {pred.map((x) => {
                const r = rentang.get(x.nama);
                return (
                  <tr key={x.id}>
                    <td className="sm:whitespace-nowrap"><span className="font-medium text-slate-900">{x.nama}</span>{x.ulang && <span className="keterangan ml-2">setoran diulang</span>}</td>
                    <td data-label="Nilai" className="text-right tabular-nums">{x.nilai}</td>
                    <td data-label="Rentang di laporan" className="text-right tabular-nums text-slate-600">{r ? (r.dari === 0 ? `di bawah ${r.sampai + 1}` : `${r.dari}–${r.sampai}`) : '–'}</td>
                    {p.isAdmin && <td data-label="Aksi" className="text-right"><MenuLainnya items={[
                          { label: 'Ubah', onClick: () => p.onUbahPredikat?.(x) },
                          ...(x.ulang ? [] : [{ label: 'Hapus', bahaya: true, onClick: () => p.onHapusPredikat?.(x) }]),
                        ]} /></td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="tabs" role="tablist" aria-label="Kelompok setoran">
        {(['ziyadah', 'murojaah'] as KelompokSetoran[]).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={kelompok === k} className={`tab ${kelompok === k ? 'tab-aktif' : ''}`} onClick={() => setKelompok(k)}>
            {k === 'ziyadah' ? 'Ziyadah' : 'Murojaah'}
          </button>
        ))}
      </div>
      {kelompok === 'murojaah' && p.jenisMurojaah && p.jenisMurojaah.length > 1 && (
        <p className="keterangan -mt-2">Berlaku untuk {p.jenisMurojaah.join(', ')}.</p>
      )}

      {/* Komponen */}
      <section className="card">
        <div className="card-header">
          <h2 className="judul-bagian">Komponen penilaian</h2>
          {p.isAdmin && (
            <div className="flex items-center gap-2">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => p.onTambahKomponen?.(kelompok)}><Plus /> Tambah komponen</button>
              <MenuLainnya items={[
                { label: 'Pakai templat', onClick: () => p.onPakaiTemplat?.(kelompok) },
                { label: `Salin dari ${kelompok === 'ziyadah' ? 'Murojaah' : 'Ziyadah'}`, onClick: () => p.onSalinDari?.(kelompok) },
              ]} />
            </div>
          )}
        </div>
        {aktif.length === 0 ? (
          <p className="card-body text-sm text-slate-500">Belum ada komponen. Tambahkan komponen atau pakai templat.</p>
        ) : (
          <div className="divide-y divide-slate-200">
            {aktif.map((k) => (
              <div key={k.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-900">{k.nama}</p>
                  <p className="keterangan mt-0.5">{[LABEL_JENIS[k.jenis], keteranganKomponen(k), tempatIsi(k)].filter(Boolean).join(' · ')}{k.dipakai ? ` · dipakai di ${k.dipakai.toLocaleString('id-ID')} setoran` : ''}</p>
                </div>
                {k.jenis === 'kesalahan' && <span className="badge badge-netral hidden sm:inline-flex">Menentukan predikat</span>}
                {p.isAdmin && (
                  <MenuLainnya items={[
                    { label: 'Ubah', onClick: () => p.onUbahKomponen?.(k) },
                    { label: k.dipakai ? 'Arsipkan' : 'Hapus', bahaya: true, onClick: () => p.onArsipKomponen?.(k) },
                  ]} />
                )}
              </div>
            ))}
          </div>
        )}
        {diarsip.length > 0 && (
          <div className="border-t border-slate-200 px-4 py-3 sm:px-5">
            <p className="text-xs text-slate-500">Diarsipkan. Data lamanya tetap tersimpan di setoran.</p>
            <ul className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600">
              {diarsip.map((k) => (
                <li key={k.id} className="inline-flex items-center gap-2">{k.nama}
                  {p.isAdmin && <button type="button" className="btn-tautan text-sm text-blue-700" onClick={() => p.onPulihkanKomponen?.(k)}>Pulihkan</button>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Batas */}
      {kesalahan.length > 0 && (
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="judul-bagian">Batas kesalahan {kelompok}</h2>
              <p className="keterangan mt-0.5">Predikat dipilih otomatis: baris pertama yang semua batasnya terpenuhi.</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="tabel tabel-kartu">
              <thead><tr><th>Predikat</th>{kesalahan.map((k) => <th key={k.id} className="text-right">Maks. {k.nama.toLowerCase()} <span className="font-normal text-slate-500">{k.satuan === 'per_setoran' ? '/setoran' : '/hal'}</span></th>)}{p.isAdmin && <th className="text-right"><span className="sr-only">Aksi</span></th>}</tr></thead>
              <tbody>
                {pred.map((x) => (
                  <tr key={x.id}>
                    <td className="font-medium text-slate-900 sm:whitespace-nowrap">{x.nama}</td>
                    {kesalahan.map((k) => (
                      <td key={k.id} data-label={`Maks. ${k.nama.toLowerCase()}`} className="text-right tabular-nums">
                        {x.ulang ? <span className="text-slate-500">selebihnya</span> : x.batas[k.id] === null || x.batas[k.id] === undefined ? '–' : x.batas[k.id]}
                      </td>
                    ))}
                    {p.isAdmin && <td data-label="Aksi" className="text-right">{!x.ulang && <MenuLainnya items={[{ label: 'Ubah', onClick: () => p.onUbahPredikat?.(x) }]} />}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Coba hitung */}
      {kesalahan.length > 0 && (
        <section className="card card-body space-y-3">
          <p className="text-sm font-medium text-slate-900">Coba hitung</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {kesalahan.map((k) => (
              <label key={k.id} className="block">
                <span className="field-label">{k.nama}</span>
                <input type="number" min={0} className="field" value={uji[k.id] ?? 0} onChange={(e) => setUji({ ...uji, [k.id]: Math.max(0, Number(e.target.value) || 0) })} />
              </label>
            ))}
            <label className="block">
              <span className="field-label">Halaman</span>
              <input type="number" min={1} step="any" className="field" value={halUji} onChange={(e) => setHalUji(Number(e.target.value) || 1)} />
            </label>
          </div>
          {hasilUji && (
            <p className="text-sm text-slate-600">
              Predikat: <span className={`badge ${hasilUji.ulang ? 'badge-merah' : 'badge-hijau'}`}>{hasilUji.nama}{hasilUji.ulang ? ' · diulang' : ''}</span>
              <span className="ml-2 tabular-nums">nilai {hasilUji.nilai}</span>
            </p>
          )}
        </section>
      )}

      {/* Data lama */}
      {p.isAdmin && !(p.isianLamaBelum || 0) && p.isianTerhubung && (
        <section className="card">
          <div className="baris-atur px-4 sm:px-5">
            <div>
              <p className="text-sm font-medium text-slate-900">Data kelancaran lama</p>
              <p className="keterangan mt-0.5">Dari isian Form Evaluasi buatan lembaga</p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-600">{p.isianTerhubung.jumlah.toLocaleString('id-ID')} jawaban "{p.isianTerhubung.nama}" sudah dihubungkan ke predikat.</p>
              <MenuLainnya items={[
                { label: 'Ubah', onClick: () => p.onHubungkanIsianLama?.() },
                { label: 'Batalkan', bahaya: true, onClick: () => p.onBatalkanIsianLama?.() },
              ]} />
            </div>
          </div>
        </section>
      )}
      {p.isAdmin && (p.isianLamaBelum || 0) > 0 && (
        <section className="card">
          <div className="baris-atur px-4 sm:px-5">
            <div>
              <p className="text-sm font-medium text-slate-900">Data kelancaran lama</p>
              <p className="keterangan mt-0.5">Dari isian Form Evaluasi buatan lembaga</p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-600">
                {p.isianLamaBelum!.toLocaleString('id-ID')} jawaban belum dihubungkan ke predikat. Laporan masih memakai isian lama sampai dihubungkan.
              </p>
              <button type="button" className="btn btn-secondary btn-sm" onClick={p.onHubungkanIsianLama}>Hubungkan isian lama</button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};

export default PenilaianSetoranPanel;
