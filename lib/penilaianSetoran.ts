/**
 * Paket 40 (Tahap 1) · Komponen penilaian setoran yang diatur Admin.
 *
 * - Komponen per kelompok setoran: 'ziyadah' (jenis yang menambah hafalan) dan 'murojaah' (jenis murojaah:
 *   murojaah, sabqi, tamkin, manzil, …). Komponen & batasnya per kelompok; daftar predikat satu untuk lembaga.
 * - Jenis komponen (hanya kelancaran yang masuk laporan; rincian komponen tampil di setoran):
 *     kesalahan : hitungan (mis. Khoto kabir, Khoto shoghir, Jali, Khafi). Menentukan predikat.
 *     kualitas  : nilai pada skala buatan Admin (mis. Tajwid 1–5). Tidak menentukan predikat.
 *     yatidak   : ya/tidak (mis. Sudah murojaah sebelum setoran).
 * - Predikat: baris pertama (urut) yang semua batas kesalahannya terpenuhi; batas dihitung per halaman atau
 *   per setoran sesuai satuan komponen. Selebihnya baris "ulang" (Rasib).
 * - Tiap predikat punya nilai angka (mis. Mumtaz 95). Laporan merata-rata nilai per setoran (Rasib ikut),
 *   lalu mengubah rata-rata kembali ke predikat lewat rentang otomatis (titik tengah antara dua nilai).
 */

export type KelompokSetoran = 'ziyadah' | 'murojaah';
export type JenisKomponen = 'kesalahan' | 'kualitas' | 'yatidak';

export interface PilihanSkala {
  label: string;
  nilai: number;
}

export interface KomponenPenilaian {
  id: string;
  kelompok: KelompokSetoran;
  nama: string;
  jenis: JenisKomponen;
  /** Untuk 'kesalahan': batas dihitung per halaman (bawaan) atau per setoran. */
  satuan?: 'per_halaman' | 'per_setoran';
  /** Untuk 'kualitas': pilihan skala, dari terbaik ke terendah. */
  skala?: PilihanSkala[];
  urutan: number;
  aktif: boolean;
  /** Komponen bawaan (khoto kabir/shoghir): dipakai membaca setoran lama. */
  kode?: 'kabir' | 'shoghir' | null;
  /** Diisi di Form Evaluasi halaqah mode rekap, sekali per periode (bawaan: ya). */
  diRekap?: boolean;
  /** Jumlah setoran yang sudah memakai komponen ini (komponen terpakai hanya bisa diarsipkan). */
  dipakai?: number;
}

/** Satu daftar untuk seluruh lembaga; batasnya per komponen, jadi ziyadah & murojaah boleh berbeda. */
export interface PredikatKelancaran {
  id: string;
  nama: string;
  /** Nilai angka 0–100 untuk laporan. */
  nilai: number;
  /** Batas per komponen kesalahan (id komponen → maks.; null/kosong = tanpa batas). */
  batas: Record<string, number | null>;
  /** Baris "selebihnya": setoran diulang (Rasib). */
  ulang: boolean;
  urutan: number;
}

/** Nilai komponen pada satu setoran: id komponen → angka (kesalahan), nilai skala (kualitas), 1/0 (ya/tidak). */
export type NilaiKomponen = Record<string, number | null | undefined>;

export const LABEL_JENIS: Record<JenisKomponen, string> = {
  kesalahan: 'Hitungan kesalahan',
  kualitas: 'Nilai kualitas',
  yatidak: 'Ya / tidak',
};

export const SKALA_1_5: PilihanSkala[] = [
  { label: '5', nilai: 5 }, { label: '4', nilai: 4 }, { label: '3', nilai: 3 }, { label: '2', nilai: 2 }, { label: '1', nilai: 1 },
];

const bulat = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

/** Predikat dari nilai komponen kesalahan. `halaman` minimal dianggap 1 (setoran di bawah satu halaman). */
export function hitungPredikatKomponen(
  predikat: PredikatKelancaran[],
  komponen: KomponenPenilaian[],
  nilai: NilaiKomponen,
  halaman: number,
): PredikatKelancaran | null {
  const urut = [...predikat].sort((a, b) => a.urutan - b.urutan);
  const kesalahan = komponen.filter((k) => k.jenis === 'kesalahan' && k.aktif);
  const hal = Math.max(1, Number(halaman) || 1);
  if (!kesalahan.length) return null; // tanpa hitungan kesalahan, predikat dipilih musammi'
  for (const p of urut) {
    if (p.ulang) continue;
    const lolos = kesalahan.every((k) => {
      const maks = p.batas[k.id];
      if (maks === null || maks === undefined) return true;
      const faktor = (k.satuan || 'per_halaman') === 'per_halaman' ? hal : 1;
      return (Number(nilai[k.id]) || 0) <= maks * faktor + 1e-9;
    });
    if (lolos) return p;
  }
  return urut.find((p) => p.ulang) || null;
}

export interface Rentang {
  nama: string;
  nilai: number;
  dari: number;
  sampai: number;
  ulang: boolean;
}

/** Rentang laporan otomatis: batas bawah = titik tengah antara nilai predikat ini dan predikat di bawahnya. */
export function rentangPredikat(predikat: PredikatKelancaran[]): Rentang[] {
  const urut = [...predikat].sort((a, b) => b.nilai - a.nilai);
  return urut.map((p, i) => {
    const bawah = urut[i + 1];
    const atas = urut[i - 1];
    const dari = bawah ? Math.ceil((p.nilai + bawah.nilai) / 2) : 0;
    const sampai = atas ? Math.ceil((p.nilai + atas.nilai) / 2) - 1 : 100;
    return { nama: p.nama, nilai: p.nilai, dari, sampai, ulang: p.ulang };
  });
}

/** Predikat untuk sebuah nilai rata-rata (mis. 87,5 → Jayyid Jiddan). Sama dengan fn_predikat_dari_nilai. */
export function predikatDariNilai(predikat: PredikatKelancaran[], nilai: number | null): string | null {
  if (nilai === null || Number.isNaN(nilai)) return null;
  const r = rentangPredikat(predikat).find((x) => nilai >= x.dari);
  return r ? r.nama : null;
}

export interface RingkasanKelancaran {
  jumlah: number;
  /** Rata-rata nilai; null bila belum ada kelancaran. */
  nilaiRata: number | null;
  predikat: string | null;
  sebaran: { nama: string; jumlah: number }[];
}

/** Nilai kelancaran satu rekap: rata-rata setoran (mode harian), atau nilai predikat yang dipilih (mode rekap). */
export function nilaiKelancaran(r: { kelancaran?: string | null; kelancaran_nilai?: number | string | null }, predikat: PredikatKelancaran[]): number | null {
  if (!r.kelancaran) return null;
  const n = r.kelancaran_nilai;
  if (n !== null && n !== undefined && n !== '' && Number.isFinite(Number(n))) return Number(n);
  return predikat.find((p) => p.nama === r.kelancaran)?.nilai ?? null;
}

/** Ringkasan kelancaran sekelompok rekap santri (satu halaqah atau satu lembaga). */
export function ringkasKelancaran(rekap: { kelancaran?: string | null; kelancaran_nilai?: number | string | null }[], predikat: PredikatKelancaran[]): RingkasanKelancaran {
  const isi = rekap.map((r) => ({ nama: r.kelancaran, n: nilaiKelancaran(r, predikat) })).filter((x): x is { nama: string; n: number } => x.n !== null);
  const nilaiRata = isi.length ? bulat(isi.reduce((t, x) => t + x.n, 0) / isi.length) : null;
  const nilaiPred = (nama: string) => predikat.find((p) => p.nama === nama)?.nilai ?? -1;
  const sebaran = [...new Set(isi.map((x) => x.nama))].sort((a, b) => nilaiPred(b) - nilaiPred(a))
    .map((nama) => ({ nama, jumlah: isi.filter((x) => x.nama === nama).length }));
  return { jumlah: isi.length, nilaiRata, predikat: predikatDariNilai(predikat, nilaiRata), sebaran };
}

/** "Jayyid Jiddan (87,5)"; nilai hanya ditulis bila ada. */
export const teksKelancaran = (nama: string | null | undefined, nilai: number | null | undefined, kosong = '-') =>
  (nama ? `${nama}${nilai === null || nilai === undefined ? '' : ` (${nilai.toLocaleString('id-ID', { maximumFractionDigits: 1 })})`}` : kosong);

/** Komponen yang diisi di satu tempat: setoran harian atau Form Evaluasi mode rekap. */
export const komponenDi = (komponen: KomponenPenilaian[], kelompok: KelompokSetoran, mode: 'harian' | 'rekap') =>
  komponen.filter((k) => k.aktif && k.kelompok === kelompok && (mode === 'harian' ? true : k.jenis !== 'kesalahan' && k.diRekap !== false))
    .sort((a, b) => a.urutan - b.urutan);

/** Nilai satu komponen sebagai teks: kesalahan = angka, kualitas = label skala, ya/tidak = Ya/Tidak. */
export function teksNilaiKomponen(k: KomponenPenilaian, v: number | null | undefined): string {
  if (v === null || v === undefined) return '–';
  if (k.jenis === 'yatidak') return v === 1 ? 'Ya' : 'Tidak';
  if (k.jenis === 'kualitas') return k.skala?.find((s) => s.nilai === v)?.label || v.toLocaleString('id-ID');
  return v.toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

/** Ringkasan satu setoran untuk daftar: "Lahn jali 0 · Lahn khafi 1 · Tajwid 4". */
export const ringkasNilai = (komponen: KomponenPenilaian[], nilai: NilaiKomponen): string =>
  [...komponen].sort((a, b) => a.urutan - b.urutan)
    .filter((k) => nilai[k.id] !== null && nilai[k.id] !== undefined)
    .map((k) => `${k.nama} ${teksNilaiKomponen(k, nilai[k.id]).replace(/^(Ya|Tidak)$/, (x) => x.toLowerCase())}`).join(' · ');

/** Saran pemetaan jawaban isian lama → predikat, berdasarkan kemiripan nama (tanpa huruf besar/spasi). */
export function saranPemetaan(jawaban: string[], predikat: PredikatKelancaran[]): Record<string, string | null> {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const peta: Record<string, string | null> = {};
  for (const j of jawaban) {
    const cocok = predikat.find((p) => norm(p.nama) === norm(j));
    peta[j] = cocok ? cocok.nama : null;
  }
  return peta;
}

// ───────────────────────── Dari database ─────────────────────────
/** Dipakai bila tabel setoran_komponen belum ada (migrasi belum dijalankan): sama dengan aturan lama. */
export const KOMPONEN_BAWAAN: KomponenPenilaian[] = (['ziyadah', 'murojaah'] as const).flatMap((kelompok) => ([['kabir', 'Khoto kabir'], ['shoghir', 'Khoto shoghir']] as const)
  .map(([kode, nama], i) => ({ id: `${kelompok}-${kode}`, kelompok, kode, nama, jenis: 'kesalahan' as const, satuan: 'per_halaman' as const, urutan: i + 1, aktif: true })));
/** Komponen sudah dari database (bukan cadangan) → isian dikirim sebagai p_nilai. */
export const komponenDariServer = (k: KomponenPenilaian[]) => k.length > 0 && !k.some((x) => x.id === 'ziyadah-kabir');

interface BarisKomponen {
  id: string; kelompok: KelompokSetoran; kode?: 'kabir' | 'shoghir' | null; nama: string; jenis: JenisKomponen;
  satuan?: 'per_halaman' | 'per_setoran'; skala?: PilihanSkala[] | null; urutan?: number; aktif?: boolean; di_rekap?: boolean;
}
export const komponenDariDb = (baris: unknown): KomponenPenilaian => { const r = baris as BarisKomponen; return ({
  id: String(r.id), kelompok: r.kelompok, kode: r.kode ?? null, nama: r.nama, jenis: r.jenis, satuan: r.satuan || 'per_halaman',
  ...(r.jenis === 'kualitas' ? { skala: (r.skala || []).map((s) => ({ label: String(s.label), nilai: Number(s.nilai) })) } : {}),
  urutan: Number(r.urutan) || 0, aktif: r.aktif !== false, diRekap: r.di_rekap !== false,
}); };

const NILAI_BAWAAN: Record<string, number> = { mumtaz: 95, 'jayyid jiddan': 85, jayyid: 75, maqbul: 65, rasib: 50 };
interface BarisAturan {
  id?: string; predicate: string; sort_order: number; is_repeat: boolean; is_active?: boolean; nilai?: number | string | null;
  batas?: Record<string, number | null> | null; max_major?: number | null; max_minor?: number | null;
}
/** Daftar predikat aktif dari fluency_rules (baris lama tanpa nilai/batas memakai aturan khoto lama). */
export function predikatDariAturan(aturan: BarisAturan[], komponen: KomponenPenilaian[]): PredikatKelancaran[] {
  return aturan.filter((r) => r.is_active !== false)
    .sort((a, b) => Number(a.is_repeat) - Number(b.is_repeat) || a.sort_order - b.sort_order)
    .map((r, i) => {
      const batas: Record<string, number | null> = { ...(r.batas || {}) };
      if (!r.is_repeat && (r.batas === undefined || r.batas === null)) {
        komponen.forEach((k) => { const m = k.kode === 'kabir' ? r.max_major : k.kode === 'shoghir' ? r.max_minor : null; if (m !== null && m !== undefined) batas[k.id] = Number(m); });
      }
      const nilai = r.nilai === null || r.nilai === undefined ? NILAI_BAWAAN[String(r.predicate).toLowerCase()] ?? (r.is_repeat ? 50 : Math.max(55, 95 - 7 * i)) : Number(r.nilai);
      return { id: String(r.id || r.predicate), nama: r.predicate, nilai, batas, ulang: Boolean(r.is_repeat), urutan: i + 1 };
    });
}

/** Kelompok komponen untuk satu jenis setoran: yang menghitung murojaah → murojaah, selain itu ziyadah. */
export const kelompokJenis = (k?: { counts_as_murojaah?: boolean; adds_memorization?: boolean } | null): KelompokSetoran =>
  (k?.counts_as_murojaah && !k.adds_memorization ? 'murojaah' : 'ziyadah');

interface BarisNilai { nilai_komponen?: NilaiKomponen | null; kelompok?: KelompokSetoran; kesalahan_kabir?: number | null; kesalahan_shoghir?: number | null }
/** Isi komponen satu setoran; setoran lama dibaca dari khoto kabir/shoghir. */
export function nilaiSetoran(r: BarisNilai, komponen: KomponenPenilaian[]): NilaiKomponen {
  if (r.nilai_komponen) return r.nilai_komponen;
  return Object.fromEntries(komponen.filter((k) => k.kode && k.kelompok === (r.kelompok || 'ziyadah'))
    .map((k) => [k.id, Number(k.kode === 'kabir' ? r.kesalahan_kabir : r.kesalahan_shoghir) || 0]));
}
export const teksPenilaian = (r: BarisNilai, komponen: KomponenPenilaian[]) => ringkasNilai(komponen, nilaiSetoran(r, komponen)) || '-';

// ───────────────────────── Templat siap pakai ─────────────────────────
export interface TemplatPenilaian {
  kode: string;
  nama: string;
  ket: string;
  komponen: Omit<KomponenPenilaian, 'id' | 'kelompok' | 'urutan' | 'aktif'>[];
  /** Predikat: nama, nilai, batas per indeks komponen kesalahan (urut sesuai komponen di atas). */
  predikat: { nama: string; nilai: number; batas: (number | null)[]; ulang?: boolean }[];
}

export const TEMPLAT_PENILAIAN: TemplatPenilaian[] = [
  {
    kode: 'kabir_shoghir',
    nama: 'Khoto kabir & shoghir',
    ket: 'Bawaan aplikasi, sama seperti sebelumnya.',
    komponen: [
      { nama: 'Khoto kabir', jenis: 'kesalahan', satuan: 'per_halaman' },
      { nama: 'Khoto shoghir', jenis: 'kesalahan', satuan: 'per_halaman' },
    ],
    predikat: [
      { nama: 'Mumtaz', nilai: 95, batas: [0, 1] },
      { nama: 'Jayyid Jiddan', nilai: 85, batas: [1, 2] },
      { nama: 'Jayyid', nilai: 75, batas: [2, 3] },
      { nama: 'Maqbul', nilai: 65, batas: [3, 5] },
      { nama: 'Rasib', nilai: 50, batas: [], ulang: true },
    ],
  },
  {
    kode: 'jali_khafi',
    nama: 'Lahn jali & khafi',
    ket: 'Kesalahan jelas (jali) dan samar (khafi).',
    komponen: [
      { nama: 'Lahn jali', jenis: 'kesalahan', satuan: 'per_halaman' },
      { nama: 'Lahn khafi', jenis: 'kesalahan', satuan: 'per_halaman' },
    ],
    predikat: [
      { nama: 'Mumtaz', nilai: 95, batas: [0, 1] },
      { nama: 'Jayyid Jiddan', nilai: 85, batas: [1, 2] },
      { nama: 'Jayyid', nilai: 75, batas: [2, 3] },
      { nama: 'Maqbul', nilai: 65, batas: [3, 5] },
      { nama: 'Rasib', nilai: 50, batas: [], ulang: true },
    ],
  },
  {
    kode: 'lancar_cukup_hancur',
    nama: 'Lancar · Cukup · Hancur',
    ket: 'Tiga tingkat kelancaran dengan satu hitungan kesalahan.',
    komponen: [{ nama: 'Kesalahan', jenis: 'kesalahan', satuan: 'per_halaman' }],
    predikat: [
      { nama: 'Lancar', nilai: 90, batas: [1] },
      { nama: 'Cukup', nilai: 70, batas: [3] },
      { nama: 'Hancur', nilai: 40, batas: [], ulang: true },
    ],
  },
];
