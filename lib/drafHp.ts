/**
 * Paket 30 (A1) · draf isian yang belum disimpan, disimpan di HP (localStorage) dan dipulihkan saat halaman
 * dibuka lagi — mis. browser HP menutup tab di latar belakang sebelum musammi' menekan Simpan.
 *   - satu draf per kunci (halaqah × tanggal × waktu, atau santri × tanggal × waktu × jenis)
 *   - draf lebih dari 24 jam diabaikan; draf dihapus saat isian kosong lagi (mis. sesudah tersimpan)
 *   - semua akses localStorage dibungkus try/catch (mode privat / penyimpanan penuh tidak boleh merusak halaman)
 */
import { useEffect, useRef } from 'react';
import { NotificationStore } from './NotificationStore';

const AWALAN = 'lq-draf:';
const UMUR_MAKS = 24 * 60 * 60 * 1000;

export function bacaDraf<T>(kunci: string): T | null {
  try {
    const mentah = localStorage.getItem(AWALAN + kunci);
    if (!mentah) return null;
    const { t, d } = JSON.parse(mentah) as { t: number; d: T };
    if (!t || Date.now() - t > UMUR_MAKS) { localStorage.removeItem(AWALAN + kunci); return null; }
    return d;
  } catch { return null; }
}

export function tulisDraf(kunci: string, data: unknown | null) {
  try {
    if (data === null) localStorage.removeItem(AWALAN + kunci);
    else localStorage.setItem(AWALAN + kunci, JSON.stringify({ t: Date.now(), d: data }));
  } catch { /* penyimpanan HP tidak tersedia: abaikan */ }
}

/** Bersihkan draf kedaluwarsa (dipanggil sesekali). */
export function sapuDrafLama() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(AWALAN)) bacaDraf(k.slice(AWALAN.length));
    }
  } catch { /* abaikan */ }
}

/**
 * Draf objek sederhana (Record) yang "kosong" = tidak ada isian.
 * Pakai SESUDAH efek yang mengosongkan draf saat kunci berganti, agar pemulihan menang.
 */
export function useDrafHp<T extends Record<string, unknown>>(
  kunci: string | null,
  draf: T,
  pulihkan: (d: T) => void,
  opsi: { kosong?: (d: T) => boolean; pesan?: string } = {},
) {
  const kosong = opsi.kosong ?? ((d: T) => Object.values(d).every((v) => v === undefined || v === null || v === ''));
  const kunciDipulihkan = useRef<string | null>(null);
  const kunciTerakhir = useRef<string | null>(null);

  // pulihkan sekali per kunci
  useEffect(() => {
    if (!kunci || kunciDipulihkan.current === kunci) return;
    kunciDipulihkan.current = kunci;
    const d = bacaDraf<T>(kunci);
    if (d && !kosong(d)) {
      pulihkan(d);
      NotificationStore.addNotification(opsi.pesan || 'Isian yang belum tersimpan dipulihkan. Periksa lalu tekan Simpan.', 'info');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kunci]);

  // simpan setiap berubah (sesudah pemulihan untuk kunci ini)
  useEffect(() => {
    // render pertama sesudah kunci berganti masih membawa draf kunci lama → jangan ditulis ke kunci baru
    if (kunciTerakhir.current !== kunci) { kunciTerakhir.current = kunci; return; }
    if (!kunci || kunciDipulihkan.current !== kunci) return;
    tulisDraf(kunci, kosong(draf) ? null : draf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kunci, draf]);
}
