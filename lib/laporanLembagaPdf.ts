/**
 * Paket 33 · PDF Laporan Lembaga — susunannya sama dengan halaman (satu halaman tanpa tab):
 * Ringkasan · Hafalan · Murojaah · Kelancaran · Kehadiran santri · Musammi' & halaqah · Ujian · Isian santri · Santri perlu perhatian.
 *  - "ringkas" (rapat): ringkasan + tabel musammi' & halaqah + 15 santri perlu perhatian.
 *  - "lengkap": semua bagian + 30 santri perlu perhatian teratas (Paket 34), sisanya disebut jumlahnya.
 * Dibuat di browser (jsPDF); grafik digambar langsung, bukan gambar.
 */
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { denganMerek } from './merek';
import { garisTren, batangKomposisi } from './grafikPdf';
import { WARNA, hexKeRgb } from './warnaMudir';
import { gambarKopPdf, gambarTtdPdf, kopTerisi, tinggiTtd, type DataKopLaporan } from './kopLaporan';
import { teksKelancaran } from './penilaianSetoran';
import { RENTANG_JUZ, hitungTindakan, persenOpsiTerbaik, type DataLaporan, type IsianGabung, type TitikLaporan } from './laporanLembaga';

export interface DataPdfLembaga {
  lembaga: string; judul: string; subjudul: string; d: DataLaporan; kkm: number;
  kop?: DataKopLaporan | null; orientasi?: 'mendatar' | 'tegak'; ringkas?: boolean; catatan?: string[];
}

/** Paket 34: PDF memuat paling banyak sekian santri perlu perhatian; sisanya disebut jumlahnya. */
export const BATAS_PERHATIAN_PDF = 30;
const BIRU: [number, number, number] = [47, 111, 228];
const M = 14;
const RAMP = ['#3f6fc0', '#7ea8e8', '#bfd4f5', '#e2ebfa', '#eef4fd'];
const WARNA_STATUS: Record<string, string> = { hadir: '#2a9d8a', terlambat: '#e0a63a', izin: '#6a95dc', sakit: '#8a78e0', alpa: '#d9534f', skors: '#64748b' };
type DocAT = jsPDF & { lastAutoTable?: { finalY: number } };

const f = (v: number | null | undefined, d = 1, sat = '') => (v === null || v === undefined ? '-' : `${Number(v).toLocaleString('id-ID', { maximumFractionDigits: d })}${sat}`);

export function buatPdfLembaga(o: DataPdfLembaga): jsPDF {
  const { d } = o;
  const tegak = o.orientasi === 'tegak';
  const doc = new jsPDF({ orientation: tegak ? 'portrait' : 'landscape', unit: 'mm', format: 'a4' }) as DocAT;
  const lebar = doc.internal.pageSize.getWidth(); const tinggi = doc.internal.pageSize.getHeight(); const isi = lebar - 2 * M;
  const dicetak = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  const t = d.titik; const akhir = t[t.length - 1]; const awal = t.length > 1 ? t[0] : undefined;
  const kel = d.lama;
  const adaKel = !kel && t.some((x) => x.kelancaran.jumlah);
  let y = 12;

  const judul = (teks: string, yy: number, besar = 11) => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(besar); doc.setTextColor(...hexKeRgb(WARNA.teks)); doc.text(teks, M, yy);
  };
  const perlu = (h: number) => { if (y + h > tinggi - 14) { doc.addPage(); y = 15; } };
  const bagian = (teks: string, sub?: string) => {
    // judul bagian tidak dibiarkan sendirian di dasar halaman: sisakan ruang untuk isi pertamanya
    perlu(70); y += 4; judul(teks, y, 12);
    if (sub) { doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...hexKeRgb(WARNA.teksLemah)); doc.text(sub, M, y + 4.5, { maxWidth: isi }); y += 4; }
    doc.setDrawColor(226, 232, 240); doc.setLineWidth(0.3); doc.line(M, y + 2, lebar - M, y + 2); y += 6;
  };
  const tabel = (head: string[], body: (string | number)[][], kanan: number[] = [], lebarKol: Record<number, number> = {}) => {
    const cs: Record<number, { halign?: 'right'; cellWidth?: number }> = {};
    for (const i of kanan) cs[i] = { ...(cs[i] || {}), halign: 'right' };
    for (const [i, w] of Object.entries(lebarKol)) cs[Number(i)] = { ...(cs[Number(i)] || {}), cellWidth: w };
    autoTable(doc, {
      startY: y, head: [head], body, theme: 'striped', margin: { left: M, right: M },
      styles: { fontSize: 7.8, cellPadding: 1.3 }, headStyles: { fillColor: BIRU, fontSize: 7.8 }, columnStyles: cs,
      didParseCell: (c) => { if (c.section === 'head' && kanan.includes(c.column.index)) c.cell.styles.halign = 'right'; },
    });
    y = (doc.lastAutoTable?.finalY ?? y) + 6;
  };
  const tren = (items: { judul: string; ket?: string; titik: { label: string; nilai: number | null }[]; warna: string; satuan?: string; maks?: number }[]) => {
    const h = 52; perlu(h);
    const kol = tegak ? Math.min(items.length, 2) : Math.min(items.length, 3);
    const w = (isi - (kol - 1) * 5) / kol;
    items.forEach((it, i) => {
      if (i > 0 && i % kol === 0) { y += h + 3; perlu(h); }
      garisTren(doc, M + (i % kol) * (w + 5), y, w, h, it);
    });
    y += h + 5;
  };
  const komposisi = (g: IsianGabung, titik: TitikLaporan[], namaJudul?: string) => {
    const baris = titik.filter((x) => Object.keys(x.isian[g.kunci] || {}).length).map((x) => ({
      label: x.label, bagian: g.opsi.map((op, i) => ({ k: op, n: x.isian[g.kunci]?.[op] || 0, warna: RAMP[Math.min(i, RAMP.length - 1)] })),
    }));
    if (!baris.length) return;
    perlu(14 + baris.length * 4.6);
    const w = tegak ? isi : isi / 2 - 3;
    const h = batangKomposisi(doc, M, y, w, { judul: namaJudul || g.label, ket: 'komposisi jawaban per periode', baris, legenda: g.opsi.map((op, i) => ({ k: op, warna: RAMP[Math.min(i, RAMP.length - 1)] })) });
    y += h + 5;
  };

  // ---------------------------------------------------------------- kepala
  if (o.kop && kopTerisi(o.kop.kop)) {
    y = gambarKopPdf(doc, o.kop.kop, M, 10, isi) + 1;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); doc.setTextColor(...hexKeRgb(WARNA.teks));
    doc.text(`${o.judul.toUpperCase()} TAHFIDZ`, lebar / 2, y + 4, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(o.subjudul, lebar / 2, y + 9, { align: 'center', maxWidth: isi });
    y += 15;
  } else {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.text(o.lembaga || 'Lembaga', M, 15);
    doc.setFontSize(12); doc.text(`Laporan Lembaga - ${o.judul}`, M, 22);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.text(o.subjudul, M, 27.5, { maxWidth: isi - 50 });
    doc.text(`Dicetak ${dicetak}`, lebar - M, 15, { align: 'right' });
    doc.setDrawColor(...BIRU); doc.setLineWidth(0.6); doc.line(M, 31, lebar - M, 31);
    y = 35;
  }

  // ---------------------------------------------------------------- ringkasan
  const selisih = (a?: number | null, b?: number | null, sat = '') => (a === null || a === undefined || b === null || b === undefined || !awal ? '' : `${a - b >= 0 ? '+' : '-'}${f(Math.abs(a - b), 1, sat)} dari ${awal.labelPanjang}`);
  const lancar = persenOpsiTerbaik(akhir, kel);
  const kartu = [
    { j: 'Santri terekap', v: `${d.terekap} dari ${d.diharapkan}`, k: `${d.baris.length} halaqah · ${akhir.labelPanjang}` },
    { j: 'Rata-rata hafalan', v: f(akhir.hafalan_juz, 1, ' juz'), k: selisih(akhir.hafalan_juz, awal?.hafalan_juz, ' juz') },
    { j: 'Target hafalan tercapai', v: `${akhir.target_tercapai} dari ${akhir.target_dinilai}`, k: `rata-rata capaian ${f(akhir.capaian_hafalan, 1, '%')}` },
    { j: 'Memenuhi target murojaah', v: f(akhir.murojaah_memenuhi, 1, '%'), k: `rata-rata ${f(akhir.murojaah_juz)}${akhir.target_murojaah ? ` dari ${f(akhir.target_murojaah)}` : ''} juz/periode` },
    { j: 'Kehadiran santri', v: f(akhir.kehadiran, 1, '%'), k: akhir.labelPanjang },
    ...(adaKel ? [{ j: 'Kelancaran hafalan', v: f(akhir.kelancaran.nilaiRata), k: akhir.kelancaran.predikat || 'belum diisi' }] : []),
    ...(kel ? [{ j: `${kel.label}: ${kel.opsi[0]}`, v: f(lancar, 1, '%'), k: 'dari isian santri' }] : []),
  ];
  const kolK = tegak ? 2 : 3; const kw = (isi - (kolK - 1) * 3) / kolK; const kh = 15.5;
  kartu.forEach((c, i) => {
    const cx = M + (i % kolK) * (kw + 3); const cy = y + Math.floor(i / kolK) * (kh + 2.5);
    doc.setFillColor(248, 250, 252); doc.setDrawColor(226, 232, 240); doc.setLineWidth(0.2); doc.roundedRect(cx, cy, kw, kh, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.2); doc.setTextColor(...hexKeRgb(WARNA.teksLemah)); doc.text(c.j, cx + 2.5, cy + 4.3);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); doc.setTextColor(...hexKeRgb(WARNA.teks)); doc.text(c.v, cx + 2.5, cy + 9.6);
    if (c.k) { doc.setFont('helvetica', 'normal'); doc.setFontSize(6.8); doc.setTextColor(...hexKeRgb(WARNA.teksLemah)); doc.text(doc.splitTextToSize(c.k, kw - 5)[0] as string, cx + 2.5, cy + 13.4); }
  });
  y += Math.ceil(kartu.length / kolK) * (kh + 2.5) + 4;
  const tindak = hitungTindakan(d);
  if (tindak.length) {
    judul(`Perlu tindakan · ${akhir.labelPanjang}`, y + 2, 10); y += 6;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.6); doc.setTextColor(...hexKeRgb(WARNA.teks));
    for (const x of tindak) { doc.text(`•  ${x.n} ${x.teks}`, M, y + 2); y += 4.6; }
    y += 3;
  }
  tren([
    { judul: 'Capaian target hafalan', ket: '% rata-rata per periode', titik: t.map((x) => ({ label: x.label, nilai: x.capaian_hafalan })), warna: WARNA.ziyadah, satuan: '%', maks: 100 },
    { judul: 'Memenuhi target murojaah', ket: '% santri', titik: t.map((x) => ({ label: x.label, nilai: x.murojaah_memenuhi })), warna: WARNA.murojaah, satuan: '%', maks: 100 },
    { judul: 'Kehadiran santri', ket: '% hadir', titik: t.map((x) => ({ label: x.label, nilai: x.kehadiran })), warna: WARNA.hadir, satuan: '%', maks: 100 },
  ]);

  if (!o.ringkas) {
    // ---------------------------------------------------------------- hafalan
    bagian('Hafalan', 'Perkembangan total hafalan santri dari awal sampai akhir rentang laporan');
    tren([
      { judul: 'Rata-rata total hafalan', ket: 'juz per santri', titik: t.map((x) => ({ label: x.label, nilai: x.hafalan_juz })), warna: WARNA.ziyadah, maks: 30 },
      { judul: 'Ziyadah (tidak wajib)', ket: 'hal per santri yang ziyadah, disetarakan per bulan', titik: t.map((x) => ({ label: x.label, nilai: x.ziyadah_bln })), warna: '#6a95dc' },
    ]);
    perlu(40);
    tabel(['Rentang hafalan', ...(d.sebaran.awal ? [d.sebaran.labelAwal || 'Awal'] : []), d.sebaran.labelAkhir],
      RENTANG_JUZ.map((r, i) => [r.label, ...(d.sebaran.awal ? [d.sebaran.awal[i]] : []), d.sebaran.akhir[i]]), d.sebaran.awal ? [1, 2] : [1]);
    const khatam = d.tumbuh.filter((x) => x.khatam).sort((a, b) => a.nama.localeCompare(b.nama));
    judul(`Santri khatam di rentang ini: ${khatam.length}`, y, 10); y += 3;
    if (khatam.length) tabel(['No', 'Nama', 'Kelas', 'Halaqah'], khatam.map((x, i) => [i + 1, x.nama, x.kelas, x.halaqah]), [], { 0: 10 }); else y += 4;
    const terbaik = d.tumbuh.filter((x) => x.awal < 30 && x.naik > 0).sort((a, b) => b.naik - a.naik).slice(0, 10);
    if (terbaik.length) {
      perlu(30); judul('Pertumbuhan hafalan terbaik', y, 10); y += 3;
      tabel(['No', 'Nama', 'Kelas', 'Halaqah', 'Awal (juz)', 'Akhir (juz)', 'Naik (juz)'], terbaik.map((x, i) => [i + 1, x.nama, x.kelas, x.halaqah, f(x.awal), f(x.akhir), `+${f(x.naik)}`]), [4, 5, 6], { 0: 10 });
    }

    // ---------------------------------------------------------------- murojaah & kelancaran
    bagian('Murojaah', 'Wajib bagi semua santri · target mengikuti aturan murojaah lembaga');
    tren([
      { judul: 'Murojaah per santri', ket: 'juz, disetarakan per bulan', titik: t.map((x) => ({ label: x.label, nilai: x.murojaah_bln })), warna: WARNA.murojaah },
      { judul: 'Target murojaah (rata-rata)', ket: 'juz per bulan', titik: t.map((x) => ({ label: x.label, nilai: x.target_bln })), warna: '#94a3b8' },
      { judul: 'Memenuhi target murojaah', ket: '% santri', titik: t.map((x) => ({ label: x.label, nilai: x.murojaah_memenuhi })), warna: WARNA.murojaah, satuan: '%', maks: 100 },
    ]);
    if (kel) { bagian('Kelancaran hafalan', `Dari isian "${kel.label}"`); komposisi(kel, t); }
    if (adaKel) {
      bagian('Kelancaran hafalan', `Nilai rata-rata santri, skala 0-100 · ${akhir.labelPanjang}: ${teksKelancaran(akhir.kelancaran.predikat, akhir.kelancaran.nilaiRata)}`);
      tren([{ judul: 'Kelancaran per periode', ket: 'nilai rata-rata', titik: t.map((x) => ({ label: x.label, nilai: x.kelancaran.nilaiRata })), warna: WARNA.ziyadah, maks: 100 }]);
      if (akhir.kelancaran.jumlah) tabel(['Predikat', 'Santri', 'Persen'], akhir.kelancaran.sebaran.map((x) => [x.nama, x.jumlah, f((100 * x.jumlah) / akhir.kelancaran.jumlah, 1, '%')]), [1, 2]);
    }

    // ---------------------------------------------------------------- kehadiran
    bagian('Kehadiran santri', 'Dari absensi harian · persen dari seluruh catatan absensi');
    const st = d.hadir.status.filter((s) => d.hadir.total[s.code]);
    const totalH = Object.values(d.hadir.total).reduce((a, b) => a + b, 0);
    if (d.hadir.titik.length) {
      tabel(['Bulan', ...st.map((s) => s.name)], d.hadir.titik.map((x) => [x.labelPanjang, ...st.map((s) => f(x[s.code] as number | null, 1, '%'))]), st.map((_, i) => i + 1));
      tabel(['Seluruh rentang', ...st.map((s) => s.name)], [[`${totalH.toLocaleString('id-ID')} catatan`, ...st.map((s) => f((100 * (d.hadir.total[s.code] || 0)) / totalH, 1, '%'))]], st.map((_, i) => i + 1));
      tren([{ judul: 'Hadir per bulan', ket: '% catatan absensi', titik: d.hadir.titik.map((x) => ({ label: x.label, nilai: x.hadir as number | null })), warna: WARNA_STATUS.hadir, satuan: '%', maks: 100 }]);
    }
  }

  // ---------------------------------------------------------------- musammi' & halaqah
  bagian("Musammi' & halaqah", "Seluruh rentang untuk santri yang dipegang di periode terakhir · tanpa skor atau peringkat");
  if (!o.ringkas && d.hadirMusammi.length) tren([{ judul: "Kehadiran musammi'", ket: '% hadir per bulan (badal tidak dihitung)', titik: d.hadirMusammi.map((x) => ({ label: x.label, nilai: x.hadir as number | null })), warna: WARNA_STATUS.hadir, satuan: '%', maks: 100 }]);
  tabel(
    ['Halaqah', "Musammi'", 'Santri', "Hadir musammi'", 'Tambah hafalan', 'Murojaah/bln', 'Penuhi target murojaah', 'Hadir santri', ...(kel ? ['Lancar'] : adaKel ? ['Kelancaran'] : []), 'Form'],
    d.baris.map((b) => [b.nama, b.musammi, `${b.n}/${b.diharapkan}`, f(b.kehadiran_musammi, 1, '%'), b.pertumbuhan === null ? '-' : `${b.pertumbuhan > 0 ? '+' : ''}${f(b.pertumbuhan)} juz`,
      f(b.murojaah_rata, 1, ' juz'), f(b.murojaah_memenuhi, 1, '%'), f(b.kehadiran_rentang, 1, '%'), ...(kel ? [f(b.lancar, 1, '%')] : adaKel ? [teksKelancaran(b.kelancaran.predikat, b.kelancaran.nilaiRata)] : []), `${b.form_terkirim}/${b.form_total}`]),
    [2, 3, 4, 5, 6, 7, kel || adaKel ? 9 : 8, ...(kel ? [8] : [])],
  );

  if (!o.ringkas) {
    // ---------------------------------------------------------------- ujian & isian
    bagian('Ujian', `Nilai terbaik tiap santri per ujian · lulus bila nilai >= ${o.kkm}`);
    const ujian = [...d.ujian.bulanan.map((u) => ['Bulanan', u.label, u.n, f(u.rata), f(u.lulus, 1, '%')]), ...d.ujian.semester.map((u) => ['Semester', u.label, u.n, f(u.rata), f(u.lulus, 1, '%')])];
    if (ujian.length) tabel(['Jenis', 'Ujian', 'Santri', 'Rata-rata', 'Lulus'], ujian, [2, 3, 4]);
    else { doc.setFont('helvetica', 'normal'); doc.setFontSize(8.6); doc.text('Belum ada nilai ujian di rentang ini.', M, y + 2); y += 8; }
    // Paket 37: isian kualitas hafalan cukup sekali (sudah ada di bagian Kelancaran), sama seperti di layar
    const isianLain = d.isian.filter((g) => g.kunci !== kel?.kunci && g.kunci !== d.isianDipindah);
    if (isianLain.length) { bagian('Isian santri', `Isian pilihan dari form periode${kel ? ` · ${kel.label} ada di bagian Kelancaran` : ''}`); for (const g of isianLain) komposisi(g, t); }
  }

  // ---------------------------------------------------------------- santri perlu perhatian
  const batas = o.ringkas ? 15 : BATAS_PERHATIAN_PDF;
  const daftar = d.perhatian.slice(0, batas);
  const sisa = d.perhatian.length - daftar.length;
  bagian(`Santri perlu perhatian (${d.perhatian.length})`, `${akhir.labelPanjang} · murojaah wajib; santri yang belum ziyadah tidak dimasukkan${sisa > 0 ? ` · ${batas} teratas` : ''}`);
  if (daftar.length) tabel(['No', 'Nama', 'Kelas', 'Halaqah', 'Alasan'], daftar.map((s, i) => [i + 1, s.nama, s.kelas, s.halaqah, s.alasan.join(' · ')]), [], { 0: 10 });
  if (sisa > 0) {
    perlu(8);
    doc.setFont('helvetica', 'italic'); doc.setFontSize(8); doc.setTextColor(...hexKeRgb(WARNA.teksLemah));
    doc.text(`…dan ${sisa} santri lainnya. Lihat daftar lengkapnya di aplikasi (Laporan Lembaga › Perlu perhatian).`, M, y); y += 6;
  }

  if (!o.ringkas && o.catatan?.length) {
    bagian('Catatan & cara menghitung');
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8); doc.setTextColor(...hexKeRgb(WARNA.teksLemah));
    for (const c of o.catatan) {
      const b = doc.splitTextToSize(c, isi - 4) as string[]; perlu(b.length * 3.5 + 1);
      doc.text('•', M, y); doc.text(b, M + 3, y); y += b.length * 3.5 + 0.8;
    }
  }

  if (o.kop?.ttd && tinggiTtd(o.kop.ttd)) { y += 6; perlu(tinggiTtd(o.kop.ttd) + 4); gambarTtdPdf(doc, o.kop.ttd, M, y, isi, dicetak); }

  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i += 1) {
    doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(120);
    doc.text(denganMerek(`${o.lembaga} · ${o.judul} · halaman ${i}/${n}`), lebar / 2, tinggi - 7, { align: 'center' });
    doc.setTextColor(0);
  }
  return doc;
}
