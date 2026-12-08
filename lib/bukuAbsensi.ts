/** Kunci peta absensi Buku Absensi: orang + peran + halaqah (null = catatan lama tanpa halaqah) + tanggal + waktu. */
export const kunciAbsensi = (personId: number, peran: string, halaqahId: number | null, dateStr: string, waktu: string) =>
  `${personId}_${peran}_${halaqahId ?? '-'}_${dateStr}_${String(waktu).toLowerCase().trim()}`;
