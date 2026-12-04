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

import type { AttendanceRecord, Waktu, Peran, AttendanceStatus } from '../types';
import { Marhalah } from '../types';
import type { SetoranRow } from './v2Adapter';

/** Nama/marhalah/kelas untuk baris absensi bentuk lama dengan indeks Map O(1). */
export function beriNamaAbsensi(
    rows: any[],
    k: { santriAktif: any[]; semuaSantri: any[]; musammiList: any[]; musammiData: any[] }
): AttendanceRecord[] {
    const petaSantri = new Map<string, { id: number | string; nama?: string; marhalah?: string; kelas?: string }>();
    for (const p of k.semuaSantri || []) {
        if (p && p.id != null) petaSantri.set(String(p.id), p);
    }
    for (const p of k.santriAktif || []) {
        if (p && p.id != null) petaSantri.set(String(p.id), p);
    }

    const petaMusammi = new Map<string, { id: number | string; nama?: string; marhalah?: string; kelas?: string }>();
    for (const p of k.musammiData || []) {
        if (p && p.id != null) petaMusammi.set(String(p.id), p);
    }
    for (const p of k.musammiList || []) {
        if (p && p.id != null) petaMusammi.set(String(p.id), p);
    }

    return (rows || [])
        .map((a: any): AttendanceRecord | null => {
            const key = String(a.personId);
            const isSantri = a.peran === 'Santri';
            const person = isSantri ? petaSantri.get(key) : petaMusammi.get(key);
            const nama = person?.nama || (a.peran === 'Santri' ? `Santri (${a.personId})` : `Musammi (${a.personId})`);
            return {
                ...a,
                id: a.id,
                date: a.date,
                waktu: a.waktu as Waktu,
                personId: a.personId,
                nama,
                marhalah: (person?.marhalah || '-') as Marhalah,
                kelas: person?.kelas || '-',
                peran: a.peran as Peran,
                status: a.status as AttendanceStatus,
                halaqahId: a.halaqahId,
            };
        })
        .filter((a): a is AttendanceRecord => a !== null);
}

/**
 * Gabungkan hasil segarkan jendela 14 hari dengan riwayat lama (< batasMulai) yang sudah ada di memori,
 * sehingga simpan absensi/setoran harian tidak perlu mengunduh ulang seluruh semester.
 */
export function gabungJendelaDenganRiwayatLama(
    lamaAttendance: AttendanceRecord[],
    baruAttendance: AttendanceRecord[],
    lamaSetoran: SetoranRow[],
    baruSetoran: SetoranRow[],
    batasMulai: string
): { attendance: AttendanceRecord[]; setoran: SetoranRow[] } {
    const baruAttIds = new Set(baruAttendance.map((r) => String(r.id)));
    const arsipAtt = (lamaAttendance || []).filter((r) => String(r.date) < batasMulai && !baruAttIds.has(String(r.id)));
    const attendance = [...arsipAtt, ...baruAttendance];

    const petaSetoran = new Map<string, SetoranRow>();
    for (const r of lamaSetoran || []) {
        if (String(r.tanggal) < batasMulai) petaSetoran.set(String(r.id), r);
    }
    for (const r of baruSetoran || []) {
        petaSetoran.set(String(r.id), r);
    }
    const setoran = [...petaSetoran.values()].sort((x, y) =>
        String(x.tanggal).localeCompare(String(y.tanggal)) || String(x.created_at || '').localeCompare(String(y.created_at || ''))
    );
    return { attendance, setoran };
}

