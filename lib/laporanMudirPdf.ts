/**
 * Paket 13–14 · PDF Laporan Lembaga (kop surat, mendatar/tegak, isian santri, blok tanda tangan): isi sama dengan layar (kesimpulan, angka utama + pembanding, grafik tren,
 * perbandingan halaqah, capaian target per kelas, sebaran hafalan, ujian, daftar perhatian, tabel, catatan).
 * Data dari lib/analisisMudir.ts. Dibuat di browser (jsPDF) — grafik digambar langsung, bukan gambar.
 */
import { denganMerek } from './merek';
import { jsPDF } from 'jspdf';
import { autoTable, type CellHookData } from 'jspdf-autotable';
import { fmtA, kartuAngka, METRIK_HALAQAH, type AnalisisMudir, type BarisHalaqahMudir } from './analisisMudir';
import { garisTren, batangMendatar, batangTegak, batangKomposisi } from './grafikPdf';
import { WARNA, hexKeRgb, warnaKelancaran, RAMP_KELANCARAN } from './warnaMudir';
import { gambarKopPdf, gambarTtdPdf, kopTerisi, tinggiTtd, type DataKopLaporan } from './kopLaporan';
import type { RekapPertanyaan } from './isianBebas';
import { LABEL_PROYEKSI, type Kpi, type Rekomendasi, type StatusProyeksi } from './analisisMudir';
import type { Pertumbuhan } from './pertumbuhanTahun';

export interface DataPdfMudir {
  lembaga: string;
  judul: string;          // "Laporan Bulanan" / "Laporan Semester Ganjil"
  subjudul: string;
  analisis: AnalisisMudir;
  rincianSantri: boolean;
  catatan?: string[];
  semester: string;
  ringkasRaport?: { santri: number; lengkap: number; terbit: number } | null;
  /** Paket 14 */
  isian?: RekapPertanyaan[];
  kop?: DataKopLaporan | null;
  orientasi?: 'mendatar' | 'tegak';
  /** label periode pembanding isian santri (bulanan: periode lalu; semester: awal semester) */
  labelIsianLalu?: string | null;
  rekomendasi?: Rekomendasi[];
  /** PDF ringkas untuk rapat: halaman pertama + rekomendasi, proyeksi, tindak lanjut, tanda tangan */
  ringkas?: boolean;
  /** Paket 16: laporan tahunan (cakupan "Satu tahun ajaran") */
  tahunan?: { p: Pertumbuhan; ganjil: Kpi | null; genap: Kpi | null } | null;
}

const BIRU: [number, number, number] = [30, 64, 175];
const M = 14;
type DocAT = jsPDF & { lastAutoTable?: { finalY: number; startPageNumber?: number; pageNumber?: number } };
type Kol = Record<number, { halign?: 'left' | 'center' | 'right'; cellWidth?: number; fontStyle?: 'bold' }>;

const ratakanJudul = (kolom: Kol) => (data: { section: string; column: { index: number }; cell: { styles: { halign?: string } } }) => {
  if (data.section === 'head' && kolom[data.column.index]?.halign) data.cell.styles.halign = kolom[data.column.index].halign;
};

/** "+1,2" / "-0,4" / "" — ASCII karena huruf standar PDF tidak punya ▲▼. */
const selisih = (v: number | null | undefined, satuan = '') =>
  v === null || v === undefined ? '' : `${v > 0 ? '+' : v < 0 ? '-' : ''}${fmtA(Math.abs(v))}${satuan}`;

function judulBagian(doc: jsPDF, teks: string, y: number) {
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...hexKeRgb(WARNA.teks));
  doc.text(teks, M, y);
}

export function buatPdfMudir(d: DataPdfMudir): jsPDF {
  const tegak = d.orientasi === 'tegak';
  const doc = new jsPDF({ orientation: tegak ? 'portrait' : 'landscape', unit: 'mm', format: 'a4' }) as DocAT;
  const lebar = doc.internal.pageSize.getWidth();
  const tinggi = doc.internal.pageSize.getHeight();
  const a = d.analisis;
  const dicetak = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  const halBaru = (judul: string) => { doc.addPage(); judulBagian(doc, judul, 15); return 21; };
  /** posisi akhir isi non-tabel (catatan) agar blok tanda tangan tidak menimpa */
  let yAkhir: { hal: number; y: number } | null = null;
  /** y untuk isi berikutnya di halaman terakhir: di bawah tabel/grafik terakhir pada halaman itu. */
  const yLanjut = (jarak: number) => {
    const n = doc.getNumberOfPages();
    const t = doc.lastAutoTable;
    const halTabel = t?.startPageNumber ? t.startPageNumber + (t.pageNumber ?? 1) - 1 : 0;
    const k = [...(t && halTabel === n ? [t.finalY] : []), ...(yAkhir && yAkhir.hal === n ? [yAkhir.y] : [])];
    return (k.length ? Math.max(...k) : 21) + jarak;
  };

  // ---------------------------------------------------------------- halaman 1: kop/kepala, kesimpulan, angka utama, tren
  const isi = lebar - 2 * M;
  let y = 12;
  const adaKop = !!(d.kop && kopTerisi(d.kop.kop));
  if (adaKop) {
    y = gambarKopPdf(doc, d.kop!.kop, M, 10, isi) + 1;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); doc.setTextColor(...hexKeRgb(WARNA.teks));
    doc.text(`${d.judul.toUpperCase()} TAHFIDZ`, lebar / 2, y + 4, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
    doc.text(d.subjudul, lebar / 2, y + 9, { align: 'center', maxWidth: isi });
    y += 15;
  } else {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(14);
    doc.text(d.lembaga || 'Lembaga', M, 15);
    doc.setFontSize(12);
    doc.text(`Laporan Lembaga - ${d.judul}`, M, 22);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
    doc.text(d.subjudul, M, 27.5, { maxWidth: isi - 50 });
    doc.text(`Dicetak ${dicetak}`, lebar - M, 15, { align: 'right' });
    doc.setDrawColor(...BIRU); doc.setLineWidth(0.6); doc.line(M, 31, lebar - M, 31);
    y = 33;
  }

  // Kesimpulan: mendatar = kolom kiri; tegak = selebar halaman
  const kesW = tegak ? isi - 4 : isi * 0.46;
  judulBagian(doc, 'Kesimpulan', y + 5);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.6); doc.setTextColor(...hexKeRgb(WARNA.teks));
  let yk = y + 10.5;
  for (const k of a.kesimpulan) {
    const baris = doc.splitTextToSize(k, kesW - 4) as string[];
    doc.text('•', M, yk); doc.text(baris, M + 3.5, yk);
    yk += baris.length * 3.7 + 1.3;
  }
  // Angka utama: mendatar = kanan 2 kolom; tegak = di bawah kesimpulan, 3 kolom
  const kartu = kartuAngka(a, { panah: false, ringkasRaport: d.ringkasRaport });
  const kolomK = tegak ? 3 : 2;
  const kx = tegak ? M : M + kesW + 6;
  const ky = tegak ? yk + 2 : y + 2;
  const kw = ((tegak ? isi : lebar - M - kx) - (kolomK - 1) * 3) / kolomK; const kh = 15.5;
  kartu.forEach((c, i) => {
    const cx = kx + (i % kolomK) * (kw + 3); const cy = ky + Math.floor(i / kolomK) * (kh + 2.5);
    doc.setFillColor(248, 250, 252); doc.setDrawColor(226, 232, 240); doc.setLineWidth(0.2);
    doc.roundedRect(cx, cy, kw, kh, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.2); doc.setTextColor(...hexKeRgb(WARNA.teksLemah));
    doc.text(c.judul, cx + 2.5, cy + 4.3);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); doc.setTextColor(...hexKeRgb(WARNA.teks));
    doc.text(c.nilai, cx + 2.5, cy + 9.6);
    if (c.ket) { doc.setFont('helvetica', 'normal'); doc.setFontSize(6.8); doc.setTextColor(...hexKeRgb(WARNA.teksLemah)); doc.text(doc.splitTextToSize(c.ket, kw - 5)[0] as string, cx + 2.5, cy + 13.4); }
  });
  const bawahKartu = ky + Math.ceil(kartu.length / kolomK) * (kh + 2.5);
  let yTren = Math.max(tegak ? bawahKartu + 4 : Math.max(yk, bawahKartu) + 3);
  const tinggiTren = 55;
  if (yTren + tinggiTren > tinggi - 12) yTren = halBaru('Tren');
  const lebarTren = (isi - 8) / 3;
  const tTitik = (f: (t: AnalisisMudir['tren'][number]) => number | null) => a.tren.map((t) => ({ label: t.label, nilai: f(t) }));
  garisTren(doc, M, yTren, lebarTren, tinggiTren, { judul: 'Tren ziyadah per santri', ket: 'halaman per bulan', titik: tTitik((t) => t.ziyadah_per_santri), warna: WARNA.ziyadah });
  garisTren(doc, M + lebarTren + 4, yTren, lebarTren, tinggiTren, { judul: 'Tren murojaah per santri', ket: 'juz per bulan', titik: tTitik((t) => t.murojaah_juz_per_santri), warna: WARNA.murojaah });
  garisTren(doc, M + 2 * (lebarTren + 4), yTren, lebarTren, tinggiTren, { judul: 'Tren kehadiran santri', ket: '% hadir', titik: tTitik((t) => t.kehadiran), warna: WARNA.hadir, satuan: '%', maks: 100 });

  // ---------------------------------------------------------------- laporan tahunan: pertumbuhan setahun & Ganjil vs Genap
  if (d.tahunan) {
    const t = d.tahunan; const pt = t.p;
    let yy = halBaru('Pertumbuhan hafalan setahun');
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...hexKeRgb(WARNA.teks));
    const baris = [
      `Hafalan rata-rata: ${fmtA(pt.rataAwal)} juz (${pt.labelAwal}) -> ${fmtA(pt.rataAkhir)} juz (${pt.labelAkhir}); bertambah rata-rata ${fmtA(pt.rataNaik)} juz per santri.`,
      `Khatam 30 juz tahun ini: ${pt.khatamBaru} santri. Dihitung dari ${pt.lengkap} santri yang punya data awal & akhir${pt.tidakLengkap ? `; ${pt.tidakLengkap} santri datanya belum lengkap` : ''}.`,
    ];
    baris.forEach((b) => { doc.text(b, M, yy + 2, { maxWidth: isi }); yy += 5.5; });
    autoTable(doc, {
      startY: yy + 2, head: [['Kelas', 'Santri', 'Awal tahun', 'Akhir tahun', 'Bertambah']],
      body: pt.perKelas.map((k) => [k.kelas, k.n, `${fmtA(k.awal)} juz`, `${fmtA(k.akhir)} juz`, `+${fmtA(k.naik)} juz`]),
      theme: 'striped', styles: { fontSize: 8, cellPadding: 1.4 }, headStyles: { fillColor: BIRU },
      columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } }, margin: { left: M, right: M },
      didParseCell: ratakanJudul({ 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } }),
    });
    const f = (k: Kpi | null, g: (x: Kpi) => string) => (k ? g(k) : '-');
    const ukuran: [string, (x: Kpi) => string][] = [
      ['Santri aktif', (k) => String(k.santri_aktif)], ['Data terisi', (k) => fmtA(k.kelengkapan, '%')],
      ['Ziyadah per santri per bulan', (k) => (k.ziyadah_per_santri === null ? '-' : `${fmtA(k.ziyadah_per_santri)} hal`)],
      ['Murojaah per santri per bulan', (k) => (k.murojaah_juz_per_santri === null ? '-' : `${fmtA(k.murojaah_juz_per_santri)} juz`)],
      ['Kehadiran santri', (k) => fmtA(k.kehadiran, '%')], ['Rata-rata total hafalan', (k) => (k.rata_total_juz === null ? '-' : `${fmtA(k.rata_total_juz)} juz`)],
      ['Target hafalan tercapai', (k) => (k.target_hafalan_dinilai ? `${k.target_hafalan_tercapai} dari ${k.target_hafalan_dinilai}` : '-')],
    ];
    let y2 = yLanjut(8);
    if (y2 > tinggi - 50) y2 = halBaru('Semester Ganjil dibanding Genap'); else judulBagian(doc, 'Semester Ganjil dibanding Genap', y2 - 2);
    autoTable(doc, {
      startY: y2 + 1, head: [['Ukuran', 'Ganjil', 'Genap']], body: ukuran.map(([n, g]) => [n, f(t.ganjil, g), f(t.genap, g)]),
      theme: 'striped', styles: { fontSize: 8, cellPadding: 1.4 }, headStyles: { fillColor: BIRU },
      columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' } }, margin: { left: M, right: M },
      didParseCell: ratakanJudul({ 1: { halign: 'right' }, 2: { halign: 'right' } }),
    });
  }

  // ---------------------------------------------------------------- keputusan: rekomendasi, proyeksi target, tindak lanjut
  const URUT_P: StatusProyeksi[] = ['tercapai', 'diperkirakan_tercapai', 'diperkirakan_belum', 'belum_bisa'];
  {
    const rek = d.rekomendasi || [];
    let yy = halBaru(d.ringkas ? 'Rekomendasi, proyeksi target & tindak lanjut' : 'Rekomendasi tindakan');
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...hexKeRgb(WARNA.teksLemah));
    doc.text('Saran yang disusun dari temuan laporan, urut prioritas. Keputusan tetap di tangan pimpinan.', M, yy); yy += 2.5;
    autoTable(doc, {
      startY: yy,
      head: [['No', 'Bidang', 'Temuan', 'Saran', 'Sasaran']],
      body: rek.length ? rek.slice(0, d.ringkas ? 6 : 50).map((r) => [r.urut, r.bidang, r.temuan, r.saran, (d.ringkas && r.sasaran.length > 4 ? [...r.sasaran.slice(0, 4), `+${r.sasaran.length - 4} lainnya`] : r.sasaran).join(', ') || '-']) : [['', '', 'Tidak ada temuan yang perlu ditindaklanjuti.', '', '']],
      theme: 'striped', styles: { fontSize: 7.8, cellPadding: 1.4, valign: 'top' }, headStyles: { fillColor: BIRU },
      columnStyles: { 0: { cellWidth: 8, halign: 'center' }, 1: { cellWidth: 20, fontStyle: 'bold' }, 2: { cellWidth: tegak ? 52 : 85 }, 3: { cellWidth: tegak ? 50 : 70 } },
    });
    const p = a.proyeksi;
    if (p.dinilai) {
      let y2 = yLanjut(8);
      if (y2 > tinggi - 45) y2 = halBaru('Proyeksi target hafalan akhir semester'); else judulBagian(doc, 'Proyeksi target hafalan akhir semester', y2 - 2);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...hexKeRgb(WARNA.teksLemah));
      doc.text(`Perkiraan = hafalan sekarang + laju ziyadah 3 periode terakhir x ${p.sisa_bulan !== null ? `sisa ${fmtA(p.sisa_bulan)} bulan` : 'sisa bulan (tanggal akhir semester belum diatur)'}.`, M, y2 + 2.5);
      autoTable(doc, {
        startY: y2 + 4.5,
        head: [['Kelas', ...URUT_P.map((k) => LABEL_PROYEKSI[k])]],
        body: [...p.perKelas.map((x) => [x.kelas, ...URUT_P.map((k) => x.hitung[k])]), ['Lembaga', ...URUT_P.map((k) => p.hitung[k])]],
        theme: 'grid', styles: { fontSize: 7.8, cellPadding: 1.3, halign: 'right' }, headStyles: { fillColor: BIRU, halign: 'right' },
        columnStyles: { 0: { halign: 'left', fontStyle: 'bold', cellWidth: 30 } },
        didParseCell: (c: CellHookData) => {
          if (c.section === 'head' && c.column.index === 0) c.cell.styles.halign = 'left';
          if (c.section === 'body' && c.row.index === p.perKelas.length) c.cell.styles.fontStyle = 'bold';
        },
      });
    }
    const t = a.tindakLanjut;
    if (t && t.total && d.ringkas) {
      const y3 = yLanjut(6);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.6); doc.setTextColor(...hexKeRgb(WARNA.teks));
      doc.text(`Tindak lanjut daftar perhatian ${t.label}: ${t.total} santri; ${t.membaik.length} membaik, ${t.tetap.length} tetap, ${t.memburuk.length} memburuk. ${t.baru} santri baru masuk daftar.`, M, y3, { maxWidth: lebar - 2 * M });
      yAkhir = { hal: doc.getNumberOfPages(), y: y3 + 2 };
    } else if (t && t.total) {
      let y3 = yLanjut(8);
      if (y3 > tinggi - 30) y3 = halBaru(`Tindak lanjut daftar perhatian ${t.label}`); else judulBagian(doc, `Tindak lanjut daftar perhatian ${t.label}`, y3 - 2);
      autoTable(doc, {
        startY: y3 + 1,
        head: [['Santri di daftar perhatian ' + t.label, 'Membaik', 'Tetap', 'Memburuk', 'Baru masuk daftar']],
        body: [[t.total, t.membaik.length, t.tetap.length, t.memburuk.length, t.baru]],
        theme: 'grid', styles: { fontSize: 8.5, cellPadding: 1.5, halign: 'center' }, headStyles: { fillColor: BIRU, halign: 'center' },
      });
    }
  }

  if (!d.ringkas) {
  // ---------------------------------------------------------------- perbandingan halaqah (2 grafik per halaman)
  const pasangan: [number, number][] = [[0, 2], [1, 3], [4, 5]];
  const tandai = new Set(a.perhatian.halaqah.map((h) => h.halaqah_id));
  // mendatar: dua grafik berdampingan; tegak: dua grafik bertumpuk
  const perHal = Math.max(1, Math.floor(((tegak ? (tinggi - 21 - 12) / 2 - 8 : tinggi - 21 - 12) - 10) / 4.6));
  for (const [i1, i2] of pasangan) {
    const m1 = METRIK_HALAQAH[i1]; const m2 = METRIK_HALAQAH[i2];
    const urut = (m: typeof m1) => [...a.perHalaqah].sort((x, z) => (Number(z[m.kunci] ?? -1) - Number(x[m.kunci] ?? -1)));
    const b1 = urut(m1); const b2 = urut(m2);
    if (!b1.some((h) => h[m1.kunci] !== null) && !b2.some((h) => h[m2.kunci] !== null)) continue;
    for (let s = 0; s < Math.max(b1.length, 1); s += perHal) {
      const yy = halBaru(`Perbandingan halaqah${s ? ' (lanjutan)' : ''}`);
      const w = tegak ? lebar - 2 * M : (lebar - 2 * M - 10) / 2;
      const gambar = (m: typeof m1, b: BarisHalaqahMudir[], x: number, y0: number) => {
        const r = m.rujukan(a);
        return batangMendatar(doc, x, y0, w, {
          judul: m.label, ket: `tanda ! = halaqah dalam daftar perhatian${m.kunci === 'ziyadah_per_santri' ? '; - = tidak ada ziyadah (kosong/khatam)' : ''}`,
          baris: b.slice(s, s + perHal).map((h) => ({ label: h.halaqah, nilai: h[m.kunci] as number | null, tandai: tandai.has(h.halaqah_id) })),
          warna: WARNA[m.warna],
          satuan: m.satuan, maks: m.maks, rujukan: r !== null ? { nilai: r, label: `${m.labelRujukan} ${fmtA(r)}${m.satuan}` } : null,
        });
      };
      const h1 = gambar(m1, b1, M, yy);
      if (tegak) gambar(m2, b2, M, yy + h1 + 6); else gambar(m2, b2, M + w + 10, yy);
    }
  }

  // ---------------------------------------------------------------- target per kelas, sebaran hafalan, ujian, kelancaran
  {
    const yy = halBaru('Capaian target, sebaran hafalan & ujian');
    const w = tegak ? lebar - 2 * M : (lebar - 2 * M - 10) / 2;
    const kelas = a.perKelas.filter((k) => k.target_hafalan !== null);
    const hKiri = kelas.length
      ? batangMendatar(doc, M, yy, w, {
        judul: 'Capaian target hafalan semester per kelas', ket: 'rata-rata total hafalan / target kelas (maks. 100%)',
        baris: kelas.slice(0, 30).map((k) => ({ label: `${k.marhalah} ${k.kelas}`, nilai: k.capaian_hafalan, teks: `${fmtA(k.capaian_hafalan, '%')} · ${k.tercapai}/${k.dinilai} tercapai` })),
        warna: WARNA.ziyadah, satuan: '%', maks: 100, rujukan: { nilai: 100, label: 'target' }, ruangTeks: 34,
      })
      : (doc.setFontSize(8), doc.text('Target hafalan per kelas belum diatur untuk semester ini.', M, yy + 4), 8);
    const xKanan = tegak ? M : M + w + 10;
    const yAwalKanan = tegak ? yy + hKiri + 6 : yy;
    batangTegak(doc, xKanan, yAwalKanan, w, 60, { judul: 'Sebaran total hafalan santri', ket: 'jumlah santri per kelompok juz', baris: a.sebaranJuz, warna: WARNA.ziyadah });
    let yKanan = yAwalKanan + 66;
    if (a.ujian && a.ujian.perPeriode.some((p) => p.n)) {
      const h = batangMendatar(doc, xKanan, yKanan, w, {
        judul: `Ujian bulanan semester ${d.semester}`, ket: `rata-rata nilai per ujian · KKM ${a.ujian.kkm}`,
        baris: a.ujian.perPeriode.map((p) => ({ label: `${p.label} (${p.n})`, nilai: p.rata, teks: `${fmtA(p.rata)} · ${fmtA(p.lulus_persen, '%')} lulus` })),
        warna: WARNA.ziyadah, maks: 100, ruangTeks: 30, rujukan: { nilai: a.ujian.kkm, label: `KKM ${a.ujian.kkm}` },
      });
      yKanan += h + 4;
    }
    const adaKel = a.kelancaran.some((x) => x.label !== 'Belum dinilai' && x.n > 0);
    if (adaKel && yKanan < tinggi - 40) {
      const leg = a.kelancaran.map((x) => ({ k: x.label, warna: warnaKelancaran(x.label, a.urutanKelancaran) }));
      batangKomposisi(doc, xKanan, yKanan, w, {
        judul: 'Sebaran predikat kelancaran', ket: 'per halaqah (santri terekap)', legenda: leg,
        baris: a.perHalaqah.slice(0, Math.floor((tinggi - 20 - yKanan - 12) / 4.6)).map((h) => ({ label: h.halaqah, bagian: leg.map((l) => ({ k: l.k, n: h.kelancaran[l.k] || 0, warna: l.warna })) })),
      });
    }
  }

  // ---------------------------------------------------------------- daftar perhatian
  {
    const yy = halBaru('Daftar perhatian');
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...hexKeRgb(WARNA.teksLemah));
    doc.text('Halaqah & santri yang perlu ditindaklanjuti, urut dari yang paling berat. Ambang ada di Catatan.', M, yy);
    autoTable(doc, {
      startY: yy + 3,
      head: [['Halaqah', "Musammi'", 'Alasan']],
      body: a.perhatian.halaqah.length ? a.perhatian.halaqah.map((h) => [h.halaqah, h.musammi, h.alasan.join('; ')]) : [['-', '-', 'Tidak ada halaqah yang perlu perhatian khusus.']],
      theme: 'striped', styles: { fontSize: 8, cellPadding: 1.4 }, headStyles: { fillColor: BIRU },
      columnStyles: { 0: { cellWidth: 40, fontStyle: 'bold' }, 1: { cellWidth: 55 } },
    });
    const maksS = 60;
    autoTable(doc, {
      startY: (doc.lastAutoTable?.finalY ?? yy) + 5,
      head: [['No', 'Santri', 'Kelas', 'Halaqah', 'Kehadiran', 'Ziyadah/bln', 'Total juz', 'Alasan']],
      body: a.perhatian.santri.length ? a.perhatian.santri.slice(0, maksS).map((s, i) => [i + 1, s.nama, `${s.marhalah} ${s.kelas}`.trim(), s.halaqah, fmtA(s.kehadiran, '%'), fmtA(s.ziyadah_per_bulan), fmtA(s.total_juz), s.alasan.join('; ')])
        : [['', 'Tidak ada santri yang perlu perhatian khusus.', '', '', '', '', '', '']],
      theme: 'striped', styles: { fontSize: 7.8, cellPadding: 1.3 }, headStyles: { fillColor: BIRU },
      columnStyles: { 0: { cellWidth: 9, halign: 'center' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' } },
      didParseCell: ratakanJudul({ 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' } }),
    });
    if (a.perhatian.santri.length > maksS) {
      doc.setFontSize(7.5); doc.setTextColor(...hexKeRgb(WARNA.teksLemah));
      doc.text(`... dan ${a.perhatian.santri.length - maksS} santri lainnya (lihat layar Laporan Mudir).`, M, (doc.lastAutoTable?.finalY ?? 0) + 4);
    }
  }

  // ---------------------------------------------------------------- kinerja musammi' & daftar proyeksi belum tercapai (lengkap)
  if (a.musammi.length) {
    const yy = halBaru("Kinerja per musammi'");
    const KOLM: Kol = { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'center' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' }, 8: { halign: 'right' }, 9: { halign: 'right' } };
    autoTable(doc, {
      startY: yy,
      head: [["Musammi' (halaqah)", 'Santri', 'Hadir (sesi)', 'Badal', 'Form', 'Ziyadah/santri', 'Kehadiran santri', 'Ujian (lulus)', 'Ziyadah 0', 'Proyeksi belum']],
      body: a.musammi.map((m) => [`${m.musammi}\n${m.halaqah.join(', ')}`, m.santri, `${fmtA(m.kehadiran, '%')} (${m.total_sesi})`, m.badal, `${m.form_terkirim}/${m.form_diharapkan}`,
        `${fmtA(m.ziyadah_per_santri)}${m.selisih_ziyadah !== null && Math.abs(m.selisih_ziyadah) >= 0.05 ? ` (${selisih(m.selisih_ziyadah)})` : ''}`, fmtA(m.kehadiran_santri, '%'),
        m.ujian_rata !== null ? `${fmtA(m.ujian_rata)} (${fmtA(m.ujian_lulus_persen, '%')})` : '-', m.ziyadah_nol, m.diperkirakan_belum]),
      theme: 'striped', styles: { fontSize: 7.8, cellPadding: 1.3 }, headStyles: { fillColor: BIRU, fontSize: 7.6 },
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: tegak ? 38 : 55 }, ...KOLM }, didParseCell: ratakanJudul(KOLM),
    });
  }
  {
    const belum = a.perSantri.filter((s) => s.proyeksi?.status === 'diperkirakan_belum').sort((x, y) => (y.proyeksi!.kurang_juz ?? 0) - (x.proyeksi!.kurang_juz ?? 0));
    if (belum.length) {
      const yy = halBaru(`Santri diperkirakan belum mencapai target (${belum.length})`);
      const KOLP: Kol = { 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' }, 8: { halign: 'right' }, 9: { halign: 'right' } };
      autoTable(doc, {
        startY: yy,
        head: [['No', 'Santri', 'Kelas', 'Halaqah', 'Hafalan (juz)', 'Target (juz)', 'Kurang (juz)', 'Perkiraan akhir', 'Laju hal/bln', 'Perlu hal/bln']],
        body: belum.map((s, i) => [i + 1, s.nama, `${s.marhalah} ${s.kelas}`.trim(), s.halaqah, fmtA(s.total_juz), fmtA(s.target_hafalan), fmtA(s.proyeksi!.kurang_juz), fmtA(s.proyeksi!.perkiraan_juz), fmtA(s.proyeksi!.laju_hal), fmtA(s.proyeksi!.perlu_hal)]),
        theme: 'striped', styles: { fontSize: 7.6, cellPadding: 1.2 }, headStyles: { fillColor: BIRU },
        columnStyles: { 0: { cellWidth: 9, halign: 'center' }, 1: { fontStyle: 'bold' }, ...KOLP }, didParseCell: ratakanJudul(KOLP),
      });
    }
  }

  // ---------------------------------------------------------------- tabel per halaqah & per kelas
  {
    const yy = halBaru('Rekap per halaqah');
    const KOL: Kol = { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' }, 8: { halign: 'right' }, 9: { halign: 'right' }, 10: { halign: 'right' }, 11: { halign: 'center' } };
    autoTable(doc, {
      startY: yy,
      head: [['Halaqah', "Musammi'", 'Santri (terekap)', 'Ziyadah/santri/bln', 'Selisih', 'Murojaah juz/bln', 'Kehadiran', "Hadir musammi'", 'Total juz', 'Capaian target', 'Ujian (lulus)', 'Form']],
      body: a.perHalaqah.map((h) => [
        h.halaqah, h.musammi, `${h.santri_aktif} (${h.santri_terekap})`, fmtA(h.ziyadah_per_santri), selisih(h.selisih_ziyadah) || '-',
        fmtA(h.murojaah_juz_per_santri), fmtA(h.kehadiran, '%'), fmtA(h.kehadiran_musammi, '%'), fmtA(h.rata_total_juz),
        fmtA(h.capaian_hafalan, '%'), h.ujian_n ? `${fmtA(h.ujian_rata)} (${fmtA(h.ujian_lulus_persen, '%')})` : '-', `${h.form_terkirim}/${h.form_diharapkan}`,
      ]),
      theme: 'striped', styles: { fontSize: 7.8, cellPadding: 1.3 }, headStyles: { fillColor: BIRU, fontSize: 7.6 },
      columnStyles: { 0: { fontStyle: 'bold' }, ...KOL }, didParseCell: ratakanJudul(KOL),
    });
    if (a.perKelas.length) {
      let y2 = (doc.lastAutoTable?.finalY ?? yy) + 8;
      if (y2 > tinggi - 40) y2 = halBaru('Rekap per kelas'); else judulBagian(doc, 'Rekap per kelas', y2 - 2);
      const KOLK: Kol = { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' } };
      autoTable(doc, {
        startY: y2 + 1,
        head: [['Marhalah', 'Kelas', 'Santri', 'Ziyadah/santri/bln', 'Rata total juz', 'Target (juz)', 'Capaian', 'Tercapai']],
        body: a.perKelas.map((k) => [k.marhalah, k.kelas, k.santri, fmtA(k.ziyadah_per_santri), fmtA(k.rata_total_juz), fmtA(k.target_hafalan), fmtA(k.capaian_hafalan, '%'), k.dinilai ? `${k.tercapai}/${k.dinilai}` : '-']),
        theme: 'striped', styles: { fontSize: 8, cellPadding: 1.3 }, headStyles: { fillColor: BIRU }, columnStyles: KOLK, didParseCell: ratakanJudul(KOLK),
      });
    }
  }

  // ---------------------------------------------------------------- isian santri (pertanyaan tambahan Rekap Periode)
  const qs = (d.isian || []).filter((q) => q.terisi);
  if (qs.length) {
    const yy = halBaru('Isian santri');
    const ringkas = qs.filter((q) => q.jenis !== 'text');
    const nilaiLembaga = (q: RekapPertanyaan) => q.nilai;
    const LL = d.labelIsianLalu || null;
    if (ringkas.length) {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...hexKeRgb(WARNA.teksLemah));
      doc.text(LL ? `Jawaban terakhir tiap santri dibanding ${LL} (kelompok santri yang sama). Sebaran: ${LL} -> sekarang.` : 'Jawaban terakhir tiap santri dalam rentang laporan.', M, yy);
      autoTable(doc, {
        startY: yy + 2.5,
        head: [['Pertanyaan', 'Dijawab', LL ? `Sebaran jawaban (${LL} -> sekarang)` : 'Sebaran jawaban', ...(LL ? [LL] : []), 'Sekarang', ...(LL ? ['Selisih', 'Santri naik / turun / tetap'] : [])]],
        body: ringkas.map((q) => {
          const t = q.opsi.reduce((x, o) => x + o.n, 0); const tl = q.opsi.reduce((x, o) => x + o.nLalu, 0);
          const p = (n: number, tot: number) => fmtA(tot ? (100 * n) / tot : null, '%', 0);
          const sebaran = q.jenis === 'number' ? `${fmtA(q.angka.min)} - ${fmtA(q.angka.maks)}`
            : q.opsi.map((o) => (LL ? `${o.label} ${p(o.nLalu, tl)} -> ${p(o.n, t)}` : `${o.label} ${o.n} (${p(o.n, t)})`)).join('\n');
          const sat = q.jenis === 'boolean' ? '% Ya' : '';
          return [q.label, `${q.terisi}/${q.total}`, sebaran, ...(LL ? [fmtA(q.nilaiLalu) + (q.nilaiLalu !== null ? sat : '')] : []), fmtA(q.nilai) + (q.nilai !== null ? sat : ''),
            ...(LL ? [q.nilai !== null && q.nilaiLalu !== null ? selisih(q.nilai - q.nilaiLalu) || '0' : '-',
              q.perubahan.dibandingkan ? `${q.perubahan.naik} / ${q.perubahan.turun} / ${q.perubahan.tetap}` : '-'] : [])];
        }),
        theme: 'striped', styles: { fontSize: 7.8, cellPadding: 1.4 }, headStyles: { fillColor: BIRU, fontSize: 7.6 },
        columnStyles: LL
          ? { 0: { fontStyle: 'bold', cellWidth: 34 }, 1: { halign: 'right', cellWidth: 15 }, 3: { halign: 'right', cellWidth: 18 }, 4: { halign: 'right', cellWidth: 18 }, 5: { halign: 'right', cellWidth: 16 }, 6: { halign: 'center', cellWidth: 26 } }
          : { 0: { fontStyle: 'bold', cellWidth: 42 }, 1: { halign: 'right', cellWidth: 18 }, 3: { halign: 'right', cellWidth: 24 } },
        didParseCell: ratakanJudul(LL ? { 1: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'center' } } : { 1: { halign: 'right' }, 3: { halign: 'right' } }),
      });
      // santri yang menurun (semua pertanyaan berskor)
      const turun = ringkas.flatMap((q) => q.turun.map((t) => ({ q: q.label, ...t })));
      if (LL && turun.length) {
        let yT = yLanjut(8);
        if (yT > tinggi - 40) yT = halBaru(`Isian santri: menurun dibanding ${LL}`); else judulBagian(doc, `Santri yang jawabannya menurun dibanding ${LL} (${turun.length})`, yT - 2);
        autoTable(doc, {
          startY: yT + 1,
          head: [['Santri', 'Halaqah', 'Pertanyaan', LL, 'Sekarang']],
          body: turun.sort((x, y) => x.santri.halaqah.localeCompare(y.santri.halaqah, 'id', { numeric: true }) || x.santri.nama.localeCompare(y.santri.nama)).slice(0, 120)
            .map((t) => [t.santri.nama, t.santri.halaqah, t.q, t.dari, t.ke]),
          theme: 'striped', styles: { fontSize: 7.6, cellPadding: 1.2 }, headStyles: { fillColor: BIRU },
          columnStyles: { 0: { fontStyle: 'bold' } },
        });
      }
      // matriks skor per halaqah
      const kolom = ringkas.filter((q) => q.nilai !== null);
      if (kolom.length) {
        let y2 = (doc.lastAutoTable?.finalY ?? yy) + 8;
        if (y2 > tinggi - 40) y2 = halBaru('Isian santri: skor per halaqah'); else judulBagian(doc, 'Nilai per halaqah', y2 - 2);
        const halaqah = kolom[0].perHalaqah.map((h) => h.halaqah);
        autoTable(doc, {
          startY: y2 + 1,
          head: [['Halaqah', ...kolom.map((q) => q.label)]],
          body: [...halaqah.map((h) => [h, ...kolom.map((q) => { const r = q.perHalaqah.find((x) => x.halaqah === h); return `${fmtA(r?.skor ?? null)}${LL && r?.selisih !== null && r?.selisih !== undefined ? ` (${selisih(r.selisih) || '0'})` : ''}`; })]),
            ['Lembaga', ...kolom.map((q) => `${fmtA(nilaiLembaga(q))}${LL && q.nilai !== null && q.nilaiLalu !== null ? ` (${selisih(q.nilai - q.nilaiLalu) || '0'})` : ''}`)]],
          theme: 'grid', styles: { fontSize: 7.8, cellPadding: 1.2, halign: 'right' }, headStyles: { fillColor: BIRU, halign: 'right' },
          columnStyles: { 0: { halign: 'left', fontStyle: 'bold', cellWidth: 26 } },
          didParseCell: (c: CellHookData) => {
            if (c.section === 'head' && c.column.index === 0) c.cell.styles.halign = 'left';
            if (c.section === 'body' && c.row.index === halaqah.length) c.cell.styles.fontStyle = 'bold';
          },
        });
        doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...hexKeRgb(WARNA.teksLemah));
        doc.text(`Nilai = rata-rata skor pilihan (Ya/Tidak = % Ya; angka = rata-rata)${LL ? `; dalam kurung = selisih dari ${LL}` : ''}.`, M, (doc.lastAutoTable?.finalY ?? 0) + 4);
      }
      // sebaran per halaqah (komposisi) untuk pertanyaan pilihan
      const pilihan = ringkas.filter((q) => q.jenis !== 'number' && q.perHalaqah.length);
      const wK = tegak ? lebar - 2 * M : (lebar - 2 * M - 10) / 2;
      const tinggiK = (q: RekapPertanyaan) => 12 + q.perHalaqah.length * 4.6;
      let yK = tinggi; let kiri = true; let tinggiBaris = 0;
      for (const q of pilihan) {
        const leg = q.opsi.map((o, i) => ({ k: o.label, warna: RAMP_KELANCARAN[q.opsi.length <= 1 ? 0 : Math.round((i * (RAMP_KELANCARAN.length - 1)) / (q.opsi.length - 1))] }));
        const gambar = (x: number, y0: number) => batangKomposisi(doc, x, y0, wK, {
          judul: q.label, ket: `${q.nilai !== null ? `nilai lembaga ${fmtA(q.nilai)}${LL && q.nilaiLalu !== null ? ` (${LL}: ${fmtA(q.nilaiLalu)})` : ''} · ` : ''}${q.terisi} santri menjawab`, legenda: leg,
          baris: q.perHalaqah.map((r) => ({ label: r.halaqah, bagian: leg.map((l) => ({ k: l.k, n: r.hitung[l.k] || 0, warna: l.warna })) })),
        });
        const h = tinggiK(q);
        if (tegak || kiri) {
          if (yK + h > tinggi - 12) yK = halBaru('Isian santri: sebaran jawaban per halaqah');
          const t = gambar(M, yK);
          if (tegak) yK += t + 6; else { tinggiBaris = t; kiri = false; }
        } else {
          const t = gambar(M + wK + 10, yK);
          yK += Math.max(tinggiBaris, t) + 6; kiri = true;
        }
      }
      if (pilihan.length) yAkhir = { hal: doc.getNumberOfPages(), y: kiri ? yK : yK + tinggiBaris + 6 };
    }
    // jawaban teks (setelah grafik komposisi selalu mulai di halaman baru agar tidak menimpa)
    let mulaiBaru = ringkas.some((q) => q.jenis !== 'number' && q.perHalaqah.length);
    for (const q of qs.filter((x) => x.jenis === 'text')) {
      let y3 = yLanjut(8);
      if (mulaiBaru || y3 > tinggi - 40) { mulaiBaru = false; y3 = halBaru(`Isian santri: ${q.label}`); } else judulBagian(doc, q.label, y3 - 2);
      autoTable(doc, {
        startY: y3 + 1,
        head: [['Santri', 'Halaqah', 'Jawaban']],
        body: q.teks.map((t) => [t.santri.nama, t.santri.halaqah, t.jawaban]),
        theme: 'striped', styles: { fontSize: 7.8, cellPadding: 1.3 }, headStyles: { fillColor: BIRU },
        columnStyles: { 0: { cellWidth: 45, fontStyle: 'bold' }, 1: { cellWidth: 24 } },
      });
    }
  }

  // ---------------------------------------------------------------- rincian santri
  if (d.rincianSantri && a.perSantri.length) {
    const yy = halBaru('Rincian per santri');
    const KOLS: Kol = { 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' }, 8: { halign: 'right' }, 9: { halign: 'right' } };
    autoTable(doc, {
      startY: yy,
      head: [['No', 'Nama', 'Kelas', 'Halaqah', 'Ziyadah (hal)', 'Murojaah juz/bln', 'Kehadiran', 'Total juz', 'Target', 'Ujian', 'Kelancaran']],
      body: a.perSantri.map((s, i) => [
        i + 1, s.nama, `${s.marhalah} ${s.kelas}`.trim(), s.halaqah, s.terekap ? fmtA(s.ziyadah) : 'belum direkap', fmtA(s.murojaah_juz_per_bulan),
        fmtA(s.kehadiran, '%'), fmtA(s.total_juz), fmtA(s.target_hafalan), fmtA(s.ujian_rata), s.kelancaran || '-',
      ]),
      theme: 'striped', styles: { fontSize: 7.6, cellPadding: 1.2 }, headStyles: { fillColor: BIRU },
      columnStyles: { 0: { cellWidth: 9, halign: 'center' }, ...KOLS }, didParseCell: ratakanJudul(KOLS),
    });
  }

  // ---------------------------------------------------------------- catatan
  if (d.catatan?.length) {
    doc.setPage(doc.getNumberOfPages());
    let yc = yLanjut(8);
    if (yc > tinggi - 12 - d.catatan.length * 4) yc = halBaru('Catatan & cara menghitung');
    else judulBagian(doc, 'Catatan & cara menghitung', yc - 2);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8); doc.setTextColor(...hexKeRgb(WARNA.teksLemah));
    let yy = yc + 3;
    for (const c of d.catatan) {
      const b = doc.splitTextToSize(c, lebar - 2 * M - 4) as string[];
      if (yy + b.length * 3.5 > tinggi - 12) { yy = halBaru('Catatan (lanjutan)'); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8); doc.setTextColor(...hexKeRgb(WARNA.teksLemah)); }
      doc.text('•', M, yy); doc.text(b, M + 3, yy);
      yy += b.length * 3.5 + 0.8;
    }
    yAkhir = { hal: doc.getNumberOfPages(), y: yy };
  }

  } // akhir bagian PDF lengkap

  // ---------------------------------------------------------------- blok tanda tangan
  if (d.kop?.ttd && tinggiTtd(d.kop.ttd)) {
    doc.setPage(doc.getNumberOfPages());
    let yt = yLanjut(10);
    if (yt + tinggiTtd(d.kop.ttd) > tinggi - 12) yt = halBaru('Pengesahan') + 4;
    gambarTtdPdf(doc, d.kop.ttd, M, yt, lebar - 2 * M, dicetak);
  }

  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(120);
    doc.text(denganMerek(`${d.lembaga} · ${d.judul} · halaman ${i}/${n}`), lebar / 2, tinggi - 7, { align: 'center' });
    doc.setTextColor(0);
  }
  return doc;
}
