/**
 * Cetak Buku Absensi (Paket 22): susun lembar cetak "matriks per halaqah".
 * Satu halaqah per lembar; bila kolom tanggal × waktu terlalu banyak untuk A4 mendatar,
 * tanggal dibagi ke beberapa lembar (rekap tetap untuk seluruh periode). Murni agar mudah diuji.
 */

export interface BarisBuku { id: number; nama: string; kelas: string; halaqahId: number; halaqahNama: string; halaqahJenis: string; marhalah: string; peran: string }
export interface HalaqahBuku { id: number; nama: string; jenis?: string | null; marhalah?: string | null; waktu?: string[] | null; musammi?: { nama: string } | null }
export type KodeBuku = 'H' | 'T' | 'I' | 'S' | 'A' | 'K' | string;

export interface RekapBuku { h: number; t: number; i: number; s: number; a: number; k: number; catatan: number; persen: number }
export interface OrangLembar { no: number; nama: string; kelas: string; sel: (KodeBuku | '')[]; rekap: RekapBuku }
export interface LembarBuku {
  halaqahId: number; halaqah: string; jenis: string; marhalah: string; musammi: string;
  tanggal: string[]; waktu: string[]; bagian: number; jumlahBagian: number;
  santri: OrangLembar[]; musammiBaris: OrangLembar | null; total: RekapBuku;
}

/** Kolom sel (tanggal × waktu) maksimal per lembar A4 mendatar agar tidak terpotong. */
export const KOLOM_MAKS = 32;

export function kodeStatus(status: string | null | undefined): KodeBuku | '' {
  const s = String(status || '').trim().toLowerCase();
  if (!s) return '';
  if (s === 'hadir') return 'H';
  if (s === 'terlambat') return 'T';
  if (s === 'izin') return 'I';
  if (s === 'sakit') return 'S';
  if (s === 'alpa' || s === 'alpha') return 'A';
  if (s === 'skors') return 'K';
  return s.charAt(0).toUpperCase();
}

/** Rekap sama dengan layar Buku Absensi: % hadir = (H + T) ÷ (H + T + I + S + A). Skors dicatat terpisah. */
export function rekapKode(kode: (KodeBuku | '')[]): RekapBuku {
  const r = { h: 0, t: 0, i: 0, s: 0, a: 0, k: 0, catatan: 0, persen: 0 };
  kode.forEach((k) => {
    if (k === 'H') r.h++; else if (k === 'T') r.t++; else if (k === 'I') r.i++;
    else if (k === 'S') r.s++; else if (k === 'A') r.a++; else if (k === 'K') r.k++;
  });
  r.catatan = r.h + r.t + r.i + r.s + r.a + r.k;
  const dasar = r.h + r.t + r.i + r.s + r.a;
  r.persen = dasar > 0 ? Math.round((100 * (r.h + r.t)) / dasar) : 0;
  return r;
}

const jumlahkan = (rs: RekapBuku[]): RekapBuku => {
  const t = { h: 0, t: 0, i: 0, s: 0, a: 0, k: 0, catatan: 0, persen: 0 };
  rs.forEach((r) => { t.h += r.h; t.t += r.t; t.i += r.i; t.s += r.s; t.a += r.a; t.k += r.k; t.catatan += r.catatan; });
  const dasar = t.h + t.t + t.i + t.s + t.a;
  t.persen = dasar > 0 ? Math.round((100 * (t.h + t.t)) / dasar) : 0;
  return t;
};

/** Bagi tanggal menjadi potongan agar (tanggal × waktu) ≤ KOLOM_MAKS. */
export function bagiTanggal(tanggal: string[], jumlahWaktu: number, maks = KOLOM_MAKS): string[][] {
  const per = Math.max(1, Math.floor(maks / Math.max(1, jumlahWaktu)));
  const hasil: string[][] = [];
  for (let i = 0; i < tanggal.length; i += per) hasil.push(tanggal.slice(i, i + per));
  return hasil.length ? hasil : [[]];
}

export function susunLembar(p: {
  baris: BarisBuku[];
  halaqah: HalaqahBuku[];
  tanggal: string[];
  waktuAktif: string[];
  status: (id: number, peran: string, halaqahId: number, tgl: string, waktu: string) => string;
  maksKolom?: number;
}): LembarBuku[] {
  const urutH: number[] = [];
  const perH = new Map<number, BarisBuku[]>();
  p.baris.forEach((b) => {
    if (!perH.has(b.halaqahId)) { perH.set(b.halaqahId, []); urutH.push(b.halaqahId); }
    perH.get(b.halaqahId)!.push(b);
  });
  urutH.sort((a, b) => {
    const na = perH.get(a)![0].halaqahNama, nb = perH.get(b)![0].halaqahNama;
    return na.localeCompare(nb, 'id', { numeric: true });
  });

  const lembar: LembarBuku[] = [];
  urutH.forEach((hid) => {
    const isi = perH.get(hid)!;
    const h = p.halaqah.find((x) => x.id === hid);
    const jadwal = (h?.waktu || []).filter(Boolean);
    // Waktu yang dicetak: waktu terpilih yang memang dijadwalkan untuk halaqah ini (atau yang punya catatan)
    const waktu = p.waktuAktif.filter((w) => !jadwal.length || jadwal.includes(w)
      || isi.some((b) => p.tanggal.some((t) => p.status(b.id, b.peran, hid, t, w))));
    const pakaiWaktu = waktu.length ? waktu : p.waktuAktif;
    const santri = isi.filter((b) => b.peran !== 'Musammi').sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
    const mus = isi.find((b) => b.peran === 'Musammi') || null;
    const kodeSemua = (b: BarisBuku) => p.tanggal.flatMap((t) => pakaiWaktu.map((w) => kodeStatus(p.status(b.id, b.peran, hid, t, w))));
    const rekapS = new Map(santri.map((b) => [b, rekapKode(kodeSemua(b))]));
    const rekapM = mus ? rekapKode(kodeSemua(mus)) : null;
    const total = jumlahkan([...rekapS.values()]);
    const potongan = bagiTanggal(p.tanggal, pakaiWaktu.length, p.maksKolom);
    potongan.forEach((tgl, idx) => {
      const sel = (b: BarisBuku) => tgl.flatMap((t) => pakaiWaktu.map((w) => kodeStatus(p.status(b.id, b.peran, hid, t, w))));
      lembar.push({
        halaqahId: hid,
        halaqah: isi[0].halaqahNama,
        jenis: isi[0].halaqahJenis || h?.jenis || '',
        marhalah: h?.marhalah || isi[0].marhalah || '',
        musammi: h?.musammi?.nama || mus?.nama || '',
        tanggal: tgl, waktu: pakaiWaktu, bagian: idx + 1, jumlahBagian: potongan.length,
        santri: santri.map((b, i) => ({ no: i + 1, nama: b.nama, kelas: b.kelas, sel: sel(b), rekap: rekapS.get(b)! })),
        musammiBaris: mus && rekapM ? { no: 0, nama: mus.nama, kelas: '-', sel: sel(mus), rekap: rekapM } : null,
        total,
      });
    });
  });
  return lembar;
}

/** Singkatan waktu untuk judul kolom: "Shubuh" → "Sbh", "Ashar" → "Asr", "Isya" → "Isy", lainnya 3 huruf. */
export function singkatWaktu(w: string): string {
  const k = w.trim().toLowerCase();
  const peta: Record<string, string> = { shubuh: 'Sbh', subuh: 'Sbh', dhuha: 'Dhh', ashar: 'Asr', maghrib: 'Mgr', isya: 'Isy', dzuhur: 'Dzh', zhuhur: 'Dzh' };
  return peta[k] || w.slice(0, 3);
}
