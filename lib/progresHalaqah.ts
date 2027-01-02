/**
 * Progres Halaqah · ringkasan per halaqah untuk satu periode evaluasi:
 * capaian santri (dari Rekap Periode), kehadiran, setoran harian, dan jawaban kuesioner musammi'
 * (evaluasi kegiatan di Form Evaluasi Periode). Hanya membaca data; tidak ada perubahan database.
 */
import type { PeriodForm, PeriodFormField, PeriodRecap, FormStatus } from './rekapAdapter';
import { halaqahAktif, santriAktif } from './statusAktif';

type HalaqahLite = { id: number | string; nama: string; marhalah?: string | null; jenis?: string | null; no_urut?: number | null; is_active?: boolean; is_archived?: boolean; musammi?: { nama?: string } | null };
type SantriLite = { id: number | string; nama: string; kelas?: string | null; status?: string | null };
type SetoranLite = { halaqah_id?: number | null; tanggal: string; jumlah_halaman?: number | null };

export interface RingkasanProgresHalaqah {
  halaqahId: number;
  nama: string;
  marhalah: string;
  jenis: string;
  musammi: string;
  jumlahSantri: number;
  ziyadah: number;
  murojaah: number;
  rataZiyadah: number | null;
  /** Rata-rata kehadiran santri (%), null bila belum ada data. */
  kehadiranPersen: number | null;
  jumlahSetoran: number;
  hariSetoran: number;
  statusForm: FormStatus;
  formId: string | null;
  santri: { id: number; nama: string; kelas: string; ziyadah: number | null; murojaah: number | null; kehadiranPersen: number | null; kelancaran: string; kelancaran_nilai?: number | null }[];
}

const angka = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);
const bulat = (n: number) => Math.round(n * 100) / 100;

export function ringkasProgresHalaqah(args: {
  halaqah: HalaqahLite[];
  santri: SantriLite[];
  recaps: PeriodRecap[];
  forms: PeriodForm[];
  setoran: SetoranLite[];
  periodId: string;
  mulai: string;
  selesai: string;
}): RingkasanProgresHalaqah[] {
  const santriPeta = new Map(args.santri.map((s) => [Number(s.id), s]));
  return args.halaqah
    .filter((h) => halaqahAktif(h))
    .map((h) => {
      const id = Number(h.id);
      const rekap = args.recaps.filter((r) => r.period_id === args.periodId && Number(r.halaqah_id) === id)
        .filter((r) => { const s = santriPeta.get(Number(r.santri_id)); return !s || santriAktif(s); });
      const form = args.forms.find((f) => f.period_id === args.periodId && Number(f.halaqah_id) === id);
      const ziy = rekap.reduce((n, r) => n + angka(r.ziyadah_pages), 0);
      const muro = rekap.reduce((n, r) => n + angka(r.murojaah_pages), 0);
      const hadirAda = rekap.filter((r) => r.kehadiran_persen !== null && r.kehadiran_persen !== undefined);
      const setoran = args.setoran.filter((x) => Number(x.halaqah_id) === id && x.tanggal >= args.mulai && x.tanggal <= args.selesai);
      return {
        halaqahId: id,
        nama: h.nama,
        marhalah: String(h.marhalah || ''),
        jenis: String(h.jenis || ''),
        musammi: h.musammi?.nama || '',
        jumlahSantri: rekap.length,
        ziyadah: bulat(ziy),
        murojaah: bulat(muro),
        rataZiyadah: rekap.length ? bulat(ziy / rekap.length) : null,
        kehadiranPersen: hadirAda.length ? bulat(hadirAda.reduce((n, r) => n + angka(r.kehadiran_persen), 0) / hadirAda.length) : null,
        jumlahSetoran: setoran.length,
        hariSetoran: new Set(setoran.map((x) => x.tanggal)).size,
        statusForm: (form?.status || 'belum_diisi') as FormStatus,
        formId: form?.id || null,
        santri: rekap.map((r) => {
          const s = santriPeta.get(Number(r.santri_id));
          return {
            id: Number(r.santri_id), nama: s?.nama || `#${r.santri_id}`, kelas: String(s?.kelas || ''),
            ziyadah: r.ziyadah_pages ?? null, murojaah: r.murojaah_pages ?? null,
            kehadiranPersen: r.kehadiran_persen ?? null, kelancaran: r.kelancaran || '', kelancaran_nilai: r.kelancaran_nilai ?? null,
          };
        }).sort((a, b) => a.nama.localeCompare(b.nama, 'id')),
      };
    })
    .sort((a, b) => a.marhalah.localeCompare(b.marhalah, 'id') || a.nama.localeCompare(b.nama, 'id'));
}

export const teksJawaban = (v: unknown): string =>
  v === true ? 'Ya' : v === false ? 'Tidak' : v === null || v === undefined || v === '' ? '' : String(v);

/** Pertanyaan kuesioner musammi' (scope kegiatan, aktif) beserta jawabannya pada satu form. */
export function jawabanKuesioner(fields: PeriodFormField[], form?: Pick<PeriodForm, 'activity_answers'> | null) {
  return fields
    .filter((f) => f.scope === 'kegiatan' && f.is_active)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((f) => ({ id: f.id, pertanyaan: f.label, jawaban: teksJawaban(form?.activity_answers?.[f.id]) }));
}
