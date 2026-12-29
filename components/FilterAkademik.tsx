/**
 * Tahap 3 · kontrol filter seragam (dipakai di dalam .grid-filter).
 *  mode 'santri'  : Marhalah, Kelas
 *  mode 'halaqah' : Marhalah, Jenis halaqah
 *  mode 'keduanya': Marhalah, Kelas, Jenis halaqah
 * Opsi marhalah dari referensi lembaga; kelas dari data santri; jenis dari referensi jenis halaqah tahun ajaran terpilih.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { useSupabaseData } from '../hooks/useSupabaseData';
import { FILTER_KOSONG, cocokHalaqah, cocokSantri, opsiJenisHalaqah, opsiKelas, type FilterAkademik } from '../lib/filterAkademik';

export type ModeFilter = 'santri' | 'halaqah' | 'keduanya';

export function useFilterAkademik(mode: ModeFilter, daftarSantri?: { marhalah?: string | null; kelas?: string | null }[]) {
  const { masterMarhalahs, santri, globalJenisHalaqah, halaqah } = useSupabaseData();
  const [filter, setFilter] = useState<FilterAkademik>(FILTER_KOSONG);
  const sumberSantri = daftarSantri || santri || [];
  const marhalahOpsi: string[] = useMemo(() => (masterMarhalahs || []).map((m) => m.nama), [masterMarhalahs]);
  const kelasOpsi = useMemo(() => opsiKelas(sumberSantri, filter.marhalah), [sumberSantri, filter.marhalah]);
  const jenisOpsi = useMemo(() => {
    const ref: string[] = (globalJenisHalaqah || []).map(String);
    return ref.length ? ref : opsiJenisHalaqah(halaqah || [], filter.marhalah);
  }, [globalJenisHalaqah, halaqah, filter.marhalah]);

  const setMarhalah = useCallback((marhalah: string) => setFilter((f) => ({ ...f, marhalah, kelas: 'all' })), []);
  const setKelas = useCallback((kelas: string) => setFilter((f) => ({ ...f, kelas })), []);
  const setJenis = useCallback((jenis: string) => setFilter((f) => ({ ...f, jenis })), []);

  // Paket 32: tiap kontrol juga tersedia terpisah (mis. Jenis halaqah dipindah ke "Filter lain")
  const bagian = {
    marhalah: (
      <label className="kontrol-label"><span>Marhalah</span>
        <select className="kontrol-dalam" value={filter.marhalah} onChange={(e) => setMarhalah(e.target.value)}>
          <option value="all">Semua</option>
          {marhalahOpsi.map((m) => <option key={m} value={m}>{m}</option>)}
        </select></label>
    ),
    kelas: (
      <label className="kontrol-label"><span>Kelas</span>
        <select className="kontrol-dalam" value={filter.kelas} onChange={(e) => setKelas(e.target.value)}>
          <option value="all">Semua</option>
          {kelasOpsi.map((k) => <option key={k} value={k}>{k}</option>)}
        </select></label>
    ),
    jenis: (
      <label className="kontrol-label"><span>Jenis halaqah</span>
        <select className="kontrol-dalam" value={filter.jenis} onChange={(e) => setJenis(e.target.value)}>
          <option value="all">Semua</option>
          {jenisOpsi.map((j) => <option key={j} value={j}>{j}</option>)}
        </select></label>
    ),
  };
  const kontrol = (
    <>
      {bagian.marhalah}
      {mode !== 'halaqah' && bagian.kelas}
      {mode !== 'santri' && bagian.jenis}
    </>
  );

  return {
    filter, kontrol, bagian, setMarhalah, setKelas, setJenis,
    cocokSantri: (s: { marhalah?: string | null; kelas?: string | null }) => cocokSantri(s, filter),
    cocokHalaqah: (h: { marhalah?: string | null; jenis?: string | null }) => cocokHalaqah(h, filter),
  };
}
