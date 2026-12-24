/**
 * Riwayat absensi per sesi (Analitik · Per sesi): tipe data dan teks ringkasan siap salin.
 * Murni (tanpa Supabase/React) agar mudah diuji.
 */
export interface StatusRef { kode: string; nama: string }
export type Hitung = Record<string, number>;
export interface BarisSesi {
  tgl: string; slot: string; nama: string; total: number; hadir: number; status: Hitung | null;
  halaqah: { diharapkan: number; tercatat: number } | null;
  musammi: { status: Hitung; badal: number } | null;
}
export interface DataKelas {
  kelas: { marhalah: string | null; kelas: string | null; total: number; hadir: number; status: Hitung | null }[];
  musammi: { status: Hitung; badal: number } | null;
  halaqah: { diharapkan: number; tercatat: number; belum: string[] } | null;
}
export interface BarisSantri { santri_id: number; nama: string; kode: string; hadir: boolean; halaqah: string | null; musammi: string | null; dicatat_oleh: string | null }

const HARI = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const keTanggal = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const tglSesi = (s: string, tahun = false) => {
  const d = keTanggal(s);
  return `${HARI[d.getDay()]}, ${d.getDate()} ${BULAN[d.getMonth()]}${tahun ? ` ${d.getFullYear()}` : ''}`;
};
export const tglRingkas = (s: string) => { const d = keTanggal(s); return `${d.getDate()} ${BULAN[d.getMonth()]}`; };
const kecil = (s: string) => s.toLowerCase();

/** "16 hadir · 5 terlambat · 1 badal" — urutan mengikuti status lembaga. */
export function teksMusammi(m: { status: Hitung; badal: number } | null | undefined, status: StatusRef[]): string {
  if (!m || !m.status || !Object.keys(m.status).length) return '';
  const urut = [...status.map((s) => s.kode), ...Object.keys(m.status).filter((k) => !status.some((s) => s.kode === k))];
  const nama = (k: string) => kecil(status.find((s) => s.kode === k)?.nama || k);
  const bagian = urut.filter((k) => m.status[k]).map((k) => `${m.status[k]} ${nama(k)}`);
  if (m.badal) bagian.push(`${m.badal} badal`);
  return bagian.join(' · ');
}

/** Teks ringkasan sesi siap tempel ke grup WhatsApp/Telegram. */
export function teksRingkasanSesi(s: BarisSesi, d: DataKelas, status: StatusRef[]): string {
  const st = s.status || {};
  const baris1 = status.filter((x) => st[x.kode]).map((x) => `${x.nama} ${st[x.kode]}`).join(' · ');
  const kelas = d.kelas.map((k) => `${k.kelas || '-'} ${k.hadir}/${k.total}`).join(' · ');
  const mus = teksMusammi(d.musammi, status);
  return [
    `Absensi ${s.nama} · ${tglSesi(s.tgl, true)}`,
    `${baris1} (${fPersen(persen(s.hadir, s.total))} hadir)`,
    kelas ? `Per kelas (hadir/catatan): ${kelas}` : '',
    mus ? `Musammi': ${mus}` : '',
    d.halaqah && d.halaqah.tercatat < d.halaqah.diharapkan ? `Belum mengisi: ${d.halaqah.belum.join(', ')}` : '',
  ].filter(Boolean).join('\n');
}


const persen = (a: number, b: number) => (b > 0 ? Math.round((1000 * a) / b) / 10 : 0);
const fPersen = (v: number) => `${v.toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`;
