/**
 * Paket 26 · pemeriksaan impor Ujian Semester (tanpa akses database, mudah diuji).
 * Satu baris = satu juz (Juz + Kabir + Shoghir, atau Nilai Custom) ATAU satu santri "materi saja"
 * (kolom Materi (Juz) diisi, Juz/Kabir/Shoghir kosong).
 *  - Santri dikenali lewat ID atau NIS (lib/cocokSantri).
 *  - Kabir/Shoghir kosong TIDAK dianggap 0: wajib diisi angka (0 bila tidak ada kesalahan), kecuali Nilai Custom diisi.
 *  - Bila satu baris juz santri galat, semua baris juz santri itu ditahan (tidak menyimpan nilai sebagian).
 *  - Baris kosong dan baris yang sama persis dengan data tersimpan dilewati.
 */
import { teksSel } from './excel';
import { tandaiGanda, type BarisImpor } from './pratinjauImpor';
import { cocokSantri, type SantriKunci } from './cocokSantri';
import { ringkasDaftarJuz, type JuzKhoto } from './ujian';

export const KOLOM_IMPOR_SEMESTER = ['ID', 'NIS', 'Nama', 'Materi (Juz)', 'Juz', 'Kabir', 'Shoghir', 'Nilai Custom'];

export type JuzImpor = JuzKhoto & { nilai_custom: number | null };
export type DataImporSemester =
  | { jenis: 'juz'; sid: number; juz: JuzImpor }
  | { jenis: 'materi'; sid: number; materi: string };

export interface KonteksImporSemester {
  daftar: SantriKunci[];
  /** Nilai raport santri di semester ini (bila ada). */
  nilaiAda: (sid: number) => { materi_juz?: string | null; juz_scores?: JuzKhoto[] } | null | undefined;
  /** Materi yang sudah disimpan tanpa nilai. */
  materiAda: (sid: number) => string | undefined;
}

export interface HasilImporSemester { baris: BarisImpor<DataImporSemester>[]; kosong: number; sama: number }

const ambil = (row: Record<string, unknown>, ...kunci: string[]) => {
  for (const k of kunci) {
    const key = Object.keys(row).find((x) => x.toLowerCase().trim() === k);
    const v = key === undefined ? '' : teksSel(row[key]);
    if (v) return v;
  }
  return '';
};
const rapi = (t?: string | null) => String(t ?? '').trim();

export function periksaImporSemester(rows: Record<string, unknown>[], k: KonteksImporSemester): HasilImporSemester {
  let kosong = 0;
  let sama = 0;
  const baris: BarisImpor<DataImporSemester>[] = [];
  rows.forEach((row, i) => {
    const no = i + 2;
    const idTeks = ambil(row, 'id'); const nis = ambil(row, 'nis');
    const materi = ambil(row, 'materi (juz)', 'materi');
    const juzT = ambil(row, 'juz'); const kabirT = ambil(row, 'kabir'); const shoghirT = ambil(row, 'shoghir');
    const custT = ambil(row, 'nilai custom').replace(',', '.');
    if (!materi && !juzT && !kabirT && !shoghirT && !custT) { kosong++; return; }
    const c = cocokSantri(k.daftar, { id: idTeks, nis }, { konteks: 'di daftar ujian semester ini' });
    const tampil = { ID: idTeks, NIS: nis, Nama: c.santri?.nama || ambil(row, 'nama'), 'Materi (Juz)': materi, Juz: juzT, Kabir: kabirT, Shoghir: shoghirT, 'Nilai Custom': custT };
    if (!c.santri) { baris.push({ no, status: 'galat', tampil, pesan: [c.galat || 'Isi ID atau NIS santri'] }); return; }
    const sid = Number(c.santri.id);

    if (!juzT) {
      if (kabirT || shoghirT || custT) { baris.push({ no, status: 'galat', tampil, pesan: ['Juz kosong. Isi nomor juz untuk khoto/nilai di baris ini'] }); return; }
      baris.push({ no, status: 'baru', tampil, pesan: [], data: { jenis: 'materi', sid, materi } });
      return;
    }
    const pesan: string[] = [];
    const juz = Number(juzT);
    if (!(Number.isInteger(juz) && juz >= 1 && juz <= 30)) pesan.push(`Juz "${juzT}" harus 1–30`);
    const cust = custT === '' ? null : Number(custT);
    if (cust !== null && !(Number.isFinite(cust) && cust >= 0 && cust <= 100)) pesan.push(`Nilai custom "${custT}" harus 0–100`);
    if (cust === null && (!kabirT || !shoghirT)) pesan.push('Isi Kabir dan Shoghir (tulis 0 bila tidak ada kesalahan), atau isi Nilai Custom');
    const kabir = kabirT ? Number(kabirT) : 0; const shoghir = shoghirT ? Number(shoghirT) : 0;
    if (kabirT && !(Number.isInteger(kabir) && kabir >= 0)) pesan.push(`Kabir "${kabirT}" harus bilangan bulat ≥ 0`);
    if (shoghirT && !(Number.isInteger(shoghir) && shoghir >= 0)) pesan.push(`Shoghir "${shoghirT}" harus bilangan bulat ≥ 0`);
    if (pesan.length) { baris.push({ no, status: 'galat', tampil, pesan }); return; }
    baris.push({ no, status: 'baru', tampil, pesan: [], data: { jenis: 'juz', sid, juz: { juz, kabir, shoghir, nilai_custom: cust } } });
  });

  // Juz yang sama untuk santri yang sama di dua baris = galat
  const cekJuz = tandaiGanda(baris, (b) => (b.data?.jenis === 'juz' ? `${b.data.sid}|${b.data.juz.juz}` : ''), 'Juz santri ini');
  // Satu santri cukup satu baris "materi saja"
  const cek = tandaiGanda(cekJuz, (b) => (b.data?.jenis === 'materi' ? `m${b.data.sid}` : ''), 'Materi santri ini');

  // Kelompokkan baris juz per santri: satu galat → semua baris juz santri itu ditahan
  const sidGalat = new Map<number, number[]>();
  cek.forEach((b) => {
    if (b.status !== 'galat') return;
    const id = idDariTampil(b, k.daftar);
    if (id !== null && (b.tampil.Juz || b.tampil.Kabir || b.tampil.Shoghir)) sidGalat.set(id, [...(sidGalat.get(id) || []), b.no]);
  });
  const perSantri = new Map<number, BarisImpor<DataImporSemester>[]>();
  cek.forEach((b) => { if (b.data?.jenis === 'juz') perSantri.set(b.data.sid, [...(perSantri.get(b.data.sid) || []), b]); });

  const keluar: BarisImpor<DataImporSemester>[] = [];
  const lewati = new Set<number>();
  perSantri.forEach((daftarBaris, sid) => {
    const galat = sidGalat.get(sid);
    if (galat) {
      daftarBaris.forEach((b) => { b.status = 'galat'; b.pesan = [`Ditahan: baris juz lain santri ini galat (baris ${galat.join(', ')}); perbaiki dulu agar nilainya lengkap`]; b.data = undefined; });
      return;
    }
    const t = k.nilaiAda(sid);
    const juzFile = daftarBaris.map((b) => (b.data as { juz: JuzImpor }).juz).sort((a, b) => a.juz - b.juz);
    if (t && samaDenganTersimpan(juzFile, t.juz_scores || [])) { sama += daftarBaris.length; daftarBaris.forEach((b) => lewati.add(b.no)); return; }
    const materi = ringkasDaftarJuz(juzFile.map((j) => j.juz));
    daftarBaris.forEach((b) => {
      b.status = t ? 'perbarui' : 'baru';
      b.pesan = t ? ['Sudah bernilai: disimpan sebagai remedial (nilai lama tetap di riwayat)'] : [`Materi juz ${materi}`];
    });
  });

  cek.forEach((b) => {
    if (lewati.has(b.no)) return;
    if (b.data?.jenis === 'materi') {
      const sid = b.data.sid;
      if (perSantri.has(sid)) return; // santri ini dinilai di file: materi mengikuti juz yang dinilai
      const t = k.nilaiAda(sid);
      if (t) {
        if (rapi(t.materi_juz) === rapi(b.data.materi)) { sama++; return; }
        keluar.push({ ...b, status: 'galat', data: undefined, pesan: ['Sudah bernilai: materi mengikuti nilai. Gunakan Koreksi bila materi salah'] });
        return;
      }
      if (rapi(k.materiAda(sid)) === rapi(b.data.materi)) { sama++; return; }
      keluar.push({ ...b, pesan: ['Materi saja, nilai menyusul'] });
      return;
    }
    keluar.push(b);
  });
  return { baris: keluar, kosong, sama };
}

function idDariTampil(b: BarisImpor<DataImporSemester>, daftar: SantriKunci[]): number | null {
  if (b.data) return b.data.sid;
  const c = cocokSantri(daftar, { id: b.tampil.ID, nis: b.tampil.NIS });
  return c.santri ? Number(c.santri.id) : null;
}

function samaDenganTersimpan(file: JuzImpor[], ada: JuzKhoto[]): boolean {
  if (file.length !== ada.length) return false;
  const urut = [...ada].sort((a, b) => a.juz - b.juz);
  return file.every((j, i) => {
    const x = urut[i];
    if (!x || x.juz !== j.juz) return false;
    if (j.nilai_custom !== null) return Boolean(x.custom) && Number(x.nilai) === j.nilai_custom;
    return !x.custom && Number(x.kabir) === j.kabir && Number(x.shoghir) === j.shoghir;
  });
}
