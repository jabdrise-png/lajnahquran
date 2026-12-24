/**
 * Paket 10 · pemeriksaan impor halaqah. Satu baris file = satu santri anggota (data halaqah boleh
 * diulang atau hanya di baris pertama). Format lama (Peran / ID Anggota / Nama Anggota) tetap dibaca.
 */
import { ambilKolom, teksSel } from './excel';
import type { BarisImpor } from './pratinjauImpor';
import { cocokSantri } from './cocokSantri';

export const KOLOM_HALAQAH = ['Nama Halaqah', 'No Urut', 'Jenis', 'Marhalah', 'Waktu', "Musammi'", 'ID Santri', 'NIS Santri', 'Nama Santri'];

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
  /** Nama halaqah berjenis sama yang ditinggalkan (santri dipindahkan), bila ada. */
  pindahDari?: string | null;
  /** No urut tidak diisi di file → halaqah yang sudah ada tetap memakai no urut lamanya. */
  noUrutKosong?: boolean;
}

interface RefHalaqah {
  /** Halaqah AKTIF (yang diarsipkan tidak boleh ikut: impor tidak menulis ke halaqah arsip). */
  halaqah: { id: number; nama: string; jenis?: string | null; marhalah?: string | null; santri?: { id: number }[] }[];
  /** Nama halaqah yang diarsipkan — nama sama ditolak agar santri tidak masuk ke halaqah arsip. */
  arsip?: string[];
  musammi: { id: number; nama: string; kode?: string | null }[];
  santri: { id: number; nama: string; kode?: string | null }[];
  /** Halaqah lain tempat santri sudah aktif. Jenis sama → santri dipindahkan; jenis lain → dibiarkan. */
  halaqahSantri: Map<number, (string | { nama: string; jenis?: string | null })[]>;
  jenis: string[];
  marhalah: string[];
  waktuDariTeks: (teks: string) => string[];
}

const kecil = (t: string) => t.trim().toLowerCase();
const rapi = (t?: string | null) => String(t ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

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
    const idSantri = ambilKolom(row, 'id santri', 'id_santri');
    const idSantriLama = peran === 'santri' ? idAnggota : '';
    const waktuLama = [row.waktu1, row.waktu2, row.waktu3].map(teksSel).filter(Boolean).join(', ');
    const r = {
      nama, musammi, nis, namaSantri, idSantri, idSantriLama,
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
      "Musammi'": a.musammi || '', 'ID Santri': r.idSantri || r.idSantriLama, 'NIS Santri': r.nis, 'Nama Santri': r.namaSantri,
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
    if (!adaHalaqah && (ref.arsip || []).some((n) => kecil(n) === kecil(r.nama))) {
      pesan.push(`Nama "${r.nama}" dipakai halaqah yang sudah diarsipkan. Pulihkan halaqah itu dulu (filter Diarsipkan), atau pakai nama lain`);
    }
    if (!adaHalaqah && !a.jenis) pesan.push('Jenis wajib diisi untuk halaqah baru (cukup di salah satu baris halaqah ini)');
    const jenisTujuan = rapi(a.jenis || adaHalaqah?.jenis);
    let pindahDari: string | null = null;
    let santriId: number | null = null;
    let sudahAnggota = false;
    const cariSantri = r.nis || r.idSantri || r.idSantriLama || r.namaSantri;
    if (cariSantri) {
      // Paket 26: ID atau NIS santri (cukup salah satu); nama hanya cadangan bila tidak kembar.
      let cs = cocokSantri(ref.santri, { id: r.idSantri || r.idSantriLama, nis: r.nis, nama: r.namaSantri }, { pakaiNama: true, konteks: 'di santri aktif' });
      // File lama (kolom "ID Anggota") kadang berisi NIS, bukan ID
      if (cs.galat && !r.idSantri && r.idSantriLama && !r.nis) {
        const coba = cocokSantri(ref.santri, { nis: r.idSantriLama }, {});
        if (coba.santri) cs = coba;
      }
      if (cs.galat) pesan.push(cs.galat);
      const s = cs.santri;
      if (s) {
        santriId = s.id;
        sudahAnggota = Boolean(adaHalaqah?.santri?.some((x) => x.id === s!.id));
        if (sudahAnggota) catatan.push('Sudah anggota halaqah ini');
        const lain = (ref.halaqahSantri.get(s.id) || []).map((x) => (typeof x === 'string' ? { nama: x, jenis: null } : x))
          .filter((x) => kecil(x.nama) !== kecil(r.nama));
        const samaJenis = jenisTujuan ? lain.filter((x) => rapi(x.jenis) === jenisTujuan) : [];
        const jenisLain = lain.filter((x) => !samaJenis.includes(x));
        if (!sudahAnggota && samaJenis.length) { pindahDari = samaJenis.map((x) => x.nama).join(', '); catatan.push(`Dipindahkan dari ${pindahDari} (jenis sama)`); }
        if (jenisLain.length) catatan.push(`Tetap juga di ${jenisLain.map((x) => (x.jenis ? `${x.nama} (${x.jenis})` : x.nama)).join(', ')}`);
      }
    }

    if (pesan.length || !m) return { no: i + 2, status: 'galat', tampil, pesan };
    if (adaHalaqah) catatan.unshift('Halaqah sudah ada: data halaqah diperbarui');
    return {
      no: i + 2, status: adaHalaqah ? 'perbarui' : 'baru', tampil, pesan: catatan,
      data: {
        kunci: kecil(r.nama), halaqahId: adaHalaqah?.id ?? null, nama: r.nama, noUrut: Number(a.noUrut) || 999,
        // kolom kosong pada halaqah yang sudah ada = biarkan nilai lamanya (dulu tertimpa pilihan pertama)
        jenis: ref.jenis.find((j) => kecil(j) === kecil(a.jenis || '')) || a.jenis || adaHalaqah?.jenis || ref.jenis[0] || '',
        marhalah: ref.marhalah.find((x) => kecil(x) === kecil(a.marhalah || '')) || a.marhalah || adaHalaqah?.marhalah || ref.marhalah[0] || '',
        waktu, musammiId: m.id,
        santriId, sudahAnggota, pindahDari,
        noUrutKosong: !a.noUrut,
      },
    };
  });
}
