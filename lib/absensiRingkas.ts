/**
 * Paket 27 (D1/D2) · absensi santri bentuk ringkas dari rpc_absensi_ringkas.
 * Satu permintaan, larik tanpa nama kolom: ±80% lebih kecil dari baris PostgREST biasa.
 * Hasilnya baris mentah berbentuk sama dengan select KOLOM_ABSENSI_SANTRI (session_id tidak dibawa:
 * tidak dipakai tampilan; ubah/hapus memakai id).
 */
export interface AbsensiRingkas {
  mulai: string;
  k: string[];
  s: string[];
  o: string[];
  r: [string, number, number, number, number, number, number, number | null][];
}

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));

/** "AAtZswCJT9aGaHEsL00GkQ" (base64 tanpa '=') → "000b59b3-0089-4fd6-8668-712c2f4d0691" */
export function uuidDariBase64(b64: string): string {
  const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '=='.slice(0, (4 - (b64.length % 4)) % 4));
  let h = '';
  for (let i = 0; i < bin.length; i++) h += HEX[bin.charCodeAt(i)];
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

const tambahHari = (iso: string, n: number) => {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
};

export function bukaAbsensiRingkas(x: AbsensiRingkas | null | undefined): any[] {
  if (!x || !Array.isArray(x.r)) return [];
  const tanggal = new Map<number, string>();
  return x.r.map(([id, santri, halaqah, hari, iSesi, iKode, iOleh, menit]) => {
    let tgl = tanggal.get(hari);
    if (!tgl) { tgl = tambahHari(x.mulai, hari); tanggal.set(hari, tgl); }
    return {
      id: uuidDariBase64(id),
      session_id: null,
      halaqah_id: halaqah || null,
      santri_id: santri,
      attendance_date: tgl,
      session_slot: x.s[iSesi],
      status: x.k[iKode],
      marked_by_name: iOleh >= 0 ? x.o[iOleh] : null,
      updated_at: menit == null ? null : new Date(menit * 60000).toISOString(),
    };
  });
}
