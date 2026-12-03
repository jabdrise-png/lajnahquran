/**
 * UI v2 · format tampilan teks (tidak mengubah data tersimpan).
 */

/** "ABU MUHAMMAD ISMA'IL" -> "Abu Muhammad Isma'il"; "MUHAMMAD [SIDOARJO]" -> "Muhammad [Sidoarjo]". */
export function namaRapi(nama: string | null | undefined): string {
  const t = String(nama ?? '').trim().replace(/\s+/g, ' ');
  if (!t) return '';
  // Nama yang sudah campuran huruf besar/kecil dibiarkan apa adanya.
  if (t !== t.toUpperCase() && t !== t.toLowerCase()) return t;
  return t.toLowerCase().replace(/(^|[\s\-([.])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase());
}
