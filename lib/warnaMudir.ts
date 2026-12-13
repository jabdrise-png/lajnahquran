/**
 * Paket 13 · Warna grafik Laporan Mudir (layar & PDF memakai warna yang sama).
 * Diperiksa dengan validator palet (CVD & kontras): seri 3 warna lolos semua pasangan;
 * ramp kelancaran = satu rona biru, terang→gelap (ordinal), ujung terang ≥ 2:1 terhadap putih.
 */
export const WARNA = {
  ziyadah: '#257de0',
  murojaah: '#f47230',
  hadir: '#00b894',
  /** garis rujukan (rata-rata lembaga, target, KKM) */
  rujukan: '#666666',
  grid: '#e7e7e7',
  teks: '#191919',
  teksLemah: '#666666',
  kosong: '#d9d9d9',
  /** status: selalu bersama ikon/teks, tidak berdiri sendiri */
  baik: '#0aac23',
  waspada: '#fbb315',
  serius: '#f18a59',
  kritis: '#dc3c3d',
} as const;

/** Predikat kelancaran urut terbaik→terendah: biru tua→biru muda. */
export const RAMP_KELANCARAN = ['#0e3d7e', '#1757ac', '#2370cd', '#519ced', '#84b9f3'];
export const warnaKelancaran = (label: string, urutan: string[]) => {
  if (label === 'Belum dinilai') return WARNA.kosong;
  const i = urutan.findIndex((u) => u.trim().toLowerCase() === label.trim().toLowerCase());
  return RAMP_KELANCARAN[Math.min(i < 0 ? RAMP_KELANCARAN.length - 1 : i, RAMP_KELANCARAN.length - 1)];
};

export const hexKeRgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
