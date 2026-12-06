/**
 * Tahap 1 · satu sumber kebenaran untuk waktu & jenis halaqah.
 * Semua halaman membaca daftar waktu dan jenis dari tabel referensi lembaga
 * (Pengaturan → Referensi Lembaga), bukan dari nilai yang ditulis di kode.
 */
import type { HalaqahTypeRef, SessionSlotRef } from './v2Adapter';

const urut = <T extends { sort_order?: number }>(a: T, b: T) => (a.sort_order ?? 100) - (b.sort_order ?? 100);

/** Kode waktu aktif sesuai urutan di Pengaturan. */
export function daftarWaktu(slots: SessionSlotRef[]): string[] {
  return [...slots].filter((s) => s.is_active).sort(urut).map((s) => s.code);
}

/** Pilihan waktu {value: kode, label: nama} — aktif, lalu waktu lain yang masih dipakai data (riwayat). */
export function opsiWaktuReferensi(slots: SessionSlotRef[], dipakai: string[] = []): { value: string; label: string }[] {
  const hasil = daftarWaktu(slots).map((c) => ({ value: c, label: namaWaktu(slots, c) }));
  const ada = new Set(hasil.map((x) => x.value));
  dipakai.forEach((w) => {
    const c = String(w || '').trim();
    if (c && !ada.has(c)) { ada.add(c); hasil.push({ value: c, label: namaWaktu(slots, c) }); }
  });
  return hasil;
}

/** Nama tampilan waktu (nama bisa diubah Admin; kode tetap). */
export function namaWaktu(slots: SessionSlotRef[], kode: string): string {
  return slots.find((s) => s.code === kode)?.name || kode;
}

/** Nama jenis halaqah aktif sesuai urutan di Pengaturan. */
export function daftarJenis(types: HalaqahTypeRef[]): string[] {
  return [...types].filter((t) => t.is_active).sort(urut).map((t) => t.name);
}

const rapikan = (s: unknown) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

/** Dua jenis sama bila ID-nya sama; tanpa ID, bandingkan nama tanpa membedakan huruf besar/kecil. */
export function samaJenis(
  a: { jenis?: string | null; jenis_id?: string | null } | string | null | undefined,
  b: { jenis?: string | null; jenis_id?: string | null } | string | null | undefined
): boolean {
  const ida = typeof a === 'object' && a ? a.jenis_id : null;
  const idb = typeof b === 'object' && b ? b.jenis_id : null;
  if (ida && idb) return ida === idb;
  const na = typeof a === 'object' && a ? a.jenis : a;
  const nb = typeof b === 'object' && b ? b.jenis : b;
  return rapikan(na) !== '' && rapikan(na) === rapikan(nb);
}

/**
 * Kunci pengelompokan jenis halaqah untuk deteksi bentrok: nama jenis yang dirapikan (kolom halaqah.jenis
 * selalu disamakan dengan referensinya oleh database). Sama dengan rpc_jadwal_bentrok.
 */
export function kunciJenisHalaqah(h: { jenis?: string | null } | null | undefined): string {
  return rapikan(h?.jenis);
}

/**
 * Kode waktu yang disebut dalam teks bebas (mis. kolom "Waktu" pada file impor: "Shubuh, Isya").
 * Dicocokkan dengan kode atau nama waktu di Pengaturan, tanpa membedakan huruf besar/kecil.
 */
export function waktuDariTeks(slots: SessionSlotRef[], teks: string): string[] {
  const bagian = String(teks || '').split(/[,;/|]+/).map(rapikan).filter(Boolean);
  const hasil: string[] = [];
  bagian.forEach((b) => {
    const s = slots.find((x) => rapikan(x.code) === b || rapikan(x.name) === b)
      || slots.find((x) => b.includes(rapikan(x.name)) || b.includes(rapikan(x.code)));
    const kode = s ? s.code : String(teks || '').split(/[,;/|]+/).map((x) => x.trim()).find((x) => rapikan(x) === b) || '';
    if (kode && !hasil.includes(kode)) hasil.push(kode);
  });
  return hasil;
}
