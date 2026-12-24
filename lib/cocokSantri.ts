/**
 * Paket 26 · satu aturan pencocokan santri untuk semua impor.
 *  - Santri dikenali lewat ID atau NIS; cukup salah satu.
 *  - Bila keduanya diisi, keduanya harus menunjuk santri yang sama.
 *  - NIS dibandingkan tanpa spasi tepi dan tanpa membedakan huruf besar/kecil (sama dengan indeks unik database).
 *  - Nama hanya cadangan (bila diizinkan) dan hanya bila tidak kembar.
 */
export interface SantriKunci { id: number | string; kode?: string | null; nama: string }

export const normNis = (v: unknown) => String(v ?? '').trim().toLowerCase();
const normNama = (v: unknown) => String(v ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

/** Teks ID dari sel → angka bulat positif, atau null. "1668" / 1668 / "1668.0" diterima. */
export function angkaId(v: unknown): number | null {
  const t = String(v ?? '').trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export interface HasilCocok<T> {
  santri?: T;
  /** Alasan galat; kosong bila cocok atau bila tidak ada kunci sama sekali. */
  galat?: string;
  /** Tidak ada ID, NIS, maupun nama di baris ini. */
  tanpaKunci: boolean;
  /** Kunci yang dipakai, untuk ditampilkan di pratinjau. */
  lewat?: 'id' | 'nis' | 'nama';
}

export function cocokSantri<T extends SantriKunci>(
  daftar: T[],
  kunci: { id?: unknown; nis?: unknown; nama?: unknown },
  opsi: { pakaiNama?: boolean; konteks?: string } = {},
): HasilCocok<T> {
  const idTeks = String(kunci.id ?? '').trim();
  const nis = normNis(kunci.nis);
  const nama = normNama(kunci.nama);
  const di = opsi.konteks ? ` ${opsi.konteks}` : '';

  let olehId: T | undefined;
  if (idTeks) {
    const id = angkaId(idTeks);
    if (id === null) return { galat: `ID "${idTeks}" bukan angka`, tanpaKunci: false };
    olehId = daftar.find((s) => Number(s.id) === id);
    if (!olehId) return { galat: `Santri ID ${id} tidak ditemukan${di}`, tanpaKunci: false };
  }
  let olehNis: T | undefined;
  if (nis) {
    olehNis = daftar.find((s) => s.kode && normNis(s.kode) === nis);
    if (!olehNis && !olehId) return { galat: `Santri NIS "${String(kunci.nis).trim()}" tidak ditemukan${di}`, tanpaKunci: false };
  }
  if (olehId && olehNis && Number(olehId.id) !== Number(olehNis.id)) {
    return {
      galat: `ID ${olehId.id} (${olehId.nama}) dan NIS "${String(kunci.nis).trim()}" (${olehNis.nama}) menunjuk santri berbeda`,
      tanpaKunci: false,
    };
  }
  if (olehId && nis && !olehNis) {
    // ID cocok, NIS di file tidak dikenal: santri ini punya NIS lain → tolak agar tidak salah orang.
    if (olehId.kode) return { galat: `NIS "${String(kunci.nis).trim()}" tidak sama dengan NIS santri ID ${olehId.id} (${olehId.kode})`, tanpaKunci: false };
    return { santri: olehId, tanpaKunci: false, lewat: 'id' };
  }
  if (olehId) return { santri: olehId, tanpaKunci: false, lewat: 'id' };
  if (olehNis) return { santri: olehNis, tanpaKunci: false, lewat: 'nis' };

  if (nama && opsi.pakaiNama) {
    const cocok = daftar.filter((s) => normNama(s.nama) === nama);
    if (cocok.length > 1) return { galat: `Ada ${cocok.length} santri bernama "${String(kunci.nama).trim()}"; isi ID atau NIS-nya`, tanpaKunci: false };
    if (!cocok.length) return { galat: `Santri "${String(kunci.nama).trim()}" tidak ditemukan${di}`, tanpaKunci: false };
    return { santri: cocok[0], tanpaKunci: false, lewat: 'nama' };
  }
  return { tanpaKunci: !nama, galat: nama ? 'Isi ID atau NIS santri' : undefined };
}

/** Satu santri per ID (daftar ujian bisa memuat santri yang sama di dua halaqah). */
export function unikSantri<T extends { id: number | string }>(daftar: T[]): T[] {
  const lihat = new Set<number>();
  return daftar.filter((s) => (lihat.has(Number(s.id)) ? false : (lihat.add(Number(s.id)), true)));
}
