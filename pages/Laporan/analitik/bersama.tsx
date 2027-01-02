/**
 * Analitik & Laporan · bagian bersama: data dari rpc_analitik_absensi (dihitung di server),
 * warna status, kartu, legenda, dan format angka.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import { tampilkanError } from '../../../lib/pesanError';

export interface StatusAgr { kode: string; nama: string; urut: number; hadir: boolean; n: number; n_lalu: number }
export interface DataAnalitik {
  mulai: string; selesai: string; mulai_lalu: string; selesai_lalu: string;
  status: StatusAgr[];
  harian: { i: number; tgl: string; total: number; hadir: number }[];
  harian_lalu: { i: number; total: number; hadir: number }[];
  peta: { dow: number; slot: string; total: number; hadir: number }[];
  kelas: { marhalah: string; kelas: string; status: Record<string, number>; total: number; hadir: number; total_lalu: number; hadir_lalu: number; santri: number; wali: string | null }[];
  sesi: { slot: string; nama: string; urut: number; status: Record<string, number>; total: number; hadir: number; total_lalu: number; hadir_lalu: number }[];
  sesi_pekan: { pekan: string; slot: string; total: number; hadir: number }[];
  kelengkapan: { diharapkan: number; tercatat: number; belum: { halaqah: string; tgl: string; slot: string }[] };
  perhatian: { santri_id: number; nama: string; marhalah: string; kelas: string; halaqah: string | null; total: number; hadir: number; persen: number; beruntun: number; alpa_tgl: string | null; alpa_slot: string | null }[];
}

export interface FilterAnalitik { mulai: string; selesai: string; marhalah: string; kelas: string; slot: string; jenis: string }

export async function rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await (supabase as unknown as { rpc: (f: string, a: Record<string, unknown>) => Promise<{ data: T; error: unknown }> }).rpc(fn, args);
  if (error) throw error;
  return data;
}

export function useAnalitik(f: FilterAnalitik) {
  const [data, setData] = useState<DataAnalitik | null>(null);
  const [memuat, setMemuat] = useState(true);
  // Paket 40: gagal memuat ditampilkan di halaman (bukan halaman kosong); jawaban saringan lama diabaikan
  const [gagal, setGagal] = useState(false);
  const urutan = useRef(0);
  const muat = useCallback(async () => {
    const ini = ++urutan.current;
    setMemuat(true); setGagal(false);
    try {
      const hasil = await rpc<DataAnalitik>('rpc_analitik_absensi', {
        p_mulai: f.mulai, p_selesai: f.selesai, p_marhalah: f.marhalah || null, p_kelas: f.kelas || null, p_slot: f.slot || null, p_jenis: f.jenis || null,
      });
      if (ini === urutan.current) setData(hasil);
    } catch (e) {
      if (ini !== urutan.current) return;
      setData(null); setGagal(true);
      tampilkanError(e, 'Gagal memuat analitik absensi');
    } finally {
      if (ini === urutan.current) setMemuat(false);
    }
  }, [f.mulai, f.selesai, f.marhalah, f.kelas, f.slot, f.jenis]);
  useEffect(() => { muat(); }, [muat]);
  return { data, memuat, gagal, muat };
}

/** Warna status (Terlambat ungu agar tidak mirip Sakit). Teks tetap memakai warna teks biasa. */
const WARNA: Record<string, string> = { hadir: '#10b981', terlambat: '#8b5cf6', sakit: '#f59e0b', izin: '#3b82f6', alpa: '#ef4444' };
export const warnaStatus = (kode: string) => WARNA[kode.toLowerCase()] || '#a1a1a1';
export const WARNA_SESI = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#6a4ce2'];
export const AXIS = { fontSize: 11, fill: '#737373' };

export const tglLokal = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const geserHari = (tgl: string, n: number) => {
  const d = new Date(`${tgl}T12:00:00`);
  d.setDate(d.getDate() + n);
  return tglLokal(d);
};
export const tglPendek = (v?: string | null) =>
  v ? new Date(`${v.slice(0, 10)}T12:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }) : '';
export const tglPanjang = (v?: string | null) =>
  v ? new Date(`${v.slice(0, 10)}T12:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
export const persen = (a: number, b: number) => (b > 0 ? Math.round((1000 * a) / b) / 10 : 0);
export const fPersen = (v: number) => `${v.toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`;
export const fAngka = (v: number) => v.toLocaleString('id-ID');
/** "▲ 1,8 poin" / "▼ 0,4 poin" / "sama" */
export const fSelisih = (v: number | null) =>
  v === null ? '' : v === 0 ? 'sama' : `${v > 0 ? '▲' : '▼'} ${Math.abs(v).toLocaleString('id-ID', { maximumFractionDigits: 1 })} poin`;

export const Kartu: React.FC<{ judul: string; ket?: React.ReactNode; aksi?: React.ReactNode; children: React.ReactNode; className?: string; tanpaPadding?: boolean }> = ({ judul, ket, aksi, children, className = '', tanpaPadding }) => (
  <section className={`card ${className}`}>
    <div className="card-header">
      <div className="min-w-0">
        <h2 className="judul-bagian">{judul}</h2>
        {ket && <p className="keterangan mt-0.5">{ket}</p>}
      </div>
      {aksi}
    </div>
    <div className={tanpaPadding ? '' : 'p-4 sm:p-5'}>{children}</div>
  </section>
);

export const Legenda: React.FC<{ item: { k: string; c: string; dash?: boolean }[] }> = ({ item }) => (
  <div className="flex flex-wrap gap-x-4 gap-y-1.5">
    {item.map((x) => (
      <span key={x.k} className="inline-flex items-center gap-1.5 text-xs text-slate-600">
        {x.dash
          ? <i className="w-3.5 border-t-2 border-dashed" style={{ borderColor: x.c }} />
          : <i className="h-2.5 w-2.5 rounded-sm" style={{ background: x.c }} />}
        {x.k}
      </span>
    ))}
  </div>
);

/** Batang komposisi tipis, celah 2px antar-segmen. */
export const BatangKomposisi: React.FC<{ bagian: { kode: string; n: number }[]; tinggi?: string }> = ({ bagian, tinggi = 'h-3' }) => {
  const total = bagian.reduce((a, b) => a + b.n, 0) || 1;
  return (
    <div className={`flex ${tinggi} w-full gap-[2px] overflow-hidden rounded-full bg-slate-100`}>
      {bagian.filter((b) => b.n > 0).map((b) => (
        <i key={b.kode} title={`${b.kode}: ${b.n}`} style={{ width: `${(100 * b.n) / total}%`, background: warnaStatus(b.kode) }} />
      ))}
    </div>
  );
};
