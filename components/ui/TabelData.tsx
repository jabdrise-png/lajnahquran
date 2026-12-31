/**
 * Paket 23 · sortir per kolom & halaman 50 baris, seragam untuk tabel-tabel penting.
 * Tampilannya mengikuti pola Data Santri (ikon urut kecil di judul kolom, bilah halaman di bawah tabel).
 *
 *   const t = useTabelData(baris, { kolom: { nama: (r) => r.nama, kelas: (r) => r.kelas } });
 *   <th><TombolUrut t={t} kunci="nama">Santri</TombolUrut></th>
 *   {t.isi.map(...)}            // baris halaman ini
 *   <BilahHalaman t={t} />
 */
import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { PER_HALAMAN, potongHalaman, urutBerikut, urutkan, type Pengambil, type Urut } from '../../lib/tabelData';

export interface OpsiTabel<T> {
  kolom: Record<string, Pengambil<T>>;
  /** Urutan bawaan; default nama A–Z bila ada kolom "nama". */
  awal?: Urut | null;
  /** Pemutus seri; default ['nama']. */
  cadangan?: string[];
  /** Baris per halaman; 0 = tanpa halaman. Default 50. */
  per?: number;
  /** Nilai yang bila berubah mengembalikan ke halaman 1 (filter/pencarian). Default: jumlah baris. */
  reset?: unknown[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function useTabelData<T = any>(baris: T[], opsi: OpsiTabel<NoInfer<T>>) {
  const bawaan = opsi.awal !== undefined ? opsi.awal : (opsi.kolom.nama ? { kunci: 'nama', arah: 'asc' as const } : null);
  const [urut, setUrut] = useState<Urut | null>(bawaan);
  const [halaman, setHalaman] = useState(1);
  const per = opsi.per ?? PER_HALAMAN;
  // Dihitung tiap render: pengambil kolom bisa memakai data lain (mis. nilai), jadi selalu terkini.
  const terurut: T[] = urutkan<T>(baris, opsi.kolom as Record<string, Pengambil<T>>, urut, opsi.cadangan);
  const kunciReset = JSON.stringify(opsi.reset ?? [baris.length]);
  useEffect(() => { setHalaman(1); }, [kunciReset]);
  const hal = per > 0 ? potongHalaman<T>(terurut, halaman, per) : { isi: terurut, halaman: 1, jumlahHalaman: 1, dari: terurut.length ? 1 : 0, sampai: terurut.length, total: terurut.length };
  return {
    ...hal, semua: terurut, per, urut,
    klik: (kunci: string) => { setUrut((u) => urutBerikut(u, kunci, bawaan)); setHalaman(1); },
    ke: (h: number) => setHalaman(Math.min(Math.max(1, h), hal.jumlahHalaman)),
    /** Nomor baris global (untuk kolom "No"). */
    nomor: (i: number) => (hal.halaman - 1) * (per > 0 ? per : 0) + i + 1,
  };
}
export type TabelData<T> = ReturnType<typeof useTabelData<T>>;

export const TombolUrut: React.FC<{ t: { urut: Urut | null; klik: (k: string) => void }; kunci: string; children: React.ReactNode; className?: string }> = ({ t, kunci, children, className = '' }) => {
  const aktif = t.urut?.kunci === kunci;
  const Ikon = !aktif ? ArrowUpDown : t.urut?.arah === 'desc' ? ArrowDown : ArrowUp;
  return (
    <button type="button" onClick={() => t.klik(kunci)}
      className={`group inline-flex items-center gap-1.5 hover:text-slate-900 ${className}`}
      aria-label={`Urutkan menurut ${typeof children === 'string' ? children : kunci}${aktif ? (t.urut?.arah === 'desc' ? ' (Z ke A)' : ' (A ke Z)') : ''}`}>
      {children}
      <Ikon size={12} className={aktif ? 'text-blue-500' : 'opacity-40 group-hover:opacity-100 transition-opacity'} />
    </button>
  );
};

/** Nomor halaman: 1 … 4 5 6 … 12 (HP: hanya halaman aktif). */
export const NomorHalaman: React.FC<{ halaman: number; jumlah: number; ke: (h: number) => void }> = ({ halaman, jumlah, ke }) => {
  const isi = Array.from({ length: jumlah }, (_, i) => i + 1).filter((n) => n === 1 || n === jumlah || Math.abs(n - halaman) <= 1);
  return (
    <nav className="flex items-center gap-1" aria-label="Halaman">
      <button type="button" onClick={() => ke(halaman - 1)} disabled={halaman <= 1} className="btn btn-ghost btn-sm !text-slate-900"><ChevronLeft /> Sebelumnya</button>
      {isi.map((n, i) => (
        <React.Fragment key={n}>
          {i > 0 && n - isi[i - 1] > 1 && <span className="hidden px-1.5 text-slate-500 sm:inline">…</span>}
          <button type="button" onClick={() => ke(n)} aria-current={n === halaman ? 'page' : undefined}
            className={`btn btn-sm !px-0 w-10 sm:w-8 tabular-nums ${n === halaman ? 'btn-secondary' : 'btn-ghost !text-slate-900 !hidden sm:!inline-flex'}`}>{n}</button>
        </React.Fragment>
      ))}
      <button type="button" onClick={() => ke(halaman + 1)} disabled={halaman >= jumlah} className="btn btn-ghost btn-sm !text-slate-900">Berikutnya <ChevronRight /></button>
    </nav>
  );
};

export const BilahHalaman: React.FC<{ t: { halaman: number; jumlahHalaman: number; dari: number; sampai: number; total: number; ke: (h: number) => void }; className?: string }> = ({ t, className = '' }) => {
  if (t.jumlahHalaman <= 1) return null;
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm text-slate-500 print:hidden ${className}`}>
      <span className="tabular-nums">Menampilkan {t.dari}–{t.sampai} dari {t.total}</span>
      <NomorHalaman halaman={t.halaman} jumlah={t.jumlahHalaman} ke={t.ke} />
    </div>
  );
};
