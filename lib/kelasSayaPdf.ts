/**
 * Paket 20 · PDF ringkasan kelas untuk wali kelas (tegak, A4): kop, angka utama, status target,
 * tren 4 ukuran per periode (grafik terpisah, tanpa sumbu ganda), daftar santri, santri belum masuk halaqah.
 */
import { denganMerek } from './merek';
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { fmtA, LABEL_PROYEKSI, type AnalisisMudir } from './analisisMudir';
import { garisTren } from './grafikPdf';
import { WARNA, hexKeRgb } from './warnaMudir';
import { gambarKopPdf, gambarTtdPdf, kopTerisi, tinggiTtd, type DataKopLaporan } from './kopLaporan';
import { teksKelancaran, type RingkasanKelancaran } from './penilaianSetoran';
import { murojaahKurang, sebaranStatus, statusSantri } from './kelasSaya';

const M = 14;
type DocAT = jsPDF & { lastAutoTable?: { finalY: number } };
const BIRU: [number, number, number] = [30, 64, 175];
const aman = (s: string) => s.replace(/[–—]/g, '-').replace(/→/g, '->').replace(/…/g, '...').replace(/·/g, '-');
const LABEL_STATUS = { tercapai: 'Target tercapai', jalur: 'Sesuai jalur', belum: 'Belum capai target', direkap: 'Belum direkap', tanpa_target: '-' } as const;

export interface DataPdfKelas {
  lembaga: string; kelas: string; wali: string; tahun: string; rentang: string; rekapTerakhir: string | null;
  a: AnalisisMudir; tanpaHalaqah: { nama: string }[]; kelancaran?: Map<number, RingkasanKelancaran>; kop?: DataKopLaporan | null;
}

export function buatPdfKelas(d: DataPdfKelas): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as DocAT;
  const lebar = doc.internal.pageSize.getWidth(); const tinggi = doc.internal.pageSize.getHeight();
  const isi = lebar - 2 * M;
  const a = d.a; const k = a.kpi;
  let y = 12;
  if (d.kop && kopTerisi(d.kop.kop)) y = gambarKopPdf(doc, d.kop.kop, M, 10, isi) + 2;
  else { doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...BIRU); doc.text(aman(d.lembaga.toUpperCase()), M, y + 2); y += 6; }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); doc.setTextColor(...hexKeRgb(WARNA.teks));
  doc.text(aman(`RINGKASAN CAPAIAN KELAS ${d.kelas.toUpperCase()}`), lebar / 2, y + 4, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  doc.text(aman(`${d.rentang} - tahun ajaran ${d.tahun}`), lebar / 2, y + 9, { align: 'center' });
  doc.setTextColor(...hexKeRgb(WARNA.teksLemah));
  doc.text(aman(`Wali kelas: ${d.wali}${d.rekapTerakhir ? ` - rekap terakhir: ${d.rekapTerakhir}` : ''}`), lebar / 2, y + 13.5, { align: 'center' });
  y += 19;

  const kotak: [string, string, string][] = [
    ['Santri', String(k.santri_aktif), `${k.santri_terekap} sudah direkap`],
    ['Rata-rata hafalan', k.rata_total_juz === null ? '-' : `${fmtA(k.rata_total_juz)} juz`, k.target_hafalan_dinilai ? `${k.target_hafalan_tercapai}/${k.target_hafalan_dinilai} capai target` : ''],
    ['Ziyadah per bulan', k.ziyadah_per_santri === null ? '-' : `${fmtA(k.ziyadah_per_santri)} hal`, 'rata-rata per santri'],
    ['Murojaah per bulan', k.murojaah_juz_per_santri === null ? '-' : `${fmtA(k.murojaah_juz_per_santri)} juz`, k.murojaah_dinilai ? `${k.murojaah_memenuhi}/${k.murojaah_dinilai} memenuhi target` : ''],
    ['Kehadiran', k.kehadiran === null ? '-' : `${fmtA(k.kehadiran)}%`, ''],
  ];
  const kw = (isi - 12) / 5;
  kotak.forEach(([j, v, ket], i) => {
    const x = M + i * (kw + 3);
    doc.setDrawColor(...hexKeRgb(WARNA.grid)); doc.setLineWidth(0.2); doc.roundedRect(x, y, kw, 18, 1.5, 1.5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...hexKeRgb(WARNA.teksLemah)); doc.text(j, x + 2.5, y + 5);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); doc.setTextColor(...hexKeRgb(WARNA.teks)); doc.text(v, x + 2.5, y + 11.5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(...hexKeRgb(WARNA.teksLemah)); doc.text(aman(ket), x + 2.5, y + 16, { maxWidth: kw - 4 });
  });
  y += 23;

  const n = sebaranStatus(a.perSantri);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...hexKeRgb(WARNA.teks));
  doc.text(aman(`Status target hafalan: ${n.tercapai} tercapai - ${n.jalur} sesuai jalur - ${n.belum} belum capai target - ${n.direkap} belum direkap`), M, y);
  y += 6;

  if (a.tren.length >= 2) {
    const gw = (isi - 6) / 2;
    const seri: { judul: string; kunci: 'rata_total_juz' | 'ziyadah_per_santri' | 'murojaah_juz_per_santri' | 'kehadiran'; warna: string; satuan: string; maks?: number }[] = [
      { judul: 'Rata-rata hafalan (juz)', kunci: 'rata_total_juz', warna: WARNA.ziyadah, satuan: ' juz' },
      { judul: 'Ziyadah per santri (hal/bulan)', kunci: 'ziyadah_per_santri', warna: WARNA.ziyadah, satuan: ' hal' },
      { judul: 'Murojaah per santri (juz/bulan)', kunci: 'murojaah_juz_per_santri', warna: WARNA.murojaah, satuan: ' juz' },
      { judul: 'Kehadiran (%)', kunci: 'kehadiran', warna: WARNA.hadir, satuan: '%', maks: 100 },
    ];
    seri.forEach((s, i) => {
      const x = M + (i % 2) * (gw + 6); const yy = y + Math.floor(i / 2) * 44;
      garisTren(doc, x, yy, gw, 40, { judul: s.judul, titik: a.tren.map((t) => ({ label: t.label, nilai: t[s.kunci] })), warna: s.warna, satuan: s.satuan, maks: s.maks });
    });
    y += 90;
  }

  if (y > tinggi - 40) { doc.addPage(); y = 16; }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...hexKeRgb(WARNA.teks)); doc.text('Daftar santri', M, y);
  const adaKel = Boolean(d.kelancaran?.size);
  const urut = [...a.perSantri].sort((p, q) => p.nama.localeCompare(q.nama));
  autoTable(doc, {
    startY: y + 2, margin: { left: M, right: M },
    head: [['No', 'Santri', 'Hafalan', 'Ziyadah/bln', 'Murojaah/bln', 'Hadir', ...(adaKel ? ['Kelancaran'] : []), 'Target semester']],
    body: urut.map((x, i) => [
      String(i + 1), aman(x.nama),
      x.total_juz === null ? '-' : `${fmtA(x.total_juz)}${x.target_hafalan ? ` / ${fmtA(x.target_hafalan)}` : ''} juz`,
      x.ziyadah_per_bulan === null ? '-' : `${fmtA(x.ziyadah_per_bulan)} hal`,
      x.murojaah_juz_per_bulan === null ? '-' : `${fmtA(x.murojaah_juz_per_bulan)}${x.target_murojaah ? ` / ${fmtA(x.target_murojaah)}` : ''} juz${murojaahKurang(x) ? ' *' : ''}`,
      x.kehadiran === null ? '-' : `${fmtA(x.kehadiran)}%`,
      ...(adaKel ? [teksKelancaran(d.kelancaran?.get(x.santri_id)?.predikat, d.kelancaran?.get(x.santri_id)?.nilaiRata)] : []),
      x.proyeksi ? LABEL_PROYEKSI[x.proyeksi.status] : LABEL_STATUS[statusSantri(x)],
    ]),
    styles: { fontSize: 7.8, cellPadding: 1.4 }, headStyles: { fillColor: [241, 245, 249], textColor: 30, fontStyle: 'bold' },
    columnStyles: { 0: { halign: 'right', cellWidth: 8 }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } },
    didParseCell: (c) => { if (c.section === 'head' && [0, 2, 3, 4, 5].includes(c.column.index)) c.cell.styles.halign = 'right'; },
  });
  y = (doc.lastAutoTable?.finalY ?? y) + 4;
  if (a.perSantri.some(murojaahKurang)) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...hexKeRgb(WARNA.teksLemah));
    doc.text('* murojaah di bawah target bulanan', M, y + 2); y += 6;
  }
  if (d.tanpaHalaqah.length) {
    if (y > tinggi - 30) { doc.addPage(); y = 16; }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...hexKeRgb(WARNA.teks));
    doc.text(aman(`Belum masuk halaqah (${d.tanpaHalaqah.length}): ${d.tanpaHalaqah.map((x) => x.nama).join(', ')}`), M, y + 2, { maxWidth: isi });
    y += 10;
  }

  const dicetak = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  if (d.kop?.ttd?.aktif) {
    if (y + tinggiTtd(d.kop.ttd) > tinggi - 12) { doc.addPage(); y = 20; }
    gambarTtdPdf(doc, d.kop.ttd, M, y, isi, dicetak);
  }
  const hal = doc.getNumberOfPages();
  for (let i = 1; i <= hal; i += 1) {
    doc.setPage(i); doc.setFontSize(7); doc.setTextColor(...hexKeRgb(WARNA.teksLemah));
    doc.text(aman(denganMerek(`Kelas ${d.kelas} - dicetak ${dicetak}`)), M, tinggi - 6);
    doc.text(`Hal ${i}/${hal}`, lebar - M, tinggi - 6, { align: 'right' });
  }
  return doc;
}
