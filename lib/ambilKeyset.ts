/**
 * Ambil semua baris per 1.000 dengan KURSOR (keyset), bukan offset.
 * Offset makin lambat di halaman akhir (tiap halaman membaca ulang semua baris di depannya) sehingga tabel
 * absensi yang besar kena batas waktu 8 detik Supabase dan sisanya terbuang diam-diam. Dengan kursor tiap halaman
 * sama cepatnya. `buat(kursor)` harus mengurutkan (kolTanggal asc, id asc) dan memberi `.limit(1000)`.
 */
type Baris = Record<string, unknown>;
export type HasilHalaman = PromiseLike<{ data: Baris[] | null; error: unknown }>;

export async function ambilKeyset(
    buat: (kursor: Kursor | null) => HasilHalaman,
    kolTanggal: string,
    batasBaris = 500000,
): Promise<{ data: Baris[]; error: unknown }> {
    const semua: Baris[] = [];
    let kursor: Kursor | null = null;
    while (semua.length < batasBaris) {
        const { data, error } = await buat(kursor);
        if (error) return { data: semua, error };
        const baris: Baris[] = data || [];
        semua.push(...baris);
        if (baris.length < 1000) break;
        const akhir = baris[baris.length - 1];
        kursor = kursorBerikut(String(akhir[kolTanggal]).slice(0, 10), String(akhir.id), kolTanggal);
    }
    return { data: semua, error: null };
}

/**
 * Kursor: baris setelah (tanggal, id) pada urutan (tanggal asc, id asc). `tanggal` dipakai sebagai batas bawah
 * biasa (gte) supaya indeks (organisasi, tanggal) tetap dipakai; `filtro` menyaring sisanya pada hari yang sama.
 */
export interface Kursor { tanggal: string; filtro: string }
export const kursorBerikut = (tanggal: string, id: string | number, kolTanggal: string): Kursor => ({
    tanggal,
    filtro: `${kolTanggal}.gt.${tanggal},and(${kolTanggal}.eq.${tanggal},id.gt.${id})`,
});
