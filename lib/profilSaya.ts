/**
 * Paket 11 · data profil pengguna yang sedang masuk (rpc_profil_saya), dimuat sekali per sesi lalu disimpan di memori.
 */
import { useEffect, useState } from 'react';

export type Sapaan = '' | 'Ustadz' | 'Ustadzah';
export interface ProfilSaya {
  id: string; nama: string; sapaan: Sapaan | null; no_hp: string | null; email: string | null;
  peran: { peran: string; lembaga: string | null }[];
}

let cache: Promise<ProfilSaya | null> | null = null;
const pendengar = new Set<(p: ProfilSaya | null) => void>();

export function muatProfilSaya(paksa = false): Promise<ProfilSaya | null> {
  if (!cache || paksa) {
    cache = (async () => {
      const { supabase } = await import('./supabaseClient');
      const { data, error } = await supabase.rpc('rpc_profil_saya' as never);
      if (error || !data) return null;
      // '-' di database = "Tanpa sapaan"; null = belum memilih.
      const d = data as unknown as Omit<ProfilSaya, 'sapaan'> & { sapaan: string | null };
      return { ...d, sapaan: d.sapaan === '-' ? '' : (d.sapaan as Sapaan | null) ?? null };
    })().catch(() => null);
    cache.then((p) => pendengar.forEach((f) => f(p)));
  }
  return cache;
}

export function bersihkanProfilSaya() { cache = null; }

export function useProfilSaya(): ProfilSaya | null {
  const [p, setP] = useState<ProfilSaya | null>(null);
  useEffect(() => {
    let hidup = true;
    void muatProfilSaya().then((x) => { if (hidup) setP(x); });
    const f = (x: ProfilSaya | null) => { if (hidup) setP(x); };
    pendengar.add(f);
    return () => { hidup = false; pendengar.delete(f); };
  }, []);
  return p;
}

/** Nama dengan sapaan pilihan pengguna, mis. "Ustadz Jundi Abdullah". */
export function namaDenganSapaan(nama: string, sapaan: Sapaan | null | undefined): string {
  const bersih = nama.replace(/^(ustadzah|ustazah|ustadz|ustaz|ust\.?(?:ah)?)\s+/i, '').trim();
  return sapaan ? `${sapaan} ${bersih}` : bersih;
}

/** Perkiraan nama perangkat dari user agent (untuk bagian "Perangkat & sesi"). */
export function namaPerangkat(ua: string = typeof navigator !== 'undefined' ? navigator.userAgent : ''): string {
  const peramban = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
    : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Peramban';
  const sistem = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'perangkat ini';
  return `${peramban} di ${sistem}`;
}

/** Kekuatan kata sandi sederhana 0–4. */
export function kekuatanSandi(s: string): number {
  if (s.length < 8) return s ? 1 : 0;
  let n = 1;
  if (s.length >= 12) n++;
  if (/[a-z]/.test(s) && /[A-Z]/.test(s)) n++;
  if (/\d/.test(s) && /[^A-Za-z0-9]/.test(s)) n++;
  return Math.min(4, n);
}
