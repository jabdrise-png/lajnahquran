/**
 * Paket 13 · Grafik sederhana untuk PDF (jsPDF, tanpa gambar): garis tren, batang mendatar,
 * batang tegak (sebaran), dan batang komposisi 100%. Satuan mm. Teks memakai huruf standar PDF,
 * jadi hanya karakter Latin-1 (tanpa ▲▼).
 */
import { labelSumbu } from './cakupanLaporan';
import type { jsPDF } from 'jspdf';
import { WARNA, hexKeRgb } from './warnaMudir';

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => hexKeRgb(hex);
const angka = (n: number, d = 1) => n.toLocaleString('id-ID', { maximumFractionDigits: d });

function judulGrafik(doc: jsPDF, x: number, y: number, judul: string, ket?: string) {
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...rgb(WARNA.teks));
  doc.text(judul, x, y);
  if (ket) { doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...rgb(WARNA.teksLemah)); doc.text(ket, x, y + 3.6); }
}

function batasAtas(maks: number) {
  if (maks <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(maks));
  const m = maks / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}

/** Garis tren satu seri. Nilai kosong = celah. */
export function garisTren(doc: jsPDF, x: number, y: number, w: number, h: number, o: {
  judul: string; ket?: string; titik: { label: string; nilai: number | null }[]; warna: string; satuan?: string; maks?: number;
}) {
  judulGrafik(doc, x, y, o.judul, o.ket);
  const top = y + (o.ket ? 8 : 5); const bawah = y + h - 6; const kiri = x + 9; const kanan = x + w - 4;
  const nilai = o.titik.map((t) => t.nilai).filter((v): v is number => v !== null);
  const maks = o.maks ?? batasAtas(Math.max(...nilai, 0) * 1.1);
  doc.setLineWidth(0.15); doc.setDrawColor(...rgb(WARNA.grid));
  doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(...rgb(WARNA.teksLemah));
  for (let i = 0; i <= 2; i += 1) {
    const yy = bawah - ((bawah - top) * i) / 2;
    doc.line(kiri, yy, kanan, yy);
    doc.text(angka((maks * i) / 2), kiri - 1.2, yy + 1, { align: 'right' });
  }
  if (!nilai.length) { doc.text('Belum ada data', (kiri + kanan) / 2, (top + bawah) / 2, { align: 'center' }); return; }
  const n = o.titik.length;
  const px = (i: number) => (n === 1 ? (kiri + kanan) / 2 : kiri + 3 + ((kanan - kiri - 6) * i) / (n - 1));
  const py = (v: number) => bawah - ((bawah - top) * Math.min(v, maks)) / maks;
  doc.setDrawColor(...rgb(o.warna)); doc.setFillColor(...rgb(o.warna)); doc.setLineWidth(0.6);
  for (let i = 1; i < n; i += 1) {
    const a = o.titik[i - 1].nilai; const b = o.titik[i].nilai;
    if (a !== null && b !== null) doc.line(px(i - 1), py(a), px(i), py(b));
  }
  o.titik.forEach((t, i) => { if (t.nilai !== null) doc.circle(px(i), py(t.nilai), 0.8, 'F'); });
  doc.setTextColor(...rgb(WARNA.teksLemah));
  // label sempit → tahun dua digit ("Okt 26")
  const sempit = n > 1 && (kanan - kiri - 6) / (n - 1) < 14;
  // judul periode dipendekkan (maks. 2 baris); bila rapat, label dijarangkan
  const lebar = n > 1 ? (kanan - kiri - 6) / (n - 1) : 40;
  const loncat = lebar < 9 ? Math.ceil(9 / lebar) : 1;
  o.titik.forEach((t, i) => {
    if (i % loncat && i !== n - 1) return;
    const baris = labelSumbu(sempit ? t.label.replace(/ 20(\d\d)$/, " '$1") : t.label, sempit ? 7 : 12);
    baris.forEach((b, j) => doc.text(b.replace('…', '.'), px(i), bawah + 3.4 + j * 2.8, { align: 'center' }));
  });
  const akhir = [...o.titik].reverse().find((t) => t.nilai !== null);
  if (akhir) {
    const i = o.titik.lastIndexOf(akhir);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(...rgb(WARNA.teks));
    doc.text(`${angka(akhir.nilai!)}${o.satuan || ''}`, px(i), py(akhir.nilai!) - 1.8, { align: 'center' });
  }
}

/** Batang mendatar (peringkat). Mengembalikan tinggi yang terpakai. */
export function batangMendatar(doc: jsPDF, x: number, y: number, w: number, o: {
  judul: string; ket?: string; baris: { label: string; nilai: number | null; teks?: string; tandai?: boolean }[];
  warna: string; satuan?: string; maks?: number; rujukan?: { nilai: number; label: string } | null; tinggiBaris?: number; ruangTeks?: number;
}): number {
  judulGrafik(doc, x, y, o.judul, o.ket);
  const tb = o.tinggiBaris ?? 4.6;
  const top = y + (o.ket ? 8 : 5);
  const labelW = Math.min(34, w * 0.32);
  const kiri = x + labelW; const kanan = x + w - (o.ruangTeks ?? 16);
  const maks = o.maks ?? batasAtas(Math.max(...o.baris.map((b) => b.nilai ?? 0), o.rujukan?.nilai ?? 0) * 1.05);
  const bawah = top + o.baris.length * tb;
  if (o.rujukan) {
    const rx = kiri + ((kanan - kiri) * Math.min(o.rujukan.nilai, maks)) / maks;
    doc.setDrawColor(...rgb(WARNA.rujukan)); doc.setLineWidth(0.25);
    (doc as unknown as { setLineDashPattern: (a: number[], p: number) => void }).setLineDashPattern([1, 0.8], 0);
    doc.line(rx, top - 0.5, rx, bawah + 0.5);
    (doc as unknown as { setLineDashPattern: (a: number[], p: number) => void }).setLineDashPattern([], 0);
    doc.setFontSize(6.3); doc.setTextColor(...rgb(WARNA.teksLemah));
    doc.text(o.rujukan.label, rx, bawah + 3.2, { align: 'center' });
  }
  // batang & angka digambar SETELAH garis rujukan agar angka tidak tertimpa garis
  doc.setFontSize(6.8);
  o.baris.forEach((b, i) => {
    const yy = top + i * tb;
    doc.setFont('helvetica', b.tandai ? 'bold' : 'normal'); doc.setTextColor(...rgb(WARNA.teks));
    const lbl = doc.splitTextToSize(b.label, labelW - 2)[0] as string;
    doc.text(`${b.tandai ? '! ' : ''}${lbl}`, kiri - 1.5, yy + tb * 0.68, { align: 'right' });
    if (b.nilai === null) { doc.setTextColor(...rgb(WARNA.teksLemah)); doc.text('-', kiri + 1, yy + tb * 0.68); return; }
    const bw = Math.max(0.4, ((kanan - kiri) * Math.min(b.nilai, maks)) / maks);
    doc.setFillColor(...rgb(o.warna));
    doc.roundedRect(kiri, yy + tb * 0.18, bw, tb * 0.64, 0.5, 0.5, 'F');
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...rgb(WARNA.teks));
    doc.text(b.teks ?? `${angka(b.nilai)}${o.satuan || ''}`, kiri + bw + 1.2, yy + tb * 0.68);
  });
  return bawah - y + (o.rujukan ? 5 : 2);
}

/** Batang tegak (sebaran). */
export function batangTegak(doc: jsPDF, x: number, y: number, w: number, h: number, o: {
  judul: string; ket?: string; baris: { label: string; n: number }[]; warna: string;
}) {
  judulGrafik(doc, x, y, o.judul, o.ket);
  const top = y + (o.ket ? 10 : 7); const bawah = y + h - 6; const kiri = x + 2; const kanan = x + w - 2;
  const maks = batasAtas(Math.max(...o.baris.map((b) => b.n), 1));
  const lebar = (kanan - kiri) / Math.max(o.baris.length, 1);
  doc.setDrawColor(...rgb(WARNA.grid)); doc.setLineWidth(0.15); doc.line(kiri, bawah, kanan, bawah);
  o.baris.forEach((b, i) => {
    const bx = kiri + i * lebar + 0.6; const bh = ((bawah - top) * b.n) / maks;
    if (b.n > 0) { doc.setFillColor(...rgb(o.warna)); doc.roundedRect(bx, bawah - bh, lebar - 1.2, bh, 0.5, 0.5, 'F'); }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(...rgb(WARNA.teks));
    doc.text(String(b.n), bx + (lebar - 1.2) / 2, bawah - bh - 1, { align: 'center' });
    doc.setTextColor(...rgb(WARNA.teksLemah));
    doc.text(b.label, bx + (lebar - 1.2) / 2, bawah + 3.4, { align: 'center' });
  });
}

/** Batang komposisi 100% per baris, dengan legenda. Mengembalikan tinggi terpakai. */
export function batangKomposisi(doc: jsPDF, x: number, y: number, w: number, o: {
  judul: string; ket?: string; baris: { label: string; bagian: { k: string; n: number; warna: string }[] }[]; legenda: { k: string; warna: string }[];
}): number {
  judulGrafik(doc, x, y, o.judul, o.ket);
  let yy = y + (o.ket ? 9 : 6);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5);
  let lx = x;
  for (const l of o.legenda) {
    doc.setFillColor(...rgb(l.warna)); doc.rect(lx, yy - 2, 2.4, 2.4, 'F');
    doc.setTextColor(...rgb(WARNA.teksLemah)); doc.text(l.k, lx + 3.2, yy);
    lx += 6 + doc.getTextWidth(l.k);
  }
  yy += 3;
  const labelW = Math.min(34, w * 0.32); const kiri = x + labelW; const kanan = x + w - 2;
  for (const b of o.baris) {
    const total = b.bagian.reduce((a, p) => a + p.n, 0);
    doc.setTextColor(...rgb(WARNA.teks));
    doc.text(doc.splitTextToSize(b.label, labelW - 2)[0] as string, kiri - 1.5, yy + 2.8, { align: 'right' });
    let px = kiri;
    for (const p of b.bagian) {
      if (!total || !p.n) continue;
      const pw = ((kanan - kiri) * p.n) / total;
      doc.setFillColor(...rgb(p.warna)); doc.rect(px, yy + 0.8, Math.max(pw - 0.4, 0.2), 2.8, 'F');
      px += pw;
    }
    yy += 4.6;
  }
  return yy - y;
}
