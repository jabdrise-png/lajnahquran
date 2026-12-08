/**
 * Daftar blok landing page = satu sumber untuk tampilan (LandingPage.blok.tsx) dan Editor Website v2.
 * Setiap jenis blok punya skema isian; editor dibuat otomatis dari skema ini.
 */
import { defaultLandingPageConfig, type SectionConfig } from '../types/landingPage';

export type JenisIsian =
  | 'teks' | 'paragraf' | 'tautan' | 'gambar' | 'ikon' | 'boolean' | 'daftarTeks'
  | { pilihan: { v: string; l: string }[] }
  | { daftar: Isian[]; judulButir: string; namaButir: string };

export interface Isian {
  k: string; l: string; jenis: JenisIsian; bantuan?: string; wajib?: boolean;
  /** Tampilkan isian hanya bila syarat terpenuhi (mis. kolom gambar saat memilih "Gambar sendiri") */
  syarat?: (d: Record<string, unknown>) => boolean;
}

export interface SkemaBlok {
  jenis: string;
  nama: string;
  ket: string;
  ikon: string; // nama ikon lucide
  isian: Isian[];
  /** Isi awal saat blok ditambahkan dari pustaka */
  contoh: () => Record<string, unknown>;
  /** Label menu atas bawaan untuk blok pertama jenis ini (data lama tanpa kolom menu) */
  menuBawaan?: string;
}

const MENU: Isian = { k: 'menu', l: 'Tautan di menu atas', jenis: 'teks', bantuan: 'Kosongkan bila blok ini tidak perlu muncul di menu.' };
const LABEL: Isian = { k: 'eyebrow', l: 'Label kecil di atas judul', jenis: 'teks' };
const JUDUL: Isian = { k: 'title', l: 'Judul', jenis: 'paragraf', wajib: true };
const DESK: Isian = { k: 'description', l: 'Deskripsi', jenis: 'paragraf' };
const TOMBOL = (k: string, l: string): Isian[] => [
  { k: `${k}Text`, l: `Teks ${l}`, jenis: 'teks' },
  { k: `${k}Link`, l: `Tautan ${l}`, jenis: 'tautan', bantuan: 'Halaman lain (mis. /login?daftar=1 untuk pendaftaran), tautan luar, atau #blok di halaman ini.' },
];
const contohDari = (id: string) => () => JSON.parse(JSON.stringify(defaultLandingPageConfig.sections.find((s) => s.id === id)?.data || {}));

export const VISUAL_FITUR = [
  { v: 'setoran', l: 'Tiruan lembar setoran' }, { v: 'posisi', l: 'Tiruan posisi hafalan' }, { v: 'telegram', l: 'Tiruan pesan Telegram' },
  { v: 'rekap', l: 'Tiruan rekap periode' }, { v: 'beranda', l: 'Tiruan beranda pimpinan' }, { v: 'gambar', l: 'Gambar sendiri' },
];

export const SKEMA: SkemaBlok[] = [
  {
    jenis: 'hero', nama: 'Hero', ket: 'Judul besar, tombol, gambar utama', ikon: 'LayoutTemplate', contoh: contohDari('hero'),
    isian: [
      { k: 'badgeText', l: 'Label kecil', jenis: 'teks' },
      { k: 'headline', l: 'Judul utama', jenis: 'paragraf', wajib: true, bantuan: 'Enter = baris baru.' },
      { k: 'sorotBarisAkhir', l: 'Baris terakhir judul berwarna', jenis: 'boolean' },
      { k: 'subheadline', l: 'Deskripsi', jenis: 'paragraf' },
      ...TOMBOL('button', 'tombol utama'),
      ...TOMBOL('secondaryButton', 'tombol kedua'),
      { k: 'trustPoints', l: 'Poin singkat di bawah tombol', jenis: 'daftarTeks' },
      { k: 'visual', l: 'Gambar di kanan', jenis: { pilihan: [{ v: 'mockup', l: 'Tiruan aplikasi + pesan wali' }, { v: 'gambar', l: 'Gambar sendiri' }] } },
      { k: 'gambar', l: 'Gambar sendiri', jenis: 'gambar', syarat: (d) => d.visual === 'gambar' },
    ],
  },
  {
    jenis: 'stats', nama: 'Angka', ket: 'Deret angka capaian', ikon: 'BarChart3', contoh: contohDari('stats'),
    isian: [{ k: 'title', l: 'Kalimat pengantar', jenis: 'paragraf' },
      { k: 'items', l: 'Angka', jenis: { daftar: [{ k: 'value', l: 'Angka', jenis: 'teks' }, { k: 'label', l: 'Keterangan', jenis: 'teks' }], judulButir: 'value', namaButir: 'angka' } }],
  },
  {
    jenis: 'features', nama: 'Kartu ikon', ket: 'Masalah, keunggulan, alasan', ikon: 'LayoutGrid', contoh: contohDari('features'),
    isian: [LABEL, JUDUL, DESK, MENU,
      { k: 'features', l: 'Kartu', jenis: { daftar: [{ k: 'icon', l: 'Ikon', jenis: 'ikon' }, { k: 'title', l: 'Judul', jenis: 'teks' }, { k: 'description', l: 'Deskripsi', jenis: 'paragraf' }], judulButir: 'title', namaButir: 'kartu' } }],
  },
  {
    jenis: 'comparison', nama: 'Sebelum & sesudah', ket: 'Dua kolom perbandingan', ikon: 'Columns2', contoh: contohDari('comparison'),
    isian: [LABEL, JUDUL, { k: 'beforeLabel', l: 'Judul kolom kiri', jenis: 'teks' }, { k: 'afterLabel', l: 'Judul kolom kanan', jenis: 'teks' }, MENU,
      { k: 'rows', l: 'Baris', jenis: { daftar: [{ k: 'before', l: 'Sebelum', jenis: 'teks' }, { k: 'after', l: 'Sesudah', jenis: 'teks' }], judulButir: 'after', namaButir: 'baris' } }],
  },
  {
    jenis: 'steps', nama: 'Langkah', ket: 'Urutan bernomor', ikon: 'ListOrdered', contoh: contohDari('steps'), menuBawaan: 'Cara kerja',
    isian: [LABEL, JUDUL, DESK, MENU,
      { k: 'items', l: 'Langkah', jenis: { daftar: [{ k: 'title', l: 'Judul', jenis: 'teks' }, { k: 'description', l: 'Deskripsi', jenis: 'paragraf' }], judulButir: 'title', namaButir: 'langkah' } }],
  },
  {
    jenis: 'details', nama: 'Baris fitur', ket: 'Teks + gambar, bersusun', ikon: 'Images', contoh: contohDari('details'), menuBawaan: 'Fitur',
    isian: [LABEL, JUDUL, DESK, MENU,
      { k: 'items', l: 'Baris fitur', jenis: { daftar: [
        { k: 'label', l: 'Label kecil', jenis: 'teks' }, { k: 'title', l: 'Judul', jenis: 'teks' }, { k: 'description', l: 'Deskripsi', jenis: 'paragraf' },
        { k: 'bullets', l: 'Poin', jenis: 'daftarTeks' }, { k: 'visual', l: 'Gambar', jenis: { pilihan: VISUAL_FITUR } },
        { k: 'imageUrl', l: 'Gambar sendiri', jenis: 'gambar', syarat: (d) => d.visual === 'gambar' || (!d.visual && !!d.imageUrl) },
      ], judulButir: 'title', namaButir: 'baris' } }],
  },
  {
    jenis: 'audience', nama: 'Untuk siapa', ket: 'Kartu peran dengan poin', ikon: 'Users', contoh: contohDari('audience'), menuBawaan: 'Untuk siapa',
    isian: [LABEL, JUDUL, MENU,
      { k: 'items', l: 'Peran', jenis: { daftar: [{ k: 'title', l: 'Peran', jenis: 'teks' }, { k: 'description', l: 'Deskripsi', jenis: 'paragraf' }, { k: 'bullets', l: 'Poin', jenis: 'daftarTeks' }], judulButir: 'title', namaButir: 'peran' } }],
  },
  {
    jenis: 'security', nama: 'Teks + kartu', ket: 'Penjelasan di kiri, kartu di kanan', ikon: 'ShieldCheck', contoh: contohDari('security'),
    isian: [LABEL, JUDUL, DESK, MENU,
      { k: 'items', l: 'Kartu', jenis: { daftar: [{ k: 'title', l: 'Judul', jenis: 'teks' }, { k: 'description', l: 'Deskripsi', jenis: 'paragraf' }], judulButir: 'title', namaButir: 'kartu' } }],
  },
  {
    jenis: 'testimonials', nama: 'Testimoni', ket: 'Kutipan pengguna, latar gelap', ikon: 'Quote', contoh: contohDari('testimonials'),
    isian: [LABEL, JUDUL, MENU,
      { k: 'testimonials', l: 'Testimoni', jenis: { daftar: [{ k: 'quote', l: 'Kutipan', jenis: 'paragraf' }, { k: 'name', l: 'Nama', jenis: 'teks' }, { k: 'role', l: 'Peran & lembaga', jenis: 'teks' }], judulButir: 'name', namaButir: 'testimoni' } }],
  },
  {
    jenis: 'pricing', nama: 'Harga', ket: 'Paket & tombol', ikon: 'BadgeDollarSign', contoh: contohDari('pricing'), menuBawaan: 'Harga',
    isian: [LABEL, JUDUL, DESK, MENU,
      { k: 'plans', l: 'Paket', jenis: { daftar: [
        { k: 'name', l: 'Nama paket', jenis: 'teks' }, { k: 'capacityLabel', l: 'Keterangan di bawah nama', jenis: 'teks' },
        { k: 'currency', l: 'Mata uang', jenis: 'teks' }, { k: 'price', l: 'Harga', jenis: 'teks' }, { k: 'period', l: 'Per', jenis: 'teks' },
        { k: 'yearlyText', l: 'Keterangan harga tahunan', jenis: 'teks' }, { k: 'features', l: 'Isi paket', jenis: 'daftarTeks' },
        { k: 'buttonText', l: 'Teks tombol', jenis: 'teks' }, { k: 'buttonLink', l: 'Tautan tombol', jenis: 'tautan' },
        { k: 'isRecommended', l: 'Paket unggulan (bingkai biru)', jenis: 'boolean' }, { k: 'recommendedLabel', l: 'Label unggulan', jenis: 'teks' },
      ], judulButir: 'name', namaButir: 'paket' } }],
  },
  {
    jenis: 'guarantee', nama: 'Kotak penting', ket: 'Garansi atau satu pesan penting', ikon: 'ShieldCheck', contoh: contohDari('guarantee'),
    isian: [{ k: 'title', l: 'Judul', jenis: 'teks', wajib: true }, DESK],
  },
  {
    jenis: 'onboarding', nama: 'Linimasa', ket: 'Tahapan mulai', ikon: 'Milestone', contoh: contohDari('onboarding'),
    isian: [LABEL, JUDUL, DESK, MENU,
      { k: 'items', l: 'Tahap', jenis: { daftar: [{ k: 'when', l: 'Waktu', jenis: 'teks' }, { k: 'title', l: 'Judul', jenis: 'teks' }, { k: 'description', l: 'Deskripsi', jenis: 'paragraf' }], judulButir: 'title', namaButir: 'tahap' } }],
  },
  {
    jenis: 'faq', nama: 'Tanya jawab', ket: 'Pertanyaan & jawaban', ikon: 'HelpCircle', contoh: contohDari('faq'), menuBawaan: 'Tanya jawab',
    isian: [LABEL, JUDUL, MENU,
      { k: 'items', l: 'Pertanyaan', jenis: { daftar: [{ k: 'question', l: 'Pertanyaan', jenis: 'teks' }, { k: 'answer', l: 'Jawaban', jenis: 'paragraf' }], judulButir: 'question', namaButir: 'pertanyaan' } }],
  },
  {
    jenis: 'cta', nama: 'Ajakan', ket: 'Kotak biru dengan tombol', ikon: 'Megaphone', contoh: contohDari('cta'),
    isian: [JUDUL, DESK, ...TOMBOL('button', 'tombol utama'), ...TOMBOL('secondaryButton', 'tombol kedua'), { k: 'note', l: 'Catatan kecil di bawah tombol', jenis: 'teks' }],
  },
  {
    jenis: 'teks', nama: 'Teks bebas', ket: 'Judul dan paragraf', ikon: 'Type', menuBawaan: undefined,
    contoh: () => ({ eyebrow: '', title: 'Judul bagian', body: 'Tulis paragraf di sini.\n\nBaris kosong = paragraf baru.', rata: 'kiri' }),
    isian: [LABEL, JUDUL, { k: 'body', l: 'Isi', jenis: 'paragraf' }, MENU,
      { k: 'rata', l: 'Perataan', jenis: { pilihan: [{ v: 'kiri', l: 'Kiri' }, { v: 'tengah', l: 'Tengah' }] } }],
  },
  {
    jenis: 'galeri', nama: 'Galeri', ket: 'Kumpulan gambar', ikon: 'GalleryHorizontal',
    contoh: () => ({ eyebrow: '', title: 'Galeri', items: [{ imageUrl: '/landing/fitur-setoran.webp', caption: 'Lembar setoran' }, { imageUrl: '/landing/fitur-laporan.webp', caption: 'Laporan periode' }, { imageUrl: '/landing/fitur-harian.webp', caption: 'Ringkasan harian' }] }),
    isian: [LABEL, JUDUL, MENU,
      { k: 'items', l: 'Gambar', jenis: { daftar: [{ k: 'imageUrl', l: 'Gambar', jenis: 'gambar' }, { k: 'caption', l: 'Keterangan', jenis: 'teks' }], judulButir: 'caption', namaButir: 'gambar' } }],
  },
  {
    jenis: 'video', nama: 'Video', ket: 'Video YouTube tertanam', ikon: 'PlaySquare',
    contoh: () => ({ eyebrow: '', title: 'Lihat cara kerjanya', description: '', url: '' }),
    isian: [LABEL, JUDUL, DESK, { k: 'url', l: 'Tautan YouTube', jenis: 'tautan' }, MENU],
  },
];

export const skemaDari = (jenis: string) => SKEMA.find((s) => s.jenis === jenis);

/** Blok baru dari pustaka: id unik, isi contoh. */
export function blokBaru(jenis: string, ada: SectionConfig[]): SectionConfig {
  const sk = skemaDari(jenis);
  let id = jenis;
  let n = 2;
  while (ada.some((s) => s.id === id)) id = `${jenis}-${n++}`;
  const data = sk ? sk.contoh() : {};
  if (ada.some((s) => s.type === jenis) && 'menu' in data) data.menu = '';
  return { id, type: jenis, isVisible: true, data };
}

/** Label menu atas suatu blok (data lama tanpa kolom menu memakai bawaan untuk blok pertama jenisnya). */
export function menuBlok(sec: SectionConfig, semua: SectionConfig[]): string {
  const d = (sec.data || {}) as Record<string, unknown>;
  if (typeof d.menu === 'string') return d.menu.trim();
  const pertama = semua.find((s) => s.type === sec.type);
  return pertama?.id === sec.id ? skemaDari(sec.type)?.menuBawaan || '' : '';
}

/** Isian wajib yang masih kosong, untuk validasi sebelum simpan/terbit. */
export function isianKosong(sec: SectionConfig): string[] {
  const sk = skemaDari(sec.type);
  if (!sk) return [];
  const d = (sec.data || {}) as Record<string, unknown>;
  return sk.isian.filter((i) => i.wajib && !String(d[i.k] ?? '').trim()).map((i) => i.l);
}
