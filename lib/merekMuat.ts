/** Paket 26 · muat organizations.tampilkan_merek (cache per lembaga) dan hook React-nya.
 *  Paket 28 (U10) · ikut memuat organizations.nama_singkat untuk judul tab. */
import { useEffect, useState } from 'react';
import { supabase } from './supabaseClient';
import { aturMerekAktif } from './merek';

type InfoMerek = { merek: boolean; singkat: string };
const cache = new Map<string, InfoMerek>();
const BAWAAN: InfoMerek = { merek: true, singkat: '' };
const PERISTIWA = 'lq_merek_berubah';

async function muatInfo(orgId?: string | null): Promise<InfoMerek> {
  if (!orgId) { aturMerekAktif(true); return BAWAAN; }
  if (cache.has(orgId)) { const v = cache.get(orgId)!; aturMerekAktif(v.merek); return v; }
  try {
    const db = supabase as any;
    let { data, error } = await db.from('organizations').select('tampilkan_merek,nama_singkat').eq('id', orgId).maybeSingle();
    // Kolom nama_singkat belum ada (migrasi Paket 28 belum dijalankan) → coba tanpa kolom itu
    if (error) ({ data, error } = await db.from('organizations').select('tampilkan_merek').eq('id', orgId).maybeSingle());
    // Kolom belum ada atau galat lain → tampilkan merek
    const v: InfoMerek = error ? BAWAAN : { merek: data?.tampilkan_merek !== false, singkat: String(data?.nama_singkat || '').trim() };
    cache.set(orgId, v);
    aturMerekAktif(v.merek);
    return v;
  } catch {
    aturMerekAktif(true);
    return BAWAAN;
  }
}

export async function muatMerek(orgId?: string | null): Promise<boolean> {
  return (await muatInfo(orgId)).merek;
}

/** Dipanggil setelah admin menyimpan Data Lembaga: hapus cache lalu beri tahu semua hook. */
export function segarkanMerek(orgId?: string | null) {
  if (orgId) cache.delete(orgId); else cache.clear();
  try { window.dispatchEvent(new CustomEvent(PERISTIWA)); } catch { /* abaikan */ }
}

function useInfoMerek(orgId?: string | null): InfoMerek {
  const [v, setV] = useState<InfoMerek>(() => (orgId && cache.has(orgId) ? cache.get(orgId)! : BAWAAN));
  useEffect(() => {
    let batal = false;
    const muat = () => { muatInfo(orgId).then((x) => { if (!batal) setV(x); }); };
    muat();
    window.addEventListener(PERISTIWA, muat);
    return () => { batal = true; window.removeEventListener(PERISTIWA, muat); };
  }, [orgId]);
  return v;
}

export function useTampilkanMerek(orgId?: string | null): boolean {
  return useInfoMerek(orgId).merek;
}

/** Nama singkat lembaga untuk judul tab ('' bila belum diisi → pakai nama lembaga yang dipendekkan otomatis). */
export function useNamaSingkatLembaga(orgId?: string | null): string {
  return useInfoMerek(orgId).singkat;
}
