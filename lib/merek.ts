/**
 * Paket 26 · merek Lajnah Quran di dalam aplikasi: baris kecil di sidebar, judul tab, kaki cetakan.
 * organizations.tampilkan_merek (bawaan true) bisa dimatikan pengelola platform per lembaga (white-label).
 * Nilai disimpan di memori modul agar pembuat PDF (bukan komponen React) ikut membacanya.
 * Modul ini murni (tanpa supabase) agar aman diimpor pembuat PDF & pengujian; pemuatan ada di lib/merekMuat.
 */

export const NAMA_PRODUK = 'Lajnah Quran';
export const SITUS_PRODUK = 'lajnahquran.web.id';
export const LOGO_PRODUK = '/logo-lajnah.png';

let aktifSaatIni = true;

/** Diisi oleh lib/merekMuat saat data lembaga dimuat. */
export const aturMerekAktif = (v: boolean) => { aktifSaatIni = v; };

/** Apakah merek ditampilkan untuk lembaga yang sedang dibuka (dipakai pembuat PDF/cetak). */
export const merekAktif = () => aktifSaatIni;

/** Teks kaki cetakan, kosong bila merek dimatikan. */
export const teksKakiMerek = (): string => (aktifSaatIni ? `Dicetak dari ${NAMA_PRODUK} · ${SITUS_PRODUK}` : '');

/** Gabungkan teks kaki yang sudah ada dengan merek: "Kelas 1A - dicetak 24 Des 2026 · Dicetak dari Lajnah Quran · lajnahquran.web.id". */
export const denganMerek = (teks: string): string => {
  const m = teksKakiMerek();
  return m ? (teks ? `${teks} · ${m}` : m) : teks;
};

/** "PONDOK PESANTREN AL FARUQ AS SALAFY KALIBAGOR" → "PP Al Faruq As Salafy Kalibagor" (untuk judul tab). */
export function namaPendekLembaga(nama?: string | null): string {
  let t = String(nama || '').trim().replace(/\s+/g, ' ');
  if (!t) return '';
  if (t === t.toUpperCase()) t = t.toLowerCase().replace(/(^|[\s'(-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
  return t.replace(/^pondok pesantren\s+/i, 'PP ');
}

/** Judul tab: "Absensi · PP Al Faruq Kalibagor — Lajnah Quran" (tanpa merek bila dimatikan). */
export function judulTab(halaman?: string, lembaga?: string | null, merek = true): string {
  const bagian = [halaman, namaPendekLembaga(lembaga)].filter(Boolean).join(' · ');
  if (!merek) return bagian || 'Aplikasi Tahfidz';
  return bagian ? `${bagian} — ${NAMA_PRODUK}` : NAMA_PRODUK;
}
