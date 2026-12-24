/**
 * Paket 23 · aturan tabel seragam: urut A–Z bawaan, sortir per kolom, halaman 50 baris.
 * Fungsi murni; hook & komponen tampilannya ada di components/ui/TabelData.tsx.
 */
export type Arah = 'asc' | 'desc';
export interface Urut { kunci: string; arah: Arah }
export type Pengambil<T> = (baris: T) => unknown;

export const PER_HALAMAN = 50;

const kosong = (v: unknown) => v === null || v === undefined || v === '' || v === '-';

/** Bandingkan dua nilai: angka sebagai angka, teks secara alami (1A < 1B < 2A < 10A), kosong selalu di akhir. */
export function bandingkan(a: unknown, b: unknown): number {
  const ka = kosong(a), kb = kosong(b);
  if (ka || kb) return ka === kb ? 0 : ka ? 1 : -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return String(a).trim().localeCompare(String(b).trim(), 'id', { numeric: true, sensitivity: 'base' });
}

/**
 * Urutkan stabil menurut satu kolom; seri diputus dengan kolom cadangan (bawaan: nama A–Z).
 * Arah 'desc' membalik kolom utama saja; nilai kosong tetap di akhir.
 */
export function urutkan<T>(baris: T[], kolom: Record<string, Pengambil<T>>, urut: Urut | null, cadangan: string[] = ['nama']): T[] {
  const kunci = [urut?.kunci, ...cadangan].filter((k, i, xs): k is string => !!k && !!kolom[k] && xs.indexOf(k) === i);
  if (!kunci.length) return baris;
  return baris
    .map((b, i) => ({ b, i }))
    .sort((x, y) => {
      for (let n = 0; n < kunci.length; n++) {
        const ambil = kolom[kunci[n]];
        const va = ambil(x.b), vb = ambil(y.b);
        let c = bandingkan(va, vb);
        if (n === 0 && urut?.arah === 'desc' && !kosong(va) && !kosong(vb)) c = -c;
        if (c) return c;
      }
      return x.i - y.i;
    })
    .map((x) => x.b);
}

/** Klik judul kolom: A→Z, lalu Z→A, lalu kembali ke urutan bawaan. */
export function urutBerikut(sekarang: Urut | null, kunci: string, bawaan: Urut | null): Urut | null {
  if (!sekarang || sekarang.kunci !== kunci) return { kunci, arah: 'asc' };
  if (sekarang.arah === 'asc') return { kunci, arah: 'desc' };
  return bawaan;
}

export interface Halaman<T> { isi: T[]; halaman: number; jumlahHalaman: number; dari: number; sampai: number; total: number }

/** Potong baris untuk satu halaman (halaman dimulai dari 1; di luar batas dijepit). */
export function potongHalaman<T>(baris: T[], halaman: number, per = PER_HALAMAN): Halaman<T> {
  const total = baris.length;
  const jumlahHalaman = Math.max(1, Math.ceil(total / per));
  const h = Math.min(Math.max(1, Math.floor(halaman) || 1), jumlahHalaman);
  const mulai = (h - 1) * per;
  const isi = baris.slice(mulai, mulai + per);
  return { isi, halaman: h, jumlahHalaman, dari: total ? mulai + 1 : 0, sampai: mulai + isi.length, total };
}
