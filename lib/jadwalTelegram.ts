/** Paket 31 · jadwal tugas otomatis harian Telegram (06.00 WIB): hari kirim mingguan & teks "Terakhir berjalan". */

export const HARI = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

/** Paket 31: hari kirim mingguan otomatis = sehari setelah hari akhir pekan (mingguan_hari). */
export const hariKirimDariAkhir = (hariAkhir: number) => (hariAkhir + 1) % 7;
export const hariAkhirDariKirim = (hariKirim: number) => (hariKirim + 6) % 7;

export interface StatusTugas { terjadwal?: boolean; terakhir?: string | null; galat?: string | null }
export function teksTerakhirBerjalan(st: StatusTugas | null, sekarang = new Date()): string {
  if (!st) return 'memuat…';
  if (!st.terjadwal && !st.terakhir) return 'belum dijadwalkan';
  if (!st.terakhir) return 'belum pernah';
  const t = new Date(st.terakhir);
  const jam = t.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).replace(':', '.');
  const hariIni = sekarang.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const tgl = t.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const label = tgl === hariIni ? 'hari ini' : t.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' });
  return `${label}, ${jam}${st.galat ? ' · ada galat' : ''}`;
}
