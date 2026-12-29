/**
 * Paket 14 · Rekap isian bebas per santri (pertanyaan tambahan di Rekap Periode, scope "santri" tanpa system_key).
 *  - Nilai "sekarang": jawaban terakhir yang terisi dalam rentang laporan (bulanan = periode itu).
 *  - Nilai "pembanding": jawaban pada periode pembanding (bulanan = periode sebelumnya;
 *    semester = periode pertama semester), untuk KELOMPOK SANTRI YANG SAMA.
 *  - Perbandingan lengkap: sebaran tiap pilihan (lalu → sekarang), skor/% Ya/rata-rata lembaga & per halaqah,
 *    serta perubahan per santri (naik / turun / tetap) beserta daftar santri yang turun.
 *  - Skor santri: pilihan = skor pilihan; Ya/Tidak = 100/0; angka = nilainya.
 */
import type { EvaluationPeriod, PeriodFormField, PeriodRecap } from './rekapAdapter';

export interface SantriIsian { santri_id: number; nama: string; halaqah: string; kelas: string }
export interface BarisHalaqahIsian {
  halaqah: string; n: number; belum: number; hitung: Record<string, number>;
  skor: number | null; skorLalu: number | null; selisih: number | null;
}
export interface PerubahanSantri { santri: SantriIsian; dari: string; ke: string; selisih: number }
export interface RekapPertanyaan {
  id: string; label: string; jenis: 'choice' | 'boolean' | 'number' | 'text';
  terisi: number; terisiLalu: number; total: number;
  /** pilihan urut skor tertinggi → terendah (bila ada skor); n = sekarang, nLalu = pembanding */
  opsi: { label: string; skor: number | null; n: number; nLalu: number }[];
  /** nilai lembaga: skor rata-rata (pilihan), % Ya (ya/tidak), rata-rata (angka) */
  nilai: number | null; nilaiLalu: number | null;
  /** @deprecated nama lama; sama dengan nilai/nilaiLalu untuk pilihan berskor */
  skor: number | null; skorLalu: number | null;
  perHalaqah: BarisHalaqahIsian[];
  perubahan: { naik: number; turun: number; tetap: number; dibandingkan: number };
  turun: PerubahanSantri[];
  naik: PerubahanSantri[];
  /** santri dengan jawaban pilihan berskor terendah (sekarang) */
  terendah: { santri: SantriIsian; jawaban: string }[];
  ya: number; tidak: number;
  angka: { rata: number | null; min: number | null; maks: number | null };
  teks: { santri: SantriIsian; jawaban: string; jawabanLalu: string | null }[];
}

const kosong = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase();
const bulat = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const rata = (xs: number[]) => (xs.length ? bulat(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const beda = (a: number | null, b: number | null) => (a !== null && b !== null ? bulat(a - b) : null);

/** Pertanyaan isian bebas santri yang aktif, urut tampil. Paket 32: isian diarsipkan tetap ikut bila punya jawaban di rekap yang dilaporkan. */
export const pertanyaanIsian = (fields: PeriodFormField[], recaps?: PeriodRecap[]) =>
  fields.filter((f) => f.scope === 'santri' && !f.system_key && ['choice', 'boolean', 'number', 'text'].includes(f.field_type)
      && (f.is_active || (recaps || []).some((r) => !kosong(r.free_answers?.[f.id]))))
    .sort((a, b) => a.sort_order - b.sort_order);

/** Jawaban terakhir yang terisi per santri untuk satu pertanyaan dalam kumpulan periode. */
function jawabanTerakhir(fid: string, recaps: PeriodRecap[], periode: EvaluationPeriod[]) {
  const akhir = new Map(periode.map((p) => [p.id, p.end_date]));
  const out = new Map<number, { v: unknown; t: string }>();
  for (const r of recaps) {
    const t = akhir.get(r.period_id);
    if (!t) continue;
    const v = r.free_answers?.[fid];
    if (kosong(v)) continue;
    const lama = out.get(Number(r.santri_id));
    if (!lama || t > lama.t) out.set(Number(r.santri_id), { v, t });
  }
  return new Map([...out.entries()].map(([k, x]) => [k, x.v]));
}

export function rekapIsianBebas(o: {
  fields: PeriodFormField[]; recaps: PeriodRecap[]; periode: EvaluationPeriod[]; periodeLalu?: EvaluationPeriod | null; santri: SantriIsian[];
}): RekapPertanyaan[] {
  const sIds = new Set(o.santri.map((s) => s.santri_id));
  const rs = o.recaps.filter((r) => sIds.has(Number(r.santri_id)));
  const halaqahUrut = [...new Set(o.santri.map((s) => s.halaqah))].sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  const lalu = o.periodeLalu ?? null;

  return pertanyaanIsian(o.fields, rs).map((f) => {
    const jw = jawabanTerakhir(f.id, rs, o.periode);
    const jl = lalu ? jawabanTerakhir(f.id, rs, [lalu]) : new Map<number, unknown>();
    const jenis = f.field_type as RekapPertanyaan['jenis'];

    // --- label & skor jawaban
    const opsiDef: { label: string; skor: number | null }[] = jenis === 'choice'
      ? (f.options || []).map((x) => ({ label: x.label, skor: x.score ?? null }))
      : jenis === 'boolean' ? [{ label: 'Ya', skor: 100 }, { label: 'Tidak', skor: 0 }] : [];
    if (jenis === 'choice') {
      for (const v of [...jw.values(), ...jl.values()]) if (!opsiDef.some((x) => norm(x.label) === norm(v))) opsiDef.push({ label: String(v), skor: null });
      if (opsiDef.some((x) => x.skor !== null)) opsiDef.sort((a, b) => (b.skor ?? -1) - (a.skor ?? -1));
    }
    const ya = (v: unknown) => v === true || norm(v) === 'ya' || norm(v) === 'true';
    const labelDari = (v: unknown) => (jenis === 'boolean' ? (ya(v) ? 'Ya' : 'Tidak') : opsiDef.find((x) => norm(x.label) === norm(v))?.label ?? String(v));
    const skorDari = (v: unknown): number | null => {
      if (kosong(v)) return null;
      if (jenis === 'number') { const n = Number(v); return Number.isFinite(n) ? n : null; }
      if (jenis === 'boolean') return ya(v) ? 100 : 0;
      if (jenis === 'choice') return opsiDef.find((x) => norm(x.label) === norm(v))?.skor ?? null;
      return null;
    };
    const berskor = jenis === 'number' || jenis === 'boolean' || opsiDef.some((x) => x.skor !== null);
    const nilaiDari = (m: Map<number, unknown>, ids?: Set<number>) =>
      berskor ? rata([...m.entries()].filter(([k]) => !ids || ids.has(k)).map(([, v]) => skorDari(v)).filter((x): x is number => x !== null)) : null;

    const base: RekapPertanyaan = {
      id: f.id, label: f.label, jenis, terisi: jw.size, terisiLalu: jl.size, total: o.santri.length,
      opsi: opsiDef.map((x) => ({ ...x, n: [...jw.values()].filter((v) => labelDari(v) === x.label).length, nLalu: [...jl.values()].filter((v) => labelDari(v) === x.label).length })),
      nilai: nilaiDari(jw), nilaiLalu: lalu ? nilaiDari(jl) : null, skor: null, skorLalu: null,
      perHalaqah: [], perubahan: { naik: 0, turun: 0, tetap: 0, dibandingkan: 0 }, turun: [], naik: [], terendah: [],
      ya: 0, tidak: 0, angka: { rata: null, min: null, maks: null }, teks: [],
    };
    if (jenis === 'choice' && berskor) { base.skor = base.nilai; base.skorLalu = base.nilaiLalu; }

    if (jenis === 'text') {
      base.teks = o.santri.filter((s) => jw.has(s.santri_id))
        .map((s) => ({ santri: s, jawaban: String(jw.get(s.santri_id)).trim(), jawabanLalu: jl.has(s.santri_id) ? String(jl.get(s.santri_id)).trim() : null }))
        .sort((a, b) => a.santri.halaqah.localeCompare(b.santri.halaqah, 'id', { numeric: true }) || a.santri.nama.localeCompare(b.santri.nama));
      return base;
    }

    if (jenis === 'boolean') { base.ya = [...jw.values()].filter(ya).length; base.tidak = jw.size - base.ya; }
    if (jenis === 'number') {
      const xs = [...jw.values()].map(Number).filter(Number.isFinite);
      if (xs.length) base.angka = { rata: rata(xs), min: Math.min(...xs), maks: Math.max(...xs) };
    }

    base.perHalaqah = halaqahUrut.map((h) => {
      const ss = o.santri.filter((s) => s.halaqah === h);
      const ids = new Set(ss.map((s) => s.santri_id));
      const vals = ss.map((s) => jw.get(s.santri_id)).filter((v) => !kosong(v));
      const hitung: Record<string, number> = {};
      if (jenis !== 'number') for (const v of vals) { const l = labelDari(v); hitung[l] = (hitung[l] || 0) + 1; }
      const sk = nilaiDari(jw, ids); const skL = lalu ? nilaiDari(jl, ids) : null;
      return { halaqah: h, n: vals.length, belum: ss.length - vals.length, hitung, skor: sk, skorLalu: skL, selisih: beda(sk, skL) };
    });

    // perubahan per santri (yang menjawab di kedua periode)
    if (lalu && berskor) {
      for (const s of o.santri) {
        const a = skorDari(jw.get(s.santri_id)); const b = skorDari(jl.get(s.santri_id));
        if (a === null || b === null) continue;
        base.perubahan.dibandingkan += 1;
        const p = { santri: s, dari: labelDari(jl.get(s.santri_id)), ke: labelDari(jw.get(s.santri_id)), selisih: bulat(a - b) };
        if (a > b) { base.perubahan.naik += 1; base.naik.push(p); } else if (a < b) { base.perubahan.turun += 1; base.turun.push(p); } else base.perubahan.tetap += 1;
      }
      base.turun.sort((x, y) => x.selisih - y.selisih || x.santri.halaqah.localeCompare(y.santri.halaqah));
      base.naik.sort((x, y) => y.selisih - x.selisih);
    }

    if (jenis === 'choice') {
      const skorAda = opsiDef.map((x) => x.skor).filter((x): x is number => x !== null);
      if (skorAda.length > 1) {
        const min = Math.min(...skorAda);
        base.terendah = o.santri.filter((s) => skorDari(jw.get(s.santri_id)) === min).map((s) => ({ santri: s, jawaban: labelDari(jw.get(s.santri_id)) }));
      }
    }
    return base;
  });
}
