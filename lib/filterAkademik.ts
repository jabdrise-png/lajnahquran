/**
 * Tahap 3 · aturan filter seragam.
 *  - Halaman yang menampilkan data santri : Marhalah lalu Kelas.
 *  - Halaman yang menampilkan halaqah     : Marhalah dan Jenis halaqah.
 * Fungsi murni; komponen tampilannya ada di components/FilterAkademik.tsx.
 */
export interface FilterAkademik { marhalah: string; kelas: string; jenis: string }
export const FILTER_KOSONG: FilterAkademik = { marhalah: 'all', kelas: 'all', jenis: 'all' };

const unikUrut = (xs: (string | null | undefined)[]) =>
  Array.from(new Set(xs.map((x) => String(x ?? '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));

/** Kelas yang tersedia untuk marhalah terpilih (dari data santri). */
export const opsiKelas = (santri: { marhalah?: string | null; kelas?: string | null }[], marhalah: string) =>
  unikUrut(santri.filter((s) => marhalah === 'all' || s.marhalah === marhalah).map((s) => s.kelas).filter((k) => k !== '-'));

export const opsiJenisHalaqah = (halaqah: { jenis?: string | null; marhalah?: string | null }[], marhalah = 'all') =>
  unikUrut(halaqah.filter((h) => marhalah === 'all' || h.marhalah === marhalah).map((h) => h.jenis));

export const cocokSantri = (s: { marhalah?: string | null; kelas?: string | null }, f: FilterAkademik) =>
  (f.marhalah === 'all' || s.marhalah === f.marhalah) && (f.kelas === 'all' || s.kelas === f.kelas);

export const cocokHalaqah = (h: { marhalah?: string | null; jenis?: string | null }, f: FilterAkademik) =>
  (f.marhalah === 'all' || h.marhalah === f.marhalah) && (f.jenis === 'all' || String(h.jenis || '').trim().toLowerCase() === f.jenis.trim().toLowerCase());
