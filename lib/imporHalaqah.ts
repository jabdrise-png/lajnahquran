/**
 * Paket 10 · pemeriksaan impor halaqah. Satu baris file = satu santri anggota (data halaqah boleh
 * diulang atau hanya di baris pertama). Format lama (Peran / ID Anggota / Nama Anggota) tetap dibaca.
 */
import { ambilKolom, teksSel } from './excel';
import type { BarisImpor } from './pratinjauImpor';

export const KOLOM_HALAQAH = ['Nama Halaqah', 'No Urut', 'Jenis', 'Marhalah', 'Waktu', "Musammi'", 'NIS Santri', 'Nama Santri'];

export interface DataHalaqahImpor {
  /** Kunci kelompok (nama halaqah, huruf kecil). */
  kunci: string;
  halaqahId: number | null;
  nama: string;
  noUrut: number;
  jenis: string;
  marhalah: string;
  waktu: string[];
  musammiId: number;
  /** Santri yang ditambahkan (null = baris hanya data halaqah/musammi'). */
  santriId: number | null;
  sudahAnggota: boolean;
}

interface RefHalaqah {
  halaqah: { id: number; nama: string; santri?: { id: number }[] }[];
  musammi: { id: number; nama: string; kode?: string | null }[];
  santri: { id: number; nama: string; kode?: string | null }[];
  /** Nama halaqah lain tempat santri sudah aktif (untuk catatan). */
  halaqahSantri: Map<number, string[]>;
  jenis: string[];
  marhalah: string[];
  waktuDariTeks: (teks: string) => string[];
}

const kecil = (t: string) => t.trim().toLowerCase();

export function periksaHalaqah(rows: Record<string, unknown>[], ref: RefHalaqah): BarisImpor<DataHalaqahImpor>[] {
  // 1. Kumpulkan atribut halaqah per nama (boleh diisi di baris mana saja dalam kelompoknya).
  const atribut = new Map<string, { noUrut?: string; jenis?: string; marhalah?: string; waktu?: string; musammi?: string }>();
  const baca = rows.map((row) => {
    const nama = ambilKolom(row, 'nama halaqah', 'nama_halaqah');
    const peran = kecil(ambilKolom(row, 'peran'));
    const anggota = ambilKolom(row, 'nama anggota', 'nama_anggota');
    const idAnggota = ambilKolom(row, 'id anggota', 'id_anggota');
    const musammi = ambilKolom(row, "musammi'", 'musammi', 'nama musammi', 'nama_musammi') || (peran === 'musammi' ? anggota || idAnggota : '');
    const nis = ambilKolom(row, 'nis santri', 'nis');
    const namaSantri = ambilKolom(row, 'nama santri', 'nama_santri') || (peran === 'santri' ? anggota : '');
    const idSantriLama = peran === 'santri' ? idAnggota : '';
    const waktuLama = [row.waktu1, row.waktu2, row.waktu3].map(teksSel).filter(Boolean).join(', ');
    const r = {
      nama, musammi, nis, namaSantri, idSantriLama,
      noUrut: ambilKolom(row, 'no urut', 'no_urut'), jenis: ambilKolom(row, 'jenis', 'jenis_halaqah'),
      marhalah: ambilKolom(row, 'marhalah'), waktu: ambilKolom(row, 'waktu') || waktuLama,
    };
    if (nama) {
      const a = atribut.get(kecil(nama)) || {};
      (['noUrut', 'jenis', 'marhalah', 'waktu', 'musammi'] as const).forEach((k) => { if (!a[k] && r[k]) a[k] = r[k]; });
      atribut.set(kecil(nama), a);
    }
    return r;
  });

  // 2. Periksa setiap baris.
  return baca.map((r, i): BarisImpor<DataHalaqahImpor> => {
    const a = atribut.get(kecil(r.nama)) || {};
    const tampil: Record<string, string> = {
      'Nama Halaqah': r.nama, 'No Urut': a.noUrut || '', Jenis: a.jenis || '', Marhalah: a.marhalah || '', Waktu: a.waktu || '',
      "Musammi'": a.musammi || '', 'NIS Santri': r.nis || r.idSantriLama, 'Nama Santri': r.namaSantri,
    };
    const pesan: string[] = [];
    const catatan: string[] = [];
    if (!r.nama) return { no: i + 2, status: 'galat', tampil, pesan: ['Nama halaqah kosong'] };

    const m = a.musammi
      ? ref.musammi.find((x) => x.kode && kecil(x.kode) === kecil(a.musammi!)) || ref.musammi.find((x) => kecil(x.nama) === kecil(a.musammi!)) || ref.musammi.find((x) => String(x.id) === a.musammi)
      : undefined;
    if (!a.musammi) pesan.push("Musammi' halaqah belum diisi (cukup di salah satu baris halaqah ini)");
    else if (!m) pesan.push(`Musammi' "${a.musammi}" tidak ditemukan di Data Musammi'`);

    if (a.jenis && ref.jenis.length && !ref.jenis.some((j) => kecil(j) === kecil(a.jenis!))) pesan.push(`Jenis "${a.jenis}" tidak ada. Pilihan: ${ref.jenis.join(', ')}`);
    if (a.marhalah && ref.marhalah.length && !ref.marhalah.some((x) => kecil(x) === kecil(a.marhalah!))) pesan.push(`Marhalah "${a.marhalah}" tidak ada. Pilihan: ${ref.marhalah.join(', ')}`);
    const waktu = a.waktu ? ref.waktuDariTeks(a.waktu) : [];
    if (a.waktu && !waktu.length) pesan.push(`Waktu "${a.waktu}" tidak dikenali`);
    if (a.noUrut && !/^\d+$/.test(a.noUrut)) pesan.push('No urut harus angka');

    const adaHalaqah = ref.halaqah.find((h) => kecil(h.nama) === kecil(r.nama));
    let santriId: number | null = null;
    let sudahAnggota = false;
    const cariSantri = r.nis || r.idSantriLama || r.namaSantri;
    if (cariSantri) {
      let s = r.nis ? ref.santri.find((x) => x.kode && kecil(x.kode) === kecil(r.nis)) : undefined;
      if (!s && r.idSantriLama) s = ref.santri.find((x) => String(x.id) === r.idSantriLama || (x.kode && kecil(x.kode) === kecil(r.idSantriLama)));
      if (!s && r.namaSantri) {
        const cocok = ref.santri.filter((x) => kecil(x.nama) === kecil(r.namaSantri));
        if (cocok.length > 1) pesan.push(`Ada ${cocok.length} santri bernama "${r.namaSantri}"; isi NIS-nya`);
        else s = cocok[0];
      }
      if (!s && !pesan.some((x) => x.startsWith('Ada '))) pesan.push(`Santri ${r.nis ? `NIS "${r.nis}"` : `"${r.namaSantri || r.idSantriLama}"`} tidak ditemukan di santri aktif`);
      if (s) {
        santriId = s.id;
        sudahAnggota = Boolean(adaHalaqah?.santri?.some((x) => x.id === s!.id));
        if (sudahAnggota) catatan.push('Sudah anggota halaqah ini');
        const lain = (ref.halaqahSantri.get(s.id) || []).filter((n) => kecil(n) !== kecil(r.nama));
        if (lain.length) catatan.push(`Juga aktif di ${lain.join(', ')}`);
      }
    }

    if (pesan.length || !m) return { no: i + 2, status: 'galat', tampil, pesan };
    if (adaHalaqah) catatan.unshift('Halaqah sudah ada: data halaqah diperbarui');
    return {
      no: i + 2, status: adaHalaqah ? 'perbarui' : 'baru', tampil, pesan: catatan,
      data: {
        kunci: kecil(r.nama), halaqahId: adaHalaqah?.id ?? null, nama: r.nama, noUrut: Number(a.noUrut) || 999,
        jenis: ref.jenis.find((j) => kecil(j) === kecil(a.jenis || '')) || a.jenis || ref.jenis[0] || '',
        marhalah: ref.marhalah.find((x) => kecil(x) === kecil(a.marhalah || '')) || a.marhalah || ref.marhalah[0] || '',
        waktu, musammiId: m.id,
        santriId, sudahAnggota,
      },
    };
  });
}
