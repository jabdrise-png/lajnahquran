/**
 * Bantuan tampilan bersama untuk peran Musammi' (mobile first).
 *  - rentangTanggal / angkaId: format tanggal & angka gaya Indonesia.
 */
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const pecah = (iso: string) => {
  const [y, m, d] = String(iso || '').slice(0, 10).split('-').map(Number);
  return { y, m, d, sah: Boolean(y && m && d) };
};

/** "1–28 Des 2026", "28 Nov – 5 Des 2026", "28 Des 2026 – 3 Jan 2027". */
export function rentangTanggal(awal?: string | null, akhir?: string | null): string {
  const a = pecah(awal || '');
  const b = pecah(akhir || '');
  if (!a.sah) return '';
  const bulan = (m: number) => BULAN[m - 1] || '';
  if (!b.sah) return `${a.d} ${bulan(a.m)} ${a.y}`;
  if (a.y === b.y && a.m === b.m) return a.d === b.d ? `${a.d} ${bulan(a.m)} ${a.y}` : `${a.d}–${b.d} ${bulan(a.m)} ${a.y}`;
  if (a.y === b.y) return `${a.d} ${bulan(a.m)} – ${b.d} ${bulan(b.m)} ${a.y}`;
  return `${a.d} ${bulan(a.m)} ${a.y} – ${b.d} ${bulan(b.m)} ${b.y}`;
}

/** Angka dengan koma desimal Indonesia: 1.5 → "1,5", 14.833 → "14,83". */
export function angkaId(v: unknown, desimal = 2): string {
  const n = Number(v);
  if (v === null || v === undefined || v === '' || !Number.isFinite(n)) return '-';
  return n.toLocaleString('id-ID', { maximumFractionDigits: desimal });
}
