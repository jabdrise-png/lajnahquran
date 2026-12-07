/**
 * Penjaga perubahan yang belum disimpan (mis. isian Absensi musammi').
 * Halaman mendaftarkan jumlah perubahan + fungsi simpan; kerangka (MusammiShell) memeriksa
 * sebelum berpindah halaman dan menawarkan "Simpan lalu pindah / Buang / Tetap di sini".
 */
import { useEffect, useRef } from 'react';

export interface PerubahanTertunda {
  jumlah: number;
  /** Teks singkat, mis. "absensi Shubuh". */
  label: string;
  /** Simpan; kembalikan true bila berhasil. */
  simpan: () => Promise<boolean>;
}

let aktif: PerubahanTertunda | null = null;
let pengendali: ((lanjut: () => void) => void) | null = null;

export const bacaPerubahanTertunda = () => (aktif && aktif.jumlah > 0 ? aktif : null);
export const hapusPerubahanTertunda = () => {
  aktif = null;
};

/** Dipasang oleh kerangka halaman: menampilkan dialog sebelum pindah bila ada perubahan. */
export const pasangPengendaliPindah = (fn: ((lanjut: () => void) => void) | null) => {
  pengendali = fn;
};

/** Pindah halaman dengan aman: bila ada perubahan, minta keputusan pengguna dulu. */
export const mintaPindah = (lanjut: () => void) => {
  if (bacaPerubahanTertunda() && pengendali) pengendali(lanjut);
  else lanjut();
};

/** Daftarkan perubahan halaman ini selama komponen terpasang; juga memperingatkan saat tab ditutup. */
export function useDaftarPerubahan(jumlah: number, label: string, simpan: () => Promise<boolean>) {
  const simpanRef = useRef(simpan);
  simpanRef.current = simpan;
  useEffect(() => {
    aktif = jumlah > 0 ? { jumlah, label, simpan: () => simpanRef.current() } : null;
    if (jumlah <= 0) return undefined;
    const cegah = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', cegah);
    return () => window.removeEventListener('beforeunload', cegah);
  }, [jumlah, label]);
  useEffect(() => () => {
    aktif = null;
  }, []);
}

/**
 * Tinggi bilah aksi yang menempel di dasar layar (mis. Simpan absensi) sebagai variabel CSS
 * --tinggi-bilah-aksi, agar tombol chat mengambang diletakkan di atasnya.
 */
export function useBilahAksi(tampil: boolean, tinggiPx = 72) {
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--tinggi-bilah-aksi', tampil ? `${tinggiPx}px` : '0px');
    return () => root.style.removeProperty('--tinggi-bilah-aksi');
  }, [tampil, tinggiPx]);
}
