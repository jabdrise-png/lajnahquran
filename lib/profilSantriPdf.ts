/**
 * PDF Profil Capaian Santri (tegak, A4): kop lembaga, identitas, angka utama, grafik total hafalan,
 * riwayat per periode, ujian, riwayat halaqah & kelas, tanda tangan (bila diatur di kop laporan).
 */
import { teksKelancaran } from './penilaianSetoran';
import { denganMerek } from './merek';
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { fmtA, LABEL_PROYEKSI } from './analisisMudir';
import { garisTren } from './grafikPdf';
import { WARNA, hexKeRgb } from './warnaMudir';
import { gambarKopPdf, gambarTtdPdf, kopTerisi, tinggiTtd, type DataKopLaporan } from './kopLaporan';
import type { ProfilSantri } from './profilSantri';
import type { PercobaanUjian } from './ujian';

const M = 14;
type DocAT = jsPDF & { lastAutoTable?: { finalY: number } };
const BIRU: [number, number, number] = [30, 64, 175];
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const tg = (d?: string | null) => { if (!d) return 'sekarang'; const t = new Date(`${d}T12:00:00`); return `${t.getDate()} ${BULAN[t.getMonth()]} ${t.getFullYear()}`; };
const aman = (s: string) => s.replace(/[–—]/g, '-').replace(/→/g, '->').replace(/…/g, '...').replace(/·/g, '-');

export interface DataPdfProfil {
  lembaga: string; nama: string; identitas: string; tahun: string; semester: string;
  prof: ProfilSantri; ujian: PercobaanUjian[];
  riwayat: { jenis: 'Kelas' | 'Halaqah'; nama: string; mulai: string | null; sampai: string | null }[];
  kop?: DataKopLaporan | null;
}

export function buatPdfProfil(d: DataPdfProfil): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as DocAT;
  const lebar = doc.internal.pageSize.getWidth(); const tinggi = doc.internal.pageSize.getHeight();
  const isi = lebar - 2 * M;
  const p = d.prof;
  let y = 12;
  if (d.kop && kopTerisi(d.kop.kop)) y = gambarKopPdf(doc, d.kop.kop, M, 10, isi) + 2;
  else {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...BIRU); doc.text(aman(d.lembaga.toUpperCase()), M, y + 2);
    y += 6;
  }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); doc.setTextColor(...hexKeRgb(WARNA.teks));
  doc.text('PROFIL CAPAIAN TAHFIDZ SANTRI', lebar / 2, y + 4, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  doc.text(aman(`Tahun ajaran ${d.tahun}`), lebar / 2, y + 9, { align: 'center' });
  y += 15;

  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text(aman(d.nama), M, y);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...hexKeRgb(WARNA.teksLemah));
  doc.text(aman(d.identitas), M, y + 5, { maxWidth: isi });
  y += 10;

  // angka utama (4 kotak)
  const kotak: [string, string, string][] = [
    ['Total hafalan', p.total_juz === null ? '-' : `${fmtA(p.total_juz)} juz`, p.target_hafalan ? `target ${fmtA(p.target_hafalan)} juz` : 'target belum diatur'],
    ['Ziyadah per bulan', p.ziyadah_per_bulan === null ? '-' : `${fmtA(p.ziyadah_per_bulan)} hal`, `total ${fmtA(p.ziyadah_total)} hal`],
    ['Murojaah per bulan', p.murojaah_juz_per_bulan === null ? '-' : `${fmtA(p.murojaah_juz_per_bulan)} juz`, 'rata-rata tahun ini'],
    ['Kehadiran', p.kehadiran === null ? '-' : `${p.kehadiran}%`, 'seluruh periode'],
  ];
  const kw = (isi - 9) / 4;
  kotak.forEach(([j, v, k], i) => {
    const x = M + i * (kw + 3);
    doc.setDrawColor(...hexKeRgb(WARNA.grid)); doc.setLineWidth(0.2); doc.roundedRect(x, y, kw, 18, 1.5, 1.5);
    doc.setFontSize(7.5); doc.setTextColor(...hexKeRgb(WARNA.teksLemah)); doc.text(j, x + 3, y + 5);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...hexKeRgb(WARNA.teks)); doc.text(v, x + 3, y + 11.5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...hexKeRgb(WARNA.teksLemah)); doc.text(aman(k), x + 3, y + 16);
  });
  y += 22;
  if (p.proyeksi) {
    doc.setFontSize(8.5); doc.setTextColor(...hexKeRgb(WARNA.teks));
    const t = p.proyeksi.status === 'diperkirakan_belum' && p.proyeksi.perlu_hal !== null
      ? `${LABEL_PROYEKSI[p.proyeksi.status]} di akhir semester ${d.semester}: perlu sekitar ${fmtA(p.proyeksi.perlu_hal)} halaman per bulan (sekarang ${fmtA(p.proyeksi.laju_hal)}).`
      : `Target hafalan semester ${d.semester}: ${LABEL_PROYEKSI[p.proyeksi.status].toLowerCase()}.`;
    doc.text(aman(t), M, y + 2, { maxWidth: isi }); y += 7;
  }

  if (p.grafik.filter((g) => g.total_juz !== null).length >= 2) {
    garisTren(doc, M, y, isi, 42, { judul: 'Total hafalan per periode', ket: 'juz', titik: p.grafik.map((g) => ({ label: g.label, nilai: g.total_juz })), warna: WARNA.ziyadah, satuan: ' juz' });
    y += 46;
  }

  const tabel = (judul: string, head: string[], body: string[][], kanan: number[]) => {
    if (y > tinggi - 40) { doc.addPage(); y = 16; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...hexKeRgb(WARNA.teks)); doc.text(judul, M, y);
    autoTable(doc, {
      startY: y + 2, head: [head], body: body.map((r) => r.map(aman)), margin: { left: M, right: M },
      styles: { fontSize: 8, cellPadding: 1.6 }, headStyles: { fillColor: [241, 245, 249], textColor: 30, fontStyle: 'bold' },
      columnStyles: Object.fromEntries(kanan.map((i) => [i, { halign: 'right' as const }])),
      didParseCell: (c) => { if (c.section === 'head' && kanan.includes(c.column.index)) c.cell.styles.halign = 'right'; },
    });
    y = (doc.lastAutoTable?.finalY ?? y) + 8;
  };
  const adaKel = p.riwayat.some((b) => b.kelancaran);
  tabel('Riwayat per periode', ['Periode', 'Halaqah', 'Ziyadah', 'Murojaah', 'Hadir', ...(adaKel ? ['Kelancaran'] : []), 'Total hafalan'],
    p.riwayat.map((b) => [b.label, b.halaqah, b.ziyadah === null ? '-' : `${fmtA(b.ziyadah)} hal`, b.murojaah === null ? '-' : `${fmtA(b.murojaah)} hal`,
      b.kehadiran === null ? '-' : `${b.kehadiran}%`, ...(adaKel ? [teksKelancaran(b.kelancaran, b.kelancaran_nilai)] : []), b.total_juz === null ? '-' : `${fmtA(b.total_juz)} juz`]), adaKel ? [2, 3, 4, 6] : [2, 3, 4, 5]);
  if (d.ujian.length) {
    tabel('Ujian', ['Ujian', 'Nilai', 'Hasil'], d.ujian.map((u) => [
      `${u.exam_type === 'semester' ? 'Ujian semester' : 'Ujian bulanan'} ${u.semester_name}${u.is_remedial ? ' (remedial)' : ''}`,
      fmtA(u.final_score), `${u.predikat || '-'} - ${u.passed ? 'lulus' : 'belum lulus'}`]), [1]);
  }
  if (d.riwayat.length) tabel('Riwayat kelas & halaqah', ['', 'Nama', 'Mulai', 'Sampai'], d.riwayat.map((r) => [r.jenis, r.nama, tg(r.mulai), tg(r.sampai)]), []);

  const dicetak = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  if (d.kop?.ttd?.aktif) {
    if (y + tinggiTtd(d.kop.ttd) > tinggi - 12) { doc.addPage(); y = 20; }
    gambarTtdPdf(doc, d.kop.ttd, M, y, isi, dicetak);
  }
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i += 1) {
    doc.setPage(i); doc.setFontSize(7); doc.setTextColor(...hexKeRgb(WARNA.teksLemah));
    doc.text(aman(denganMerek(`${d.nama} - dicetak ${dicetak}`)), M, tinggi - 6);
    doc.text(`Hal ${i}/${n}`, lebar - M, tinggi - 6, { align: 'right' });
  }
  return doc;
}
