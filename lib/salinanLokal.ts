/**
 * Salinan isian di perangkat (localStorage) agar ketikan tidak hilang bila halaman tertutup,
 * di-refresh, atau HP mati sebelum disimpan. Hanya di perangkat ini; dihapus setelah tersimpan ke server.
 * Semua akses dibungkus try/catch: penyimpanan bisa penuh atau dimatikan browser.
 */
export interface Salinan<T> {
  /** Waktu salinan dibuat (ms) */
  at: number;
  /** Penanda versi data server saat mulai mengedit; salinan tidak dipakai bila server sudah berubah */
  stempel: string;
  isi: T;
}

const AWALAN = 'lq:salinan:';
/** Salinan lebih tua dari 14 hari dibuang */
const UMUR_MAKS = 14 * 86400000;

export function bacaSalinan<T>(kunci: string): Salinan<T> | null {
  try {
    const mentah = localStorage.getItem(AWALAN + kunci);
    if (!mentah) return null;
    const s = JSON.parse(mentah) as Salinan<T>;
    if (!s || typeof s.at !== 'number' || Date.now() - s.at > UMUR_MAKS) {
      localStorage.removeItem(AWALAN + kunci);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

export function simpanSalinan<T>(kunci: string, stempel: string, isi: T): void {
  try {
    localStorage.setItem(AWALAN + kunci, JSON.stringify({ at: Date.now(), stempel, isi } satisfies Salinan<T>));
  } catch {
    /* penyimpanan penuh atau dimatikan: abaikan */
  }
}

export function hapusSalinan(kunci: string): void {
  try { localStorage.removeItem(AWALAN + kunci); } catch { /* abaikan */ }
}

export const waktuSalinan = (at: number) =>
  new Date(at).toLocaleString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
