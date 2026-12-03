/**
 * Tahap 4 · impor Form Evaluasi Periode dari Excel/CSV.
 * File dibaca menjadi draf per santri (tidak langsung tersimpan): musammi' memeriksa lalu menekan Simpan/Kirim.
 * Santri dicocokkan lewat ID, NIS, atau nama. Isian sistem hanya diterapkan bila santri boleh diisi
 * (Mode Rekap atau koreksi Admin); catatan & isian bebas selalu boleh.
 */
import type { PeriodFormField } from './rekapAdapter';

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

export function petakanImpor(data: Record<string, unknown>[], tujuan: BarisTujuan[], isianBebas: PeriodFormField[], kelancaranValid: string[]) {
  const hasil: Record<number, DrafImpor> = {};
  const peringatan: string[] = [];
  let tidakCocok = 0;
  const kolom = (row: Record<string, unknown>, nama: string) => {
    const k = Object.keys(row).find((x) => norm(x) === norm(nama));
    return k === undefined ? undefined : row[k];
  };
  data.forEach((row, i) => {
    const id = Number(kolom(row, KOLOM.id));
    const nis = String(kolom(row, KOLOM.nis) ?? '').trim();
    const nama = norm(kolom(row, KOLOM.nama));
    const t = tujuan.find((x) => (id && x.santri_id === id) || (nis && x.kode && String(x.kode) === nis) || (!id && !nis && nama && norm(x.nama) === nama));
    if (!t) { if (id || nis || nama) tidakCocok++; return; }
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
