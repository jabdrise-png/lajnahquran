/**
 * Fase 3 · Arah hafalan & titik awal setoran berikutnya.
 *  - 'mundur' : belakang -> depan (mulai An-Nas, Juz 30). Di dalam satu surat ayat tetap naik;
 *               setelah surat selesai, lanjut ke surat SEBELUMNYA (An-Nas -> Al-Falaq -> Al-Ikhlas ...).
 *  - 'maju'   : depan -> belakang (mulai Al-Fatihah); setelah surat selesai lanjut ke surat berikutnya.
 *  - 'dua_arah': santri menghafal dari depan DAN dari belakang. Tiap ziyadah menambah sisi yang paling
 *               dekat (sisiSetoran = fn_sisi_setoran di database); di form setoran penguji memilih sisi.
 */
import { SURAHS_DATA, calculateHalamanSetoran } from './quranPageMap';

export type ArahHafalan = 'maju' | 'mundur';
export type ArahSantri = ArahHafalan | 'dua_arah';

/** Arah tersimpan di data santri (bawaan 'maju'). */
export const arahSantri = (v?: string | null): ArahSantri => (v === 'mundur' || v === 'dua_arah' ? v : 'maju');

/**
 * Sisi yang ditambah ziyadah santri dua arah: depan (maju) bila awal setoran lebih dekat ke ujung hafalan
 * depan daripada akhir setoran ke ujung hafalan belakang; selain itu belakang (mundur).
 * Sama dengan public.fn_sisi_setoran. ms/us = surat posisi depan/belakang (null = belum ada).
 */
export function sisiSetoran(s1: number, s2: number, ms: number | null, us: number | null): ArahHafalan {
  return Math.abs(s1 - (ms ?? 1)) <= Math.abs((us ?? 114) - s2) ? 'maju' : 'mundur';
}

export interface Posisi {
  surah: number;
  ayah: number;
}

const ayahCount = (surah: number) => SURAHS_DATA[surah - 1]?.totalAyah ?? 0;

/** Titik mulai hafalan pertama bila santri belum punya setoran. */
export function titikAwalPertama(arah: ArahHafalan): Posisi {
  return arah === 'maju' ? { surah: 1, ayah: 1 } : { surah: 114, ayah: 1 };
}

/**
 * Titik awal setoran berikutnya dari setoran terakhir.
 * Setoran tersimpan sebagai rentang naik (surah_start..surah_end); "akhir hafalan" bergantung arah:
 *  - maju   : akhir = (surah_end, ayah_end)
 *  - mundur : satu surat -> akhir = (surah, ayah_end); lintas surat -> surat terkecil yang dihafal
 *             (surah_start) sudah selesai sampai ayah_end? Untuk arah mundur rentang lintas surat
 *             disimpan naik (mis. 112:1 - 114:6), jadi titik terdepan yang dicapai adalah surah_start.
 */
export function titikAwalBerikutnya(
  last: { surah_start_no: number | null; ayah_start: number | null; surah_end_no: number | null; ayah_end: number | null } | null | undefined,
  arah: ArahHafalan
): Posisi {
  if (!last || !last.surah_start_no || !last.surah_end_no) return titikAwalPertama(arah);
  const s1 = last.surah_start_no, a1 = last.ayah_start || 1, s2 = last.surah_end_no, a2 = last.ayah_end || 1;

  if (arah === 'maju') {
    if (a2 < ayahCount(s2)) return { surah: s2, ayah: a2 + 1 };
    return s2 < 114 ? { surah: s2 + 1, ayah: 1 } : { surah: 114, ayah: ayahCount(114) };
  }

  // mundur
  if (s1 === s2) {
    if (a2 < ayahCount(s2)) return { surah: s2, ayah: a2 + 1 };
    return s2 > 1 ? { surah: s2 - 1, ayah: 1 } : { surah: 1, ayah: 1 };
  }
  // Lintas surat (disimpan naik): surat terdepan = s1, dihafal mulai a1
  if (a1 > 1) return { surah: s1, ayah: 1 }; // belum lengkap dari awal: lengkapi awal surat (jarang)
  return s1 > 1 ? { surah: s1 - 1, ayah: 1 } : { surah: 1, ayah: 1 };
}

/** Saran akhir rentang: beberapa ayat ke depan dalam surat yang sama. */
export function saranAkhir(awal: Posisi, jumlahAyat = 5): Posisi {
  return { surah: awal.surah, ayah: Math.min(ayahCount(awal.surah), awal.ayah + Math.max(0, jumlahAyat - 1)) };
}

export const labelArah = (arah?: string | null) =>
  arah === 'dua_arah' ? 'Dua arah (depan & belakang)' : arah === 'mundur' ? 'Mundur (Juz 30 → Juz 1)' : 'Maju (Al-Fatihah → An-Nas)';

// ---------------------------------------------------------------------------
// Dua ujung: sisi depan (Al-Fatihah ke belakang) dan sisi belakang (An-Nas ke depan).
// Sisi ditetapkan server saat setoran disimpan; di sini hanya untuk menyarankan titik awal.
// ---------------------------------------------------------------------------
export type SisiHafalan = 'depan' | 'belakang';

/** Hasil rpc_posisi_hafalan: ujung terjauh tiap sisi (null = belum ada). */
export interface PosisiHafalan {
  maju_surah: number | null;
  maju_ayah: number | null;
  mundur_surah: number | null;
  mundur_ayah: number | null;
}

/**
 * Titik awal setoran berikutnya pada sebuah sisi.
 *  - depan   : lanjut ayat berikutnya; surat selesai -> surat berikutnya ayat 1.
 *  - belakang: ayat dalam surat tetap naik; surat selesai -> surat SEBELUMNYA ayat 1
 *              (selesai Al-Kahf -> Al-Isra' ayat 1).
 */
export function titikLanjut(p: PosisiHafalan | null | undefined, sisi: SisiHafalan): Posisi {
  if (sisi === 'depan') {
    if (!p?.maju_surah) return { surah: 1, ayah: 1 };
    const a = p.maju_ayah ?? 0;
    if (a >= ayahCount(p.maju_surah)) return p.maju_surah < 114 ? { surah: p.maju_surah + 1, ayah: 1 } : { surah: 114, ayah: ayahCount(114) };
    return { surah: p.maju_surah, ayah: a + 1 };
  }
  if (!p?.mundur_surah) return { surah: 114, ayah: 1 };
  const a = p.mundur_ayah ?? 0;
  if (a >= ayahCount(p.mundur_surah)) return p.mundur_surah > 1 ? { surah: p.mundur_surah - 1, ayah: 1 } : { surah: 1, ayah: 1 };
  return { surah: p.mundur_surah, ayah: a + 1 };
}

/**
 * Sisi bawaan santri: bila baru satu sisi yang ada, sisi itu; bila dua sisi, yang paling dekat
 * dengan surat setoran terakhir; bila belum ada hafalan, null (penguji memilih sekali).
 */
export function sisiBawaan(p: PosisiHafalan | null | undefined, suratTerakhir?: number | null): SisiHafalan | null {
  const d = p?.maju_surah ?? null, b = p?.mundur_surah ?? null;
  if (d && !b) return 'depan';
  if (b && !d) return 'belakang';
  if (!d || !b) return null;
  if (!suratTerakhir) return 'belakang';
  return Math.abs(suratTerakhir - d) < Math.abs(suratTerakhir - b) ? 'depan' : 'belakang';
}

/**
 * Geser akhir rentang satu ayat. Melewati akhir surat lanjut ke surat berikutnya dalam arah hafalan:
 * depan -> surat sesudahnya, belakang -> surat SEBELUMNYA ayat 1 (An-Nas 6 -> Al-Falaq 1).
 */
export function geserAkhir(awal: Posisi, akhir: Posisi, delta: 1 | -1, sisi: SisiHafalan): Posisi {
  const lanjut = (s: number) => (sisi === 'depan' ? s + 1 : s - 1);
  const mundur = (s: number) => (sisi === 'depan' ? s - 1 : s + 1);
  if (delta === 1) {
    if (akhir.ayah < ayahCount(akhir.surah)) return { surah: akhir.surah, ayah: akhir.ayah + 1 };
    const n = lanjut(akhir.surah);
    return n >= 1 && n <= 114 ? { surah: n, ayah: 1 } : akhir;
  }
  if (akhir.surah === awal.surah) return { surah: akhir.surah, ayah: Math.max(awal.ayah, akhir.ayah - 1) };
  if (akhir.ayah > 1) return { surah: akhir.surah, ayah: akhir.ayah - 1 };
  const p = mundur(akhir.surah);
  return { surah: p, ayah: ayahCount(p) };
}

/** Surat yang bisa dipilih sebagai akhir setoran: dari surat awal ke arah hafalan. */
export function suratSampai(awal: Posisi, sisi: SisiHafalan): number[] {
  const out: number[] = [];
  if (sisi === 'depan') for (let s = awal.surah; s <= 114; s++) out.push(s);
  else for (let s = awal.surah; s >= 1; s--) out.push(s);
  return out;
}

/** Batas ayat akhir pada surat tertentu (surat awal tidak boleh sebelum ayat awal). */
export function batasAyat(awal: Posisi, surah: number): { min: number; max: number } {
  return { min: surah === awal.surah ? awal.ayah : 1, max: ayahCount(surah) };
}

/**
 * Halaman setoran sesuai urutan baca. Rentang naik = calculateHalamanSetoran; rentang turun (hafalan
 * belakang, mis. An-Nas 1 -> Al-Kafirun 3) = s1 ayat a1..akhir + surat di antaranya + s2 ayat 1..a2.
 * Sama dengan public.fn_halaman_setoran.
 */
export function halamanSetoran(s1: number, a1: number, s2: number, a2: number): number {
  const h = (x1: number, y1: number, x2: number, y2: number) => calculateHalamanSetoran(x1, y1, x2, y2)?.halaman ?? 0;
  if (s1 <= s2) return h(s1, a1, s2, a2);
  const c1 = ayahCount(s1), c2 = ayahCount(s2);
  if (a1 <= 1 && a2 >= c2) return h(s2, 1, s1, c1);
  let v = h(s2, 1, s2, Math.min(a2, c2));
  if (a1 <= 1) return v + h(s2 + 1, 1, s1, c1);
  if (s1 - 1 >= s2 + 1) v += h(s2 + 1, 1, s1 - 1, ayahCount(s1 - 1));
  return v + h(s1, a1, s1, c1);
}

/**
 * Paket 32: ayat Sampai jatuh sebelum Mulai pada sisi ini (masuk ke hafalan lama) = setoran mengulang.
 * Depan: surat lebih awal / ayat lebih kecil. Belakang: surat sesudahnya (sudah dihafal) / ayat lebih kecil.
 */
export function sebelumMulai(sisi: SisiHafalan, s1: number, a1: number, s2: number, a2: number): boolean {
  if (s1 === s2) return a2 < a1;
  return sisi === 'depan' ? s2 < s1 : s2 > s1;
}
