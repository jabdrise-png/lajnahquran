/**
 * Tahap 4 · impor Form Evaluasi Periode dari Excel/CSV.
 * File dibaca menjadi draf per santri (tidak langsung tersimpan): musammi' memeriksa lalu menekan Simpan/Kirim.
 * Santri dicocokkan lewat ID atau NIS (Paket 26: aturan bersama lib/cocokSantri); nama hanya cadangan bila tidak kembar. Isian sistem hanya diterapkan bila santri boleh diisi
 * (Mode Rekap atau koreksi Admin); catatan & isian bebas selalu boleh.
 */
import type { PeriodFormField } from './rekapAdapter';
import { tandaiGanda, type BarisImpor } from './pratinjauImpor';
import { cocokSantri } from './cocokSantri';

export interface DrafImpor {
  ziyadah?: string; murojaah?: string; surah?: string; ayah?: string; surah2?: string; ayah2?: string;
  totalJuz?: string; kelancaran?: string; catatan?: string; bebas?: Record<string, unknown>;
}
export interface BarisTujuan { santri_id: number; nama: string; kode?: string | null; bolehSistem: boolean }

export const KOLOM = {
  id: 'ID', nis: 'NIS', nama: 'Nama', ziyadah: 'Ziyadah (hal)', murojaah: 'Murojaah (hal)',
  surah: 'Posisi surat (nomor)', ayah: 'Posisi ayat', surah2: 'Posisi belakang surat (nomor)', ayah2: 'Posisi belakang ayat',
  totalJuz: 'Total hafalan (juz)', kelancaran: 'Kelancaran', catatan: 'Catatan',
} as const;

const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const ada = (v: unknown) => v !== undefined && v !== null && String(v).trim() !== '';

export function kolomTemplat(isianBebas: PeriodFormField[]): string[] {
  return [KOLOM.id, KOLOM.nis, KOLOM.nama, KOLOM.ziyadah, KOLOM.murojaah, KOLOM.surah, KOLOM.ayah, KOLOM.surah2, KOLOM.ayah2,
    KOLOM.totalJuz, KOLOM.kelancaran, ...isianBebas.map((f) => f.label), KOLOM.catatan];
}

/** Ubah nilai sel menjadi nilai isian bebas sesuai jenisnya; null bila tidak valid. */
export function nilaiIsianBebas(f: PeriodFormField, v: unknown): { ok: true; nilai: unknown } | { ok: false } {
  if (!ada(v)) return { ok: true, nilai: '' };
  const t = String(v).trim();
  if (f.field_type === 'boolean') {
    const n = norm(t);
    if (['ya', 'y', 'true', '1', 'yes'].includes(n)) return { ok: true, nilai: true };
    if (['tidak', 't', 'false', '0', 'no'].includes(n)) return { ok: true, nilai: false };
    return { ok: false };
  }
  if (f.field_type === 'number') return Number.isFinite(Number(t.replace(',', '.'))) ? { ok: true, nilai: t.replace(',', '.') } : { ok: false };
  if (f.field_type === 'choice') {
    const o = f.options.find((x) => norm(x.label) === norm(t));
    return o ? { ok: true, nilai: o.label } : { ok: false };
  }
  return { ok: true, nilai: t };
}

/** Paket 26: cocokkan baris ke santri tujuan lewat ID/NIS (nama hanya cadangan bila tidak kembar). */
function cariTujuan(tujuan: BarisTujuan[], id: unknown, nis: unknown, nama: unknown): { t?: BarisTujuan; galat?: string } {
  const r = cocokSantri(tujuan.map((x) => ({ id: x.santri_id, kode: x.kode, nama: x.nama, x })), { id, nis, nama }, { pakaiNama: true, konteks: 'di halaqah dan periode ini' });
  return { t: r.santri?.x, galat: r.galat };
}

export function petakanImpor(data: Record<string, unknown>[], tujuan: BarisTujuan[], isianBebas: PeriodFormField[], kelancaranValid: string[]) {
  const hasil: Record<number, DrafImpor> = {};
  const peringatan: string[] = [];
  let tidakCocok = 0;
  const kolom = (row: Record<string, unknown>, nama: string) => {
    const k = Object.keys(row).find((x) => norm(x) === norm(nama));
    return k === undefined ? undefined : row[k];
  };
  data.forEach((row, i) => {
    const t = cariTujuan(tujuan, kolom(row, KOLOM.id), kolom(row, KOLOM.nis), kolom(row, KOLOM.nama)).t;
    if (!t) { if (ada(kolom(row, KOLOM.id)) || ada(kolom(row, KOLOM.nis)) || ada(kolom(row, KOLOM.nama))) tidakCocok++; return; }
    const d: DrafImpor = {};
    if (t.bolehSistem) {
      const baca = (kunci: keyof typeof KOLOM, tujuanKey: keyof DrafImpor) => {
        const v = kolom(row, KOLOM[kunci]);
        if (ada(v)) (d as Record<string, unknown>)[tujuanKey] = String(v).trim();
      };
      baca('ziyadah', 'ziyadah'); baca('murojaah', 'murojaah'); baca('surah', 'surah'); baca('ayah', 'ayah');
      baca('surah2', 'surah2'); baca('ayah2', 'ayah2'); baca('totalJuz', 'totalJuz');
      const kel = kolom(row, KOLOM.kelancaran);
      if (ada(kel)) {
        const cocok = kelancaranValid.find((p) => norm(p) === norm(kel));
        if (cocok) d.kelancaran = cocok; else peringatan.push(`Baris ${i + 2} (${t.nama}): kelancaran "${kel}" tidak dikenal.`);
      }
    }
    const bebas: Record<string, unknown> = {};
    for (const f of isianBebas) {
      const v = kolom(row, f.label);
      if (!ada(v)) continue;
      const r = nilaiIsianBebas(f, v);
      if (r.ok) bebas[f.id] = r.nilai; else peringatan.push(`Baris ${i + 2} (${t.nama}): isian "${f.label}" tidak valid.`);
    }
    if (Object.keys(bebas).length) d.bebas = bebas;
    const cat = kolom(row, KOLOM.catatan);
    if (ada(cat)) d.catatan = String(cat).trim();
    if (Object.keys(d).length) hasil[t.santri_id] = d;
  });
  return { hasil, jumlah: Object.keys(hasil).length, tidakCocok, peringatan };
}

// ---------------------------------------------------------------------------------------------
// Paket 10 · pratinjau per baris (dipakai PratinjauImpor). Hasil tetap dimuat ke draf, bukan langsung disimpan.
// ---------------------------------------------------------------------------------------------

export const KOLOM_PRATINJAU_EVALUASI = [KOLOM.nama, KOLOM.nis, KOLOM.ziyadah, KOLOM.murojaah, KOLOM.totalJuz, KOLOM.kelancaran, KOLOM.catatan];

export function pratinjauEvaluasi(
  data: Record<string, unknown>[], tujuan: BarisTujuan[], isianBebas: PeriodFormField[], kelancaranValid: string[],
  hitung?: { kosong: number },
): BarisImpor<{ santriId: number; draf: DrafImpor }>[] {
  // Paket 26: baris template tanpa isian apa pun (hanya ID/NIS/Nama) dilewati, bukan galat
  const kunciSaja = new Set(['id', 'nis', 'nama', 'no', 'kelas', 'halaqah']);
  const kolom = (row: Record<string, unknown>, nama: string) => {
    const k = Object.keys(row).find((x) => norm(x) === norm(nama));
    return k === undefined ? '' : String(row[k] ?? '').trim();
  };
  const hasil: BarisImpor<{ santriId: number; draf: DrafImpor }>[] = [];
  data.forEach((row, i) => {
    if (Object.entries(row).every(([k, v]) => kunciSaja.has(norm(k)) || !ada(v))) { if (hitung) hitung.kosong++; return; }
    hasil.push(periksaSatu(row, i));
  });
  return tandaiGanda(hasil, (b) => (b.data ? String(b.data.santriId) : ''), 'Santri yang sama');

  function periksaSatu(row: Record<string, unknown>, i: number): BarisImpor<{ santriId: number; draf: DrafImpor }> {
    const no = i + 2;
    const tampil: Record<string, string> = Object.fromEntries(KOLOM_PRATINJAU_EVALUASI.map((k) => [k, kolom(row, k)]));
    const { t, galat } = cariTujuan(tujuan, kolom(row, KOLOM.id), kolom(row, KOLOM.nis), kolom(row, KOLOM.nama));
    if (!t) return { no, status: 'galat' as const, tampil, pesan: [galat || 'Santri tidak ada di halaqah dan periode ini'] };
    tampil[KOLOM.nama] = t.nama;
    const pesan: string[] = [];
    const angka: [keyof typeof KOLOM, number, number][] = [['ziyadah', 0, 604], ['murojaah', 0, 604], ['totalJuz', 0, 30], ['surah', 1, 114], ['surah2', 1, 114], ['ayah', 1, 286], ['ayah2', 1, 286]];
    if (t.bolehSistem) {
      angka.forEach(([k, min, max]) => {
        const v = kolom(row, KOLOM[k]);
        if (!v) return;
        const n = Number(v.replace(',', '.'));
        if (!Number.isFinite(n) || n < min || n > max) pesan.push(`${KOLOM[k]} "${v}" harus angka ${min}–${max}`);
      });
    }
    if (pesan.length) return { no, status: 'galat' as const, tampil, pesan };
    const r = petakanImpor([row], [t], isianBebas, kelancaranValid);
    const catatan = r.peringatan.map((p) => `${p.replace(/^Baris \d+ \([^)]*\): /, '')} Dilewati.`);
    const adaSistem = angka.some(([k]) => kolom(row, KOLOM[k])) || kolom(row, KOLOM.kelancaran);
    if (!t.bolehSistem && adaSistem) catatan.push('Isian hafalan diabaikan (halaqah tidak memakai Mode Rekap); hanya catatan & isian tambahan yang dimuat.');
    const draf = r.hasil[t.santri_id];
    if (!draf) return { no, status: 'galat' as const, tampil, pesan: ['Tidak ada isian yang bisa dimuat', ...catatan] };
    return { no, status: 'baru' as const, tampil, pesan: catatan, data: { santriId: t.santri_id, draf } };
  }
}
