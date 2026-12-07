
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Database } from '../types/database.types';

// User-provided Supabase URL and Anon Key
export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
export const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

console.log('Supabase URL configured as:', supabaseUrl ? supabaseUrl : 'EMPTY');

if (!supabaseUrl || !supabaseAnonKey) {
    // This check is kept for robustness, although the values are hardcoded now.
    throw new Error("Supabase URL and Anon Key must be provided.");
}

// "Tetap masuk di perangkat ini": sesi disimpan di localStorage (bertahan) atau
// sessionStorage (hilang saat browser/tab ditutup). Bawaan: tetap masuk.
const KUNCI_INGAT = 'lq:tetapMasuk';
const aman = <T,>(f: () => T, cadangan: T): T => { try { return f(); } catch { return cadangan; } };
export const tetapMasuk = (): boolean => aman(() => localStorage.getItem(KUNCI_INGAT) !== '0', true);
export const aturTetapMasuk = (ya: boolean) => aman(() => localStorage.setItem(KUNCI_INGAT, ya ? '1' : '0'), undefined);

const penyimpananSesi = {
  getItem: (k: string) => aman(() => localStorage.getItem(k) ?? sessionStorage.getItem(k), null),
  setItem: (k: string, v: string) => aman(() => {
    if (tetapMasuk()) { localStorage.setItem(k, v); sessionStorage.removeItem(k); }
    else { sessionStorage.setItem(k, v); localStorage.removeItem(k); }
  }, undefined),
  removeItem: (k: string) => aman(() => { localStorage.removeItem(k); sessionStorage.removeItem(k); }, undefined),
};

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: { storage: penyimpananSesi, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
}) as SupabaseClient<Database> & { auth: any };
