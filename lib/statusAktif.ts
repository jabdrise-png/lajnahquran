/**
 * Tahap 2 · satu definisi "aktif" untuk santri dan halaqah.
 * Santri non-aktif dan halaqah non-aktif/arsip diperlakukan seperti terhapus (soft delete):
 * tidak tampil di daftar, pilihan, laporan, atau sesi mana pun. Datanya tetap ada untuk riwayat
 * dan hanya terlihat di halaman pengelolaan (Data Santri / Data Halaqah) lewat filter status.
 */

const STATUS_AKTIF = new Set(['active', 'aktif']);

/** Status santri aktif: kosong (bawaan), "active", atau "aktif". Selain itu (non-aktif, keluar, lulus, …) bukan aktif. */
export const statusSantriAktif = (status?: string | null): boolean =>
  !status || STATUS_AKTIF.has(String(status).trim().toLowerCase());

export const santriAktif = (s?: { status?: string | null } | null): boolean => Boolean(s) && statusSantriAktif(s?.status);

/** Halaqah aktif: tidak dinonaktifkan dan tidak diarsipkan. */
export const halaqahAktif = (h?: { is_active?: boolean | null; is_archived?: boolean | null } | null): boolean =>
  Boolean(h) && h?.is_active !== false && !h?.is_archived;

export const saringSantriAktif = <T extends { status?: string | null }>(list: T[] | null | undefined): T[] =>
  (list || []).filter((s) => santriAktif(s));

export const saringHalaqahAktif = <T extends { is_active?: boolean | null; is_archived?: boolean | null }>(list: T[] | null | undefined): T[] =>
  (list || []).filter((h) => halaqahAktif(h));
