/** Paket 26 · muat organizations.tampilkan_merek (cache per lembaga) dan hook React-nya. */
import { useEffect, useState } from 'react';
import { supabase } from './supabaseClient';
import { aturMerekAktif } from './merek';

const cache = new Map<string, boolean>();

export async function muatMerek(orgId?: string | null): Promise<boolean> {
  if (!orgId) { aturMerekAktif(true); return true; }
  if (cache.has(orgId)) { const v = cache.get(orgId)!; aturMerekAktif(v); return v; }
  try {
    const { data, error } = await (supabase as any).from('organizations').select('tampilkan_merek').eq('id', orgId).maybeSingle();
    // Kolom belum ada (migrasi belum dijalankan) atau galat lain → tampilkan merek
    const v = error ? true : data?.tampilkan_merek !== false;
    cache.set(orgId, v);
    aturMerekAktif(v);
    return v;
  } catch {
    aturMerekAktif(true);
    return true;
  }
}

export function useTampilkanMerek(orgId?: string | null): boolean {
  const [v, setV] = useState<boolean>(() => (orgId && cache.has(orgId) ? cache.get(orgId)! : true));
  useEffect(() => {
    let batal = false;
    muatMerek(orgId).then((x) => { if (!batal) setV(x); });
    return () => { batal = true; };
  }, [orgId]);
  return v;
}
