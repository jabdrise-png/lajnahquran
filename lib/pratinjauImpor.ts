/**
 * Paket 10 · model bersama pratinjau impor.
 * Halaman membaca file, memeriksa setiap baris (tanpa menulis ke database), lalu menampilkan
 * <PratinjauImpor>. Hanya baris yang valid yang disimpan; galat ditampilkan per baris.
 */

export type StatusImpor = 'baru' | 'perbarui' | 'galat';

export interface BarisImpor<T = unknown> {
  /** Nomor baris di file (judul = baris 1). */
  no: number;
  status: StatusImpor;
  /** Nilai yang ditampilkan di tabel pratinjau, kunci = nama kolom. */
  tampil: Record<string, string>;
  /** Alasan galat, atau catatan untuk baris yang tetap diimpor. */
  pesan: string[];
  /** Data siap simpan (hanya untuk baris yang tidak galat). */
  data?: T;
}

export interface HasilSimpanBaris {
  no: number;
  ok: boolean;
  pesan?: string;
}

export const LABEL_STATUS_IMPOR: Record<StatusImpor, string> = {
  baru: 'Baru',
  perbarui: 'Diperbarui',
  galat: 'Galat',
};

/** Tandai baris yang kuncinya muncul lebih dari sekali di file (mis. NIS ganda). */
export function tandaiGanda<T>(baris: BarisImpor<T>[], kunci: (b: BarisImpor<T>) => string | null | undefined, label: string): BarisImpor<T>[] {
  const hitung = new Map<string, number[]>();
  baris.forEach((b) => {
    const k = (kunci(b) || '').trim().toLowerCase();
    if (!k) return;
    hitung.set(k, [...(hitung.get(k) || []), b.no]);
  });
  return baris.map((b) => {
    const k = (kunci(b) || '').trim().toLowerCase();
    const nomor = k ? hitung.get(k) || [] : [];
    if (nomor.length < 2) return b;
    const lain = nomor.filter((n) => n !== b.no).join(', ');
    return { ...b, status: 'galat', data: undefined, pesan: [...b.pesan, `${label} sama dengan baris ${lain}`] };
  });
}

export function ringkasImpor(baris: BarisImpor[]) {
  return {
    total: baris.length,
    baru: baris.filter((b) => b.status === 'baru').length,
    perbarui: baris.filter((b) => b.status === 'perbarui').length,
    galat: baris.filter((b) => b.status === 'galat').length,
  };
}

/** Jalankan penyimpanan per kelompok kecil agar tidak membebani server; laporkan kemajuan. */
export async function simpanBertahap<T>(
  item: T[],
  simpan: (x: T) => Promise<HasilSimpanBaris>,
  lapor?: (selesai: number) => void,
  ukuran = 5,
): Promise<HasilSimpanBaris[]> {
  const hasil: HasilSimpanBaris[] = [];
  for (let i = 0; i < item.length; i += ukuran) {
    const potong = await Promise.all(item.slice(i, i + ukuran).map(simpan));
    hasil.push(...potong);
    lapor?.(hasil.length);
  }
  return hasil;
}

/** Bungkus satu operasi simpan menjadi HasilSimpanBaris (galat diterjemahkan oleh pemanggil). */
export async function cobaSimpan(no: number, fn: () => Promise<unknown>, ramahkan: (e: unknown) => string): Promise<HasilSimpanBaris> {
  try {
    await fn();
    return { no, ok: true };
  } catch (e) {
    return { no, ok: false, pesan: ramahkan(e) };
  }
}
