/**
 * Paket 16 · Alat periode evaluasi (urutan 2):
 *  - nama otomatis dari tanggal ("November 2026", "1–14 Nov 2026"); judul berupa tanggal saja ditolak,
 *  - pembuat periode satu semester dengan pola bulanan / dua pekanan / pekanan (bulan libur bisa dilewati),
 *  - pemeriksaan lunak: judul kembar, di luar tanggal semester, panjang jauh berbeda, jeda (libur) antarperiode.
 * Periode tetap fleksibel; hanya tumpang tindih yang ditolak (dijaga database).
 */
import type { EvaluationPeriod } from './rekapAdapter';
import { hari, judulHanyaTanggal, labelPeriode, type Rentang } from './cakupanLaporan';

export type Pola = 'bulanan' | 'dua_pekanan' | 'pekanan';
export const LABEL_POLA: Record<Pola, string> = { bulanan: 'Bulanan', dua_pekanan: 'Dua pekanan (14 hari)', pekanan: 'Pekanan (7 hari)' };

const iso = (d: Date) => d.toISOString().slice(0, 10);
const tgl = (s: string) => new Date(`${s}T00:00:00Z`);
export const tambahHari = (s: string, n: number) => iso(new Date(tgl(s).getTime() + n * 864e5));
const akhirBulan = (s: string) => { const t = tgl(s); return iso(new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0))); };

/** Nama otomatis dari tanggal (sama dengan label laporan). */
export const namaOtomatis = (mulai: string, selesai: string) => labelPeriode({ name: '', start_date: mulai, end_date: selesai });

/** Pesan galat nama, atau null bila boleh. */
export function cekNama(nama: string, daftar: Pick<EvaluationPeriod, 'id' | 'name'>[], id?: string): string | null {
  const n = nama.trim();
  if (!n) return 'Nama periode wajib diisi.';
  if (judulHanyaTanggal(n)) return 'Nama tidak boleh hanya berupa tanggal/angka. Pakai nama otomatis, mis. "November 2026".';
  if (daftar.some((p) => p.id !== id && p.name.trim().toLowerCase() === n.toLowerCase())) return `Nama "${n}" sudah dipakai periode lain.`;
  return null;
}

export interface CalonPeriode { name: string; start_date: string; end_date: string; bentrok: EvaluationPeriod | null; pakai: boolean }

/** Pola periode untuk satu rentang (semester). Bagian akhir yang terpotong tetap jadi periode (lebih pendek). */
export function buatPola(r: Pick<Rentang, 'mulai' | 'selesai'>, pola: Pola, ada: EvaluationPeriod[]): CalonPeriode[] {
  if (!r.mulai || !r.selesai || r.selesai < r.mulai) return [];
  const out: CalonPeriode[] = [];
  let a = r.mulai;
  while (a <= r.selesai && out.length < 60) {
    let b = pola === 'bulanan' ? akhirBulan(a) : tambahHari(a, pola === 'pekanan' ? 6 : 13);
    if (b > r.selesai) b = r.selesai;
    const bentrok = ada.find((p) => !p.needs_review && p.start_date <= b && a <= p.end_date) || null;
    out.push({ name: namaOtomatis(a, b), start_date: a, end_date: b, bentrok, pakai: !bentrok });
    a = tambahHari(b, 1);
  }
  // pekanan/dua pekanan: nama berurutan agar mudah dibaca ("Pekan 1 · 1–7 Jul 2026")
  if (pola !== 'bulanan') out.forEach((c, i) => { c.name = `${pola === 'pekanan' ? 'Pekan' : 'Dua pekan'} ${i + 1} · ${c.name}`; });
  return out;
}

export type JenisCatatan = 'judul_tanggal' | 'judul_kembar' | 'di_luar_semester' | 'panjang_beda';
export interface CatatanPeriode { jenis: JenisCatatan; teks: string }
export interface Jeda { mulai: string; selesai: string; hari: number }

/** Pemeriksaan lunak per periode + jeda antarperiode (bukan galat; periode tetap boleh disimpan). */
export function periksaPeriode(list: EvaluationPeriod[], semester: Rentang[]): { catatan: Map<string, CatatanPeriode[]>; jeda: Jeda[]; median: number | null } {
  const urut = list.filter((p) => !p.needs_review).sort((a, b) => a.start_date.localeCompare(b.start_date));
  const panjang = urut.map((p) => hari(p.start_date, p.end_date)).sort((a, b) => a - b);
  const median = panjang.length ? panjang[Math.floor(panjang.length / 2)] : null;
  const catatan = new Map<string, CatatanPeriode[]>();
  const tambah = (id: string, c: CatatanPeriode) => catatan.set(id, [...(catatan.get(id) || []), c]);
  const nama = new Map<string, number>();
  for (const p of urut) nama.set(p.name.trim().toLowerCase(), (nama.get(p.name.trim().toLowerCase()) || 0) + 1);
  const sem = semester.filter((s) => s.mulai && s.selesai);
  for (const p of urut) {
    if (judulHanyaTanggal(p.name)) tambah(p.id, { jenis: 'judul_tanggal', teks: `Judul berupa tanggal; usul: "${namaOtomatis(p.start_date, p.end_date)}"` });
    if ((nama.get(p.name.trim().toLowerCase()) || 0) > 1) tambah(p.id, { jenis: 'judul_kembar', teks: 'Judul sama dengan periode lain' });
    if (sem.length && !sem.some((s) => p.start_date >= s.mulai! && p.end_date <= s.selesai!)) tambah(p.id, { jenis: 'di_luar_semester', teks: 'Sebagian/seluruhnya di luar tanggal semester' });
    const h = hari(p.start_date, p.end_date);
    if (median && urut.length >= 3 && (h < median / 2 || h > median * 1.5)) tambah(p.id, { jenis: 'panjang_beda', teks: `${h} hari, jauh berbeda dari kebanyakan periode (${median} hari). Target murojaah dan grafik menyesuaikan panjang periode.` });
  }
  const jeda: Jeda[] = [];
  for (let i = 1; i < urut.length; i += 1) {
    const m = tambahHari(urut[i - 1].end_date, 1); const s = tambahHari(urut[i].start_date, -1);
    if (m <= s) jeda.push({ mulai: m, selesai: s, hari: hari(m, s) });
  }
  return { catatan, jeda, median };
}
