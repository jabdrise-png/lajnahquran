/**
 * Paket 14 · Kop surat & blok tanda tangan Laporan Lembaga.
 *  - Disimpan di tabel kop_laporan lewat rpc_simpan_kop_laporan (tidak ikut dimuat saat aplikasi dibuka).
 *  - Dua cara: "susun" (logo + baris teks + garis) atau "gambar" (unggah kop jadi).
 *  - Gambar diperkecil di peramban sebelum disimpan (lihat kecilkanGambar).
 */
import type { jsPDF } from 'jspdf';

export interface KopSurat {
  mode: 'susun' | 'gambar';
  logo_kiri: string | null;
  logo_kanan: string | null;
  /** baris atas, mis. nama yayasan */
  atas: string;
  /** nama lembaga (paling besar) */
  nama: string;
  /** baris tambahan, mis. "Lajnah Al-Qur'an" atau nomor izin */
  sub: string;
  alamat: string;
  kontak: string;
  garis: 'ganda' | 'tunggal' | 'tanpa';
  warna: string;
  gambar: string | null;
}
export interface PenandaTangan { jabatan: string; nama: string; keterangan: string; ttd: string | null }
export interface TandaTanganLaporan { aktif: boolean; kota: string; penanda: PenandaTangan[] }
export interface DataKopLaporan { kop: KopSurat; ttd: TandaTanganLaporan }

export const KOP_BAWAAN: KopSurat = {
  mode: 'susun', logo_kiri: null, logo_kanan: null, atas: '', nama: '', sub: '', alamat: '', kontak: '', garis: 'ganda', warna: '#1e3a8a', gambar: null,
};
export const TTD_BAWAAN: TandaTanganLaporan = {
  aktif: true, kota: '',
  penanda: [
    { jabatan: 'Mengetahui,\nMudir', nama: '', keterangan: '', ttd: null },
    { jabatan: "Ketua Lajnah Al-Qur'an", nama: '', keterangan: '', ttd: null },
  ],
};

const teks = (v: unknown, maks = 160) => (typeof v === 'string' ? v.slice(0, maks) : '');
const gambarSah = (v: unknown) => (typeof v === 'string' && /^data:image\/(png|jpeg|jpg|webp);base64,/.test(v) ? v : null);

/** Rapikan data dari server (nilai lama/rusak tidak membuat PDF gagal). */
export function normalisasiKop(v: unknown, namaLembaga = ''): DataKopLaporan {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const k = (o.kop && typeof o.kop === 'object' ? o.kop : {}) as Record<string, unknown>;
  const t = (o.ttd && typeof o.ttd === 'object' ? o.ttd : {}) as Record<string, unknown>;
  const penanda = Array.isArray(t.penanda) ? t.penanda.slice(0, 3).map((p) => {
    const q = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
    return { jabatan: teks(q.jabatan, 80), nama: teks(q.nama, 80), keterangan: teks(q.keterangan, 60), ttd: gambarSah(q.ttd) };
  }) : TTD_BAWAAN.penanda;
  return {
    kop: {
      mode: k.mode === 'gambar' ? 'gambar' : 'susun',
      logo_kiri: gambarSah(k.logo_kiri), logo_kanan: gambarSah(k.logo_kanan),
      atas: teks(k.atas), nama: teks(k.nama) || namaLembaga, sub: teks(k.sub), alamat: teks(k.alamat, 240), kontak: teks(k.kontak, 200),
      garis: k.garis === 'tunggal' || k.garis === 'tanpa' ? k.garis : 'ganda',
      warna: typeof k.warna === 'string' && /^#[0-9a-f]{6}$/i.test(k.warna) ? k.warna : KOP_BAWAAN.warna,
      gambar: gambarSah(k.gambar),
    },
    ttd: { aktif: t.aktif !== false, kota: teks(t.kota, 60), penanda },
  };
}

/** Kop berisi sesuatu yang layak dicetak? */
export const kopTerisi = (k: KopSurat) => (k.mode === 'gambar' ? !!k.gambar : !!(k.nama || k.atas || k.alamat || k.logo_kiri));

/**
 * Perkecil gambar unggahan di peramban: sisi terpanjang ≤ maks px.
 * PNG dipertahankan (logo transparan); foto/kop jadi → JPEG 0,85.
 */
export async function kecilkanGambar(file: Blob, maks: number, jenis: 'png' | 'jpeg' = 'png'): Promise<string> {
  if (!/^image\/(png|jpeg|jpg|webp|svg\+xml|gif)$/.test(file.type)) throw new Error('Gunakan gambar PNG, JPG, atau WEBP.');
  if (file.size > 8 * 1024 * 1024) throw new Error('Ukuran gambar maksimal 8 MB.');
  // SVG/GIF digambar ulang ke kanvas lalu disimpan sebagai PNG/JPEG
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, gagal) => {
      const i = new Image(); i.onload = () => ok(i); i.onerror = () => gagal(new Error('Gambar tidak bisa dibaca.')); i.src = url;
    });
    const skala = Math.min(1, maks / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * skala); c.height = Math.round(img.height * skala);
    const ctx = c.getContext('2d')!;
    if (jenis === 'jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL(jenis === 'jpeg' ? 'image/jpeg' : 'image/png', 0.85);
  } finally { URL.revokeObjectURL(url); }
}

/** Ubah tautan berbagi Google Drive menjadi tautan gambar langsung. */
export function rapikanUrlGambar(url: string): string {
  const u = url.trim();
  const drive = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]{20,})/);
  if (drive) return `https://drive.google.com/thumbnail?id=${drive[1]}&sz=w2000`;
  return u;
}

/**
 * Ambil gambar dari URL lalu salin sebagai data (agar PDF tidak bergantung pada situs lain
 * dan tetap tercetak walau tautannya berubah). Gagal bila situs menolak diambil (CORS).
 */
export async function ambilGambarDariUrl(url: string, maks: number, jenis: 'png' | 'jpeg' = 'png'): Promise<string> {
  const u = rapikanUrlGambar(url);
  if (!/^https:\/\//i.test(u)) throw new Error('Alamat gambar harus diawali https://');
  let r: Response;
  try { r = await fetch(u, { mode: 'cors', credentials: 'omit' }); } catch {
    throw new Error('Gambar tidak bisa diambil dari alamat itu (situsnya menolak). Unduh gambarnya, lalu pakai "Unggah".');
  }
  if (!r.ok) throw new Error(`Gambar tidak ditemukan (kode ${r.status}). Periksa alamatnya.`);
  const b = await r.blob();
  if (!b.type.startsWith('image/')) throw new Error('Alamat itu bukan gambar. Pastikan tautan langsung ke file gambar (.png/.jpg).');
  return kecilkanGambar(b, maks, jenis);
}

// ------------------------------------------------------------------ PDF
const formatGambar = (d: string) => (/^data:image\/png/.test(d) ? 'PNG' : /^data:image\/webp/.test(d) ? 'WEBP' : 'JPEG');
const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** Ukuran asli gambar (px) dari jsPDF; dipakai menjaga rasio. */
function rasio(doc: jsPDF, d: string): number {
  try { const p = doc.getImageProperties(d); return p.width / p.height; } catch { return 1; }
}

/** Gambar kop di atas halaman. Mengembalikan y (mm) di bawah kop. */
export function gambarKopPdf(doc: jsPDF, kop: KopSurat, x: number, y: number, w: number): number {
  if (kop.mode === 'gambar' && kop.gambar) {
    const r = rasio(doc, kop.gambar);
    let iw = w; let ih = iw / r;
    if (ih > 38) { ih = 38; iw = ih * r; }
    doc.addImage(kop.gambar, formatGambar(kop.gambar), x + (w - iw) / 2, y, iw, ih, undefined, 'FAST');
    return y + ih + 3;
  }
  const tinggiLogo = 21;
  const tengah = x + w / 2;
  // lebar teks: di antara logo (simetris agar tetap di tengah)
  const lebarTeks = w - 2 * (tinggiLogo + 8);
  const mmPerPt = 0.3528;
  /**
   * Tulis satu bagian kop: dibungkus ke beberapa baris bila panjang (kertas tegak),
   * dan ukuran huruf diperkecil bertahap (sampai `min`) agar paling banyak `maksBaris` baris.
   * Mengembalikan y setelah bagian itu.
   */
  const tulis = (teks: string, ukuran: number, tebal: boolean, yy: number, min: number, maksBaris: number) => {
    doc.setFont('helvetica', tebal ? 'bold' : 'normal');
    let u = ukuran; let baris: string[];
    for (;;) {
      doc.setFontSize(u);
      baris = doc.splitTextToSize(teks, lebarTeks) as string[];
      if (baris.length <= maksBaris || u <= min) break;
      u -= 0.5;
    }
    const tinggiBaris = u * mmPerPt * 1.18;
    const yAwal = yy + u * mmPerPt * 0.8; // garis dasar baris pertama
    baris.forEach((b, i) => doc.text(b, tengah, yAwal + i * tinggiBaris, { align: 'center' }));
    return yAwal + (baris.length - 1) * tinggiBaris + u * mmPerPt * 0.45;
  };
  for (const [g, kiri] of [[kop.logo_kiri, true], [kop.logo_kanan, false]] as const) {
    if (!g) continue;
    const r = rasio(doc, g); const lw = Math.min(tinggiLogo * r, 30); const lh = lw / r;
    doc.addImage(g, formatGambar(g), kiri ? x + 1 : x + w - lw - 1, y + (tinggiLogo - lh) / 2, lw, lh, undefined, 'FAST');
  }
  doc.setTextColor(...hex(kop.warna));
  let yy = y + 0.5;
  if (kop.atas) yy = tulis(kop.atas.toUpperCase(), 10, false, yy, 8, 1) + 1.2;
  yy = tulis((kop.nama || '').toUpperCase(), 15, true, yy, 11, 2) + 1.2;
  if (kop.sub) yy = tulis(kop.sub, 10, true, yy, 8.5, 1) + 1;
  doc.setTextColor(60, 60, 60);
  if (kop.alamat) yy = tulis(kop.alamat, 8.5, false, yy, 7.5, 2) + 0.6;
  if (kop.kontak) yy = tulis(kop.kontak, 8.5, false, yy, 7.5, 1) + 0.6;
  yy += 1.5;
  const bawah = Math.max(yy, y + tinggiLogo + 1.5);
  doc.setDrawColor(...hex(kop.warna));
  if (kop.garis === 'ganda') { doc.setLineWidth(0.9); doc.line(x, bawah, x + w, bawah); doc.setLineWidth(0.25); doc.line(x, bawah + 1.3, x + w, bawah + 1.3); }
  if (kop.garis === 'tunggal') { doc.setLineWidth(0.6); doc.line(x, bawah, x + w, bawah); }
  doc.setTextColor(0, 0, 0);
  return bawah + (kop.garis === 'tanpa' ? 2 : 5);
}

/** Blok tanda tangan (1–3 kolom). Mengembalikan y di bawahnya. */
export function gambarTtdPdf(doc: jsPDF, ttd: TandaTanganLaporan, x: number, y: number, w: number, tanggal: string): number {
  const p = ttd.penanda.filter((q) => q.jabatan || q.nama);
  if (!ttd.aktif || !p.length) return y;
  const kolomW = Math.min(70, w / p.length);
  // satu penanda: rata kanan; lebih: dibagi rata
  const pusat = (i: number) => (p.length === 1 ? x + w - kolomW / 2 : x + (w / p.length) * (i + 0.5));
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(0, 0, 0);
  doc.text(`${ttd.kota ? `${ttd.kota}, ` : ''}${tanggal}`, pusat(p.length - 1), y, { align: 'center' });
  let maksY = y;
  const maksBaris = Math.max(...p.map((q) => q.jabatan.split('\n').length));
  p.forEach((q, i) => {
    const cx = pusat(i);
    const jab = q.jabatan.split('\n');
    // jabatan rata bawah agar ruang tanda tangan & nama sejajar antarkolom
    let yy = y + 5.5 + (maksBaris - jab.length) * 4.4;
    jab.forEach((b) => { doc.text(b, cx, yy, { align: 'center' }); yy += 4.4; });
    const ruang = 20;
    if (q.ttd) {
      const r = rasio(doc, q.ttd); let th = ruang - 2; let tw = th * r;
      if (tw > kolomW - 6) { tw = kolomW - 6; th = tw / r; }
      doc.addImage(q.ttd, formatGambar(q.ttd), cx - tw / 2, yy + (ruang - th) / 2 - 1, tw, th, undefined, 'FAST');
    }
    yy += ruang + 2;
    doc.setFont('helvetica', 'bold');
    const nama = q.nama || '(..............................)';
    doc.text(nama, cx, yy, { align: 'center' });
    const nw = doc.getTextWidth(nama);
    doc.setLineWidth(0.25); doc.line(cx - nw / 2, yy + 0.8, cx + nw / 2, yy + 0.8);
    doc.setFont('helvetica', 'normal');
    if (q.keterangan) { yy += 4.4; doc.text(q.keterangan, cx, yy, { align: 'center' }); }
    maksY = Math.max(maksY, yy);
  });
  return maksY + 4;
}

/** Tinggi blok tanda tangan (untuk memutuskan perlu halaman baru). */
export const tinggiTtd = (ttd: TandaTanganLaporan) => {
  const p = ttd.penanda.filter((q) => q.jabatan || q.nama);
  if (!ttd.aktif || !p.length) return 0;
  return 5.5 + Math.max(...p.map((q) => q.jabatan.split('\n').length)) * 4.4 + 22 + (p.some((q) => q.keterangan) ? 4.4 : 0) + 6;
};
