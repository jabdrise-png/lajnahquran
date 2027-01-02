/**
 * Paket 33 · Laporan Lembaga — hitungan untuk mudir & tim tahfidz.
 *
 * Prinsip:
 *  - Angka periode = angka Rekap Periode apa adanya; target murojaah mengikuti panjang periode (Paket 40).
 *    Grafik murojaah & ziyadah disetarakan per bulan (*_bln), rumus sama dengan tab Statistik.
 *  - Ziyadah TIDAK wajib: santri tanpa ziyadah bukan masalah. Ziyadah ditampilkan sebagai capaian
 *    (berapa santri ziyadah & rata-rata halamannya di antara mereka).
 *  - Murojaah WAJIB: santri yang tidak murojaah / di bawah target (aturan murojaah lembaga) masuk "perlu perhatian".
 *  - Kelancaran = satu angka per santri per periode (rata-rata semua setoran, atau pilihan musammi' di mode rekap).
 *    Selama isian lama "Kualitas hafalan" belum dihubungkan ke predikat, laporan masih memakai isian itu.
 *  - Isian pilihan yang labelnya sama (beda huruf besar/kecil) digabung.
 *  - Hanya halaqah utama; halaqah menurut rekap periode itu.
 */
import type { EvaluationPeriod, PeriodForm, PeriodFormField, PeriodRecap } from './rekapAdapter';
import { bulanPeriode, hariPeriode } from './bulanPeriode';
import { ringkasKelancaran, type PredikatKelancaran, type RingkasanKelancaran } from './penilaianSetoran';
import { santriDiharapkan, targetHafalanSantri, targetMurojaahSantri, type AnggotaMasuk, type HalaqahMasuk, type SantriMasuk, type TargetKelasMasuk } from './analisisMudir';
import { labelPeriodeStat } from './statistikEvaluasi';

type AturanMurojaah = Parameters<typeof targetMurojaahSantri>[2];

const ada = (v: unknown) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const bulat = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const rata = (xs: number[], d = 1) => (xs.length ? bulat(xs.reduce((a, b) => a + b, 0) / xs.length, d) : null);
const persen = (a: number, b: number) => (b > 0 ? bulat((100 * a) / b, 1) : null);
export const norm = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** Isian pilihan; field berlabel sama digabung (jawaban dari semua id dihitung). */
export interface IsianGabung { kunci: string; label: string; ids: string[]; opsi: string[] }
export function isianGabung(fields: PeriodFormField[], recaps: PeriodRecap[]): IsianGabung[] {
  const terjawab = (id: string) => recaps.some((r) => typeof r.free_answers?.[id] === 'string' && String(r.free_answers[id]).trim());
  const out = new Map<string, IsianGabung>();
  for (const f of [...fields].sort((a, b) => a.sort_order - b.sort_order)) {
    if (f.scope !== 'santri' || f.system_key || f.field_type !== 'choice') continue;
    if (!f.is_active && !terjawab(f.id)) continue;
    const k = norm(f.label);
    const g = out.get(k) || { kunci: k, label: f.label.charAt(0).toUpperCase() + f.label.slice(1), ids: [], opsi: [] };
    g.ids.push(f.id);
    for (const o of f.options || []) if (!g.opsi.some((x) => norm(x) === norm(o.label))) g.opsi.push(o.label);
    out.set(k, g);
  }
  return [...out.values()];
}
export const jawabanIsian = (r: PeriodRecap, g: IsianGabung): string | null => {
  for (const id of g.ids) {
    const v = r.free_answers?.[id];
    const t = typeof v === 'string' ? v.trim() : '';
    const o = g.opsi.find((x) => norm(x) === norm(t));
    if (o) return o;
  }
  return null;
};
/** Isian lama yang dulu dipakai untuk kelancaran ("Kualitas hafalan"). */
export const isianKelancaran = (gs: IsianGabung[]) => gs.find((g) => /kualitas hafalan|kelancaran/.test(g.kunci)) || null;
/**
 * Isian lama masih dipakai sebagai sumber kelancaran selama jawabannya lebih banyak daripada kelancaran yang
 * sudah tercatat (Admin belum menghubungkannya ke predikat). null = pakai kelancaran baru.
 */
export function kelancaranLama(gs: IsianGabung[], recaps: PeriodRecap[]): IsianGabung | null {
  const g = isianKelancaran(gs);
  if (!g) return null;
  let baru = 0; let lama = 0;
  for (const r of recaps) { if (r.kelancaran) baru++; else if (jawabanIsian(r, g)) lama++; }
  return lama > baru ? g : null;
}

export interface TitikLaporan {
  periode_id: string; label: string; labelPanjang: string; n: number;
  hafalan_juz: number | null; capaian_hafalan: number | null; target_tercapai: number; target_dinilai: number;
  murojaah_juz: number | null; target_murojaah: number | null; murojaah_memenuhi: number | null; n_murojaah_dinilai: number; tidak_murojaah: number;
  ziyadah_santri: number; ziyadah_rata: number | null; ziyadah_total: number;
  kehadiran: number | null;
  /** kunci isian → { opsi → jumlah } */
  isian: Record<string, Record<string, number>>;
  /** kelancaran santri periode ini (rata-rata nilai, predikat, sebaran) */
  kelancaran: RingkasanKelancaran;
  /** disetarakan per bulan, untuk grafik */
  murojaah_bln: number | null; target_bln: number | null; ziyadah_bln: number | null; hari: number; bulan: number;
  perKelas: Record<string, { n: number; hafalan: number | null; kehadiran: number | null }>;
}

interface Ukur { tj: number | null; th: number | null; mj: number | null; tm: number | null; z: number | null; h: number; t: number }
function ukur(r: PeriodRecap, s: SantriMasuk | undefined, target: TargetKelasMasuk[], semester: string, aturan: AturanMurojaah | null, bulan: number): Ukur {
  const tj = ada(r.total_juz) ? Number(r.total_juz) : null;
  const mj = ada(r.murojaah_pages) ? Number(r.murojaah_pages) / 20 : null;
  const targetBulan = s ? targetMurojaahSantri(s.marhalah, tj, aturan) : null;
  return {
    tj, th: s ? targetHafalanSantri(s, target, semester) : null,
    mj, tm: targetBulan === null ? null : targetBulan * bulan,
    z: ada(r.ziyadah_pages) && Number(r.ziyadah_pages) > 0 ? Number(r.ziyadah_pages) : null,
    h: ada(r.hadir_count) && ada(r.kehadiran_total) && Number(r.kehadiran_total) > 0 ? Number(r.hadir_count) : 0,
    t: ada(r.hadir_count) && ada(r.kehadiran_total) && Number(r.kehadiran_total) > 0 ? Number(r.kehadiran_total) : 0,
  };
}
const kelasDari = (s?: SantriMasuk) => `${s?.marhalah || ''} ${s?.kelas || ''}`.trim() || '-';

export interface KonteksLaporan {
  recaps: PeriodRecap[]; santri: Map<number, SantriMasuk>; target: TargetKelasMasuk[]; semester: (p: EvaluationPeriod) => string;
  aturan: AturanMurojaah | null; isian: IsianGabung[];
  predikat: PredikatKelancaran[];
}

export function ringkasRekap(rs: PeriodRecap[], p: EvaluationPeriod, k: KonteksLaporan) {
  const bulan = bulanPeriode(p.start_date, p.end_date);
  const per = (v: number | null) => (v === null ? null : bulat(v / bulan, 1));
  const u = rs.map((r) => ({ r, s: k.santri.get(Number(r.santri_id)), m: ukur(r, k.santri.get(Number(r.santri_id)), k.target, k.semester(p), k.aturan, bulan) }));
  const hf = u.filter((x) => x.m.tj !== null);
  const dinilai = hf.filter((x) => x.m.th);
  const mDinilai = u.filter((x) => x.m.tm);
  const memenuhi = mDinilai.filter((x) => (x.m.mj ?? 0) >= x.m.tm!);
  const zs = u.filter((x) => x.m.z !== null && !(x.m.tj !== null && x.m.tj >= 30));
  const hadirT = u.reduce((a, x) => a + x.m.t, 0);
  const isian: Record<string, Record<string, number>> = {};
  for (const g of k.isian) {
    const hit: Record<string, number> = {};
    for (const x of u) { const j = jawabanIsian(x.r, g); if (j) hit[j] = (hit[j] || 0) + 1; }
    isian[g.kunci] = hit;
  }
  const perKelas: TitikLaporan['perKelas'] = {};
  for (const kls of new Set(u.map((x) => kelasDari(x.s)))) {
    const ux = u.filter((x) => kelasDari(x.s) === kls);
    const t = ux.reduce((a, x) => a + x.m.t, 0);
    const nH = ux.filter((x) => x.m.t > 0).length;
    perKelas[kls] = { n: ux.length, hafalan: rata(ux.filter((x) => x.m.tj !== null).map((x) => x.m.tj!), 1), kehadiran: t && nH >= 0.2 * ux.length ? persen(ux.reduce((a, x) => a + x.m.h, 0), t) : null };
  }
  return {
    n: rs.length,
    hafalan_juz: rata(hf.map((x) => x.m.tj!), 1),
    capaian_hafalan: rata(dinilai.map((x) => Math.min(x.m.tj! / x.m.th!, 1) * 100), 1),
    target_tercapai: dinilai.filter((x) => x.m.tj! >= x.m.th!).length, target_dinilai: dinilai.length,
    murojaah_juz: rata(u.filter((x) => x.m.mj !== null).map((x) => x.m.mj!), 1),
    target_murojaah: rata(mDinilai.map((x) => x.m.tm!), 1),
    // periode tanpa data murojaah sama sekali (mis. rekap lama) tidak dinilai
    murojaah_memenuhi: u.some((x) => x.m.mj !== null) ? persen(memenuhi.length, mDinilai.length) : null, n_murojaah_dinilai: mDinilai.length,
    tidak_murojaah: u.filter((x) => !x.m.mj).length,
    ziyadah_santri: zs.length, ziyadah_rata: rata(zs.map((x) => x.m.z!), 1), ziyadah_total: bulat(zs.reduce((a, x) => a + x.m.z!, 0), 1),
    // kehadiran disembunyikan bila datanya terlalu sedikit (< 3 santri atau < 20% santri terekap), sama dengan tab Statistik
    kehadiran: (() => { const nH = u.filter((x) => x.m.t > 0).length; return nH >= 3 && nH >= 0.2 * u.length ? persen(u.reduce((a, x) => a + x.m.h, 0), hadirT) : null; })(),
    isian, kelancaran: ringkasKelancaran(rs, k.predikat), perKelas,
    murojaah_bln: per(rata(u.filter((x) => x.m.mj !== null).map((x) => x.m.mj!), 3)), target_bln: per(rata(mDinilai.map((x) => x.m.tm!), 3)),
    ziyadah_bln: per(rata(zs.map((x) => x.m.z!), 3)), hari: hariPeriode(p.start_date, p.end_date), bulan,
  };
}

export function seriLaporan(periods: EvaluationPeriod[], k: KonteksLaporan): TitikLaporan[] {
  const label = labelPeriodeStat(periods);
  const perP = new Map<string, PeriodRecap[]>();
  for (const r of k.recaps) { const l = perP.get(r.period_id); if (l) l.push(r); else perP.set(r.period_id, [r]); }
  return periods.map((p, i) => ({ periode_id: p.id, label: label[i].pendek, labelPanjang: label[i].panjang, ...ringkasRekap(perP.get(p.id) || [], p, k) }))
    .filter((t) => t.n > 0);
}

/** Persen santri yang menjawab pilihan terbaik (pilihan pertama). */
export const persenOpsiTerbaik = (t: TitikLaporan | undefined, g: IsianGabung | null) => {
  if (!t || !g) return null;
  const hit = t.isian[g.kunci] || {}; const total = Object.values(hit).reduce((a, b) => a + b, 0);
  return total ? bulat((100 * (hit[g.opsi[0]] || 0)) / total, 1) : null;
};

// ------------------------------------------------------------------ halaqah & santri (periode terakhir rentang)
export interface BarisHalaqahLaporan {
  halaqah_id: number; nama: string; musammi: string; n: number; diharapkan: number;
  hafalan_juz: number | null; selisih_hafalan: number | null; murojaah_memenuhi: number | null; kehadiran: number | null;
  lancar: number | null; kelancaran: RingkasanKelancaran; form: 'terkirim' | 'belum' | '-';
  /** rentang laporan */
  kehadiran_musammi: number | null; badal: number; pertumbuhan: number | null; murojaah_rata: number | null;
  kehadiran_rentang: number | null; form_terkirim: number; form_total: number;
}
export interface SantriPerhatian { santri_id: number; nama: string; kelas: string; halaqah: string; alasan: string[] }

export function halaqahDanSantri(o: {
  periode: EvaluationPeriod; awal: EvaluationPeriod | null; k: KonteksLaporan; halaqah: HalaqahMasuk[]; anggota: AnggotaMasuk[];
  santriIds: Set<number>; forms: PeriodForm[]; riwayat: EvaluationPeriod[];
  ujianGagal: Set<number>; hadirMusammi?: Map<number, { t: number; h: number; b: number }>;
}) {
  const { periode: p, k } = o;
  const hMap = new Map(o.halaqah.map((h) => [Number(h.id), h]));
  const rsP = k.recaps.filter((r) => r.period_id === p.id);
  const rsAwal = o.awal ? k.recaps.filter((r) => r.period_id === o.awal!.id) : [];
  const harap = santriDiharapkan(p.start_date, p.end_date, o.anggota, o.halaqah, o.santriIds);
  for (const r of rsP) if (r.halaqah_id !== null && hMap.has(Number(r.halaqah_id))) harap.set(Number(r.santri_id), Number(r.halaqah_id));
  const kel = kelancaranLama(k.isian, k.recaps);
  const ulang = k.predikat.find((x) => x.ulang)?.nama;
  const bulan = bulanPeriode(p.start_date, p.end_date);
  const rekapSantri = new Map(rsP.map((r) => [Number(r.santri_id), r]));

  const baris: BarisHalaqahLaporan[] = [...new Set(harap.values())].filter((hid) => hMap.has(hid)).map((hid) => {
    const h = hMap.get(hid)!;
    const rs = rsP.filter((r) => Number(r.halaqah_id) === hid);
    const sids = new Set(rs.map((r) => Number(r.santri_id)));
    const a = ringkasRekap(rs, p, k);
    const awal = ringkasRekap(rsAwal.filter((r) => sids.has(Number(r.santri_id))), o.awal || p, k);
    const f = o.forms.find((x) => x.period_id === p.id && Number(x.halaqah_id) === hid);
    const lancarHit = kel ? a.isian[kel.kunci] || {} : {};
    const lancarN = Object.values(lancarHit).reduce((x, y) => x + y, 0);
    // rentang: santri yang dipegang (bulan terakhir) sepanjang rentang
    const idsR = new Set(o.riwayat.map((x) => x.id));
    const rsR = k.recaps.filter((r) => idsR.has(r.period_id) && sids.has(Number(r.santri_id)));
    const tumbuh = pertumbuhanSantri(rsR, o.riwayat.map((x) => x.id), k.santri, () => h.nama);
    const sesi = rsR.reduce((t, r) => t + (ada(r.kehadiran_total) ? Number(r.kehadiran_total) : 0), 0);
    const hm = o.hadirMusammi?.get(hid);
    const fR = o.forms.filter((x) => idsR.has(x.period_id) && Number(x.halaqah_id) === hid);
    const pR = new Set(k.recaps.filter((r) => idsR.has(r.period_id) && Number(r.halaqah_id) === hid).map((r) => r.period_id));
    return {
      kehadiran_musammi: hm && hm.t ? persen(hm.h, hm.t) : null, badal: hm?.b || 0,
      pertumbuhan: rata(tumbuh.filter((x) => x.awal < 30).map((x) => x.naik), 1),
      // per bulan: jumlah juz dibagi panjang periode yang berisi murojaah
      murojaah_rata: (() => {
        const xs = rsR.filter((r) => ada(r.murojaah_pages));
        const b = xs.reduce((t, r) => { const q = o.riwayat.find((x) => x.id === r.period_id)!; return t + bulanPeriode(q.start_date, q.end_date); }, 0);
        return b ? bulat(xs.reduce((t, r) => t + Number(r.murojaah_pages) / 20, 0) / b, 1) : null;
      })(),
      kehadiran_rentang: sesi ? persen(rsR.reduce((t, r) => t + (ada(r.hadir_count) ? Number(r.hadir_count) : 0), 0), sesi) : null,
      form_terkirim: fR.filter((x) => x.status === 'submitted').length, form_total: Math.max(pR.size, fR.length),
      halaqah_id: hid, nama: h.nama, musammi: h.musammi?.nama || '-', n: a.n,
      diharapkan: [...harap.values()].filter((x) => x === hid).length,
      hafalan_juz: a.hafalan_juz, selisih_hafalan: o.awal && a.hafalan_juz !== null && awal.hafalan_juz !== null ? bulat(a.hafalan_juz - awal.hafalan_juz, 1) : null,
      murojaah_memenuhi: a.murojaah_memenuhi, kehadiran: a.kehadiran,
      kelancaran: ringkasKelancaran(rsR, k.predikat),
      lancar: kel && lancarN ? persen(lancarHit[kel.opsi[0]] || 0, lancarN) : null,
      form: (f?.status === 'submitted' ? 'terkirim' : 'belum') as BarisHalaqahLaporan['form'],
    };
  }).sort((x, y) => x.nama.localeCompare(y.nama, 'id', { numeric: true }));

  // kehadiran 3 periode terakhir (untuk "turun 2 periode berturut-turut")
  const tiga = o.riwayat.filter((x) => x.end_date <= p.end_date).slice(-3);
  // turun 2 bulan berturut-turut dan total turunnya minimal 5 poin
  const hadirS = (sid: number, per: EvaluationPeriod) => {
    const r = k.recaps.find((x) => x.period_id === per.id && Number(x.santri_id) === sid);
    return r && ada(r.hadir_count) && ada(r.kehadiran_total) && Number(r.kehadiran_total) > 0 ? (100 * Number(r.hadir_count)) / Number(r.kehadiran_total) : null;
  };
  const perhatian: SantriPerhatian[] = [];
  for (const [sid, hid] of harap) {
    const s = k.santri.get(sid); if (!s) continue;
    const r = rekapSantri.get(sid);
    const al: string[] = [];
    if (!r) al.push('Belum direkap');
    else {
      const m = ukur(r, s, k.target, k.semester(p), k.aturan, bulan);
      if (!m.mj) al.push('Tidak murojaah');
      else if (m.tm && m.mj < m.tm) al.push(`Murojaah ${String(bulat(m.mj, 1)).replace('.', ',')} dari ${String(bulat(m.tm, 1)).replace('.', ',')} juz`);
      if (tiga.length === 3) {
        const [a, b, c] = tiga.map((x) => hadirS(sid, x));
        if (a !== null && b !== null && c !== null && b < a && c < b && a - c >= 5) al.push(`Kehadiran turun 2 bulan (${String(bulat(c, 0))}%)`);
      }
      if (kel) { if (jawabanIsian(r, kel) === kel.opsi[kel.opsi.length - 1]) al.push(`${kel.label}: ${kel.opsi[kel.opsi.length - 1]}`); }
      else if (ulang && r.kelancaran === ulang) al.push(`Kelancaran: ${ulang}`);
    }
    if (o.ujianGagal.has(sid)) al.push('Belum lulus ujian');
    if (al.length) perhatian.push({ santri_id: sid, nama: s.nama, kelas: kelasDari(s), halaqah: hMap.get(hid)?.nama || '-', alasan: al });
  }
  perhatian.sort((a, b) => b.alasan.length - a.alasan.length || a.halaqah.localeCompare(b.halaqah, 'id', { numeric: true }) || a.nama.localeCompare(b.nama));
  return { baris, perhatian, diharapkan: harap.size, terekap: [...harap.keys()].filter((sid) => rekapSantri.has(sid)).length };
}

// ------------------------------------------------------------------ kehadiran per bulan (absensi harian, per status)
export interface BarisHadirSantri { bulan: string; halaqah_id: number | null; marhalah?: string | null; kelas?: string | null; status: string; jumlah: number }
export interface BarisHadirMusammi { bulan: string; halaqah_id: number; total: number; hadir: number; badal: number }
export interface StatusHadir { code: string; name: string; counts_as_present?: boolean | null; sort_order?: number | null }

const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
/** Daftar bulan 'YYYY-MM' dari tanggal awal s/d akhir. */
export function daftarBulan(mulai: string, selesai: string): string[] {
  const out: string[] = []; let [y, m] = mulai.slice(0, 7).split('-').map(Number);
  const [y2, m2] = selesai.slice(0, 7).split('-').map(Number);
  while (y < y2 || (y === y2 && m <= m2)) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } }
  return out;
}
export const labelBulan = (b: string, panjang = false) => {
  const [y, m] = b.split('-').map(Number);
  return panjang ? `${BULAN_PANJANG[m - 1]} ${y}` : BULAN_PENDEK[m - 1];
};

/** Persen tiap status per bulan (dari seluruh catatan absensi bulan itu) + total setahun. */
export function kehadiranPerStatus(rows: BarisHadirSantri[], bulan: string[], cocok: (r: BarisHadirSantri) => boolean, status: StatusHadir[]) {
  const urut = [...status].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)).map((s) => s.code.toLowerCase());
  const per = new Map<string, Record<string, number>>(); const total: Record<string, number> = {};
  for (const r of rows) {
    if (!bulan.includes(r.bulan) || !cocok(r)) continue;
    const k = r.status.toLowerCase(); const x = per.get(r.bulan) || {}; x[k] = (x[k] || 0) + r.jumlah; per.set(r.bulan, x);
    total[k] = (total[k] || 0) + r.jumlah;
  }
  const titik = bulan.filter((b) => per.has(b)).map((b) => {
    const x = per.get(b)!; const n = Object.values(x).reduce((a, c) => a + c, 0);
    return { bulan: b, label: labelBulan(b), labelPanjang: labelBulan(b, true), n, ...Object.fromEntries(urut.map((s) => [s, n ? bulat((100 * (x[s] || 0)) / n, 1) : null])) } as Record<string, number | string | null> & { bulan: string; label: string; labelPanjang: string; n: number };
  });
  return { titik, total, urut };
}

/** Persen hadir musammi' (bukan badal) per bulan; total per halaqah untuk rentang. */
export function kehadiranMusammiBulanan(rows: BarisHadirMusammi[], bulan: string[], halaqahIds: Set<number>) {
  const per = new Map<string, { t: number; h: number }>(); const perH = new Map<number, { t: number; h: number; b: number }>();
  for (const r of rows) {
    if (!bulan.includes(r.bulan) || !halaqahIds.has(Number(r.halaqah_id))) continue;
    const x = per.get(r.bulan) || { t: 0, h: 0 }; x.t += r.total; x.h += r.hadir; per.set(r.bulan, x);
    const y = perH.get(Number(r.halaqah_id)) || { t: 0, h: 0, b: 0 }; y.t += r.total; y.h += r.hadir; y.b += r.badal; perH.set(Number(r.halaqah_id), y);
  }
  return {
    titik: bulan.filter((b) => per.has(b)).map((b) => ({ bulan: b, label: labelBulan(b), labelPanjang: labelBulan(b, true), n: 0, hadir: persen(per.get(b)!.h, per.get(b)!.t) })),
    perHalaqah: perH,
  };
}

// ------------------------------------------------------------------ hafalan: sebaran, khatam, pertumbuhan
export const RENTANG_JUZ = [
  { label: '0–5 juz', min: 0, maks: 5 }, { label: '5–10 juz', min: 5, maks: 10 }, { label: '10–20 juz', min: 10, maks: 20 },
  { label: '20–29 juz', min: 20, maks: 30 }, { label: '30 juz', min: 30, maks: Infinity },
];
export function sebaranHafalan(recaps: PeriodRecap[], periodeId: string) {
  const hit = RENTANG_JUZ.map(() => 0);
  for (const r of recaps) {
    if (r.period_id !== periodeId || !ada(r.total_juz)) continue;
    const j = Number(r.total_juz); const i = RENTANG_JUZ.findIndex((x) => j >= x.min && j < x.maks); if (i >= 0) hit[i]++;
  }
  return hit;
}
export interface PertumbuhanSantri { santri_id: number; nama: string; kelas: string; halaqah: string; awal: number; akhir: number; naik: number; khatam: boolean }
/** Pertumbuhan hafalan per santri: total juz rekap pertama vs terakhir di rentang. */
export function pertumbuhanSantri(recaps: PeriodRecap[], urutPeriode: string[], santri: Map<number, SantriMasuk>, namaHalaqah: (id: number | null) => string): PertumbuhanSantri[] {
  const posisi = new Map(urutPeriode.map((id, i) => [id, i]));
  const per = new Map<number, { a: PeriodRecap; z: PeriodRecap }>();
  for (const r of recaps) {
    if (!ada(r.total_juz) || !posisi.has(r.period_id)) continue;
    const sid = Number(r.santri_id); const x = per.get(sid);
    if (!x) { per.set(sid, { a: r, z: r }); continue; }
    if (posisi.get(r.period_id)! < posisi.get(x.a.period_id)!) x.a = r;
    if (posisi.get(r.period_id)! > posisi.get(x.z.period_id)!) x.z = r;
  }
  const out: PertumbuhanSantri[] = [];
  for (const [sid, { a, z }] of per) {
    const s = santri.get(sid); if (!s || a === z) continue;
    const awal = Number(a.total_juz), akhir = Number(z.total_juz);
    // data tidak wajar (awal 0 karena rekap kosong, atau lebih dari 30 juz) tidak dihitung
    if (awal <= 0 || akhir > 30 || awal > 30) continue;
    out.push({ santri_id: sid, nama: s.nama, kelas: kelasDari(s), halaqah: namaHalaqah(z.halaqah_id === null ? null : Number(z.halaqah_id)), awal, akhir, naik: bulat(akhir - awal, 1), khatam: awal < 30 && akhir >= 30 });
  }
  return out;
}

// ------------------------------------------------------------------ data siap tampil (halaman & PDF)
export interface TitikBulan { bulan: string; label: string; labelPanjang: string; n: number; [k: string]: number | string | null }
export interface DataLaporan {
  titik: TitikLaporan[]; isian: IsianGabung[]; baris: BarisHalaqahLaporan[]; perhatian: SantriPerhatian[];
  hadir: { titik: TitikBulan[]; total: Record<string, number>; status: { code: string; name: string }[] };
  hadirMusammi: TitikBulan[];
  sebaran: { awal: number[] | null; akhir: number[]; labelAwal: string | null; labelAkhir: string };
  tumbuh: PertumbuhanSantri[];
  ujian: { bulanan: { label: string; rata: number | null; lulus: number | null; n: number }[]; semester: { label: string; rata: number | null; lulus: number | null; n: number }[] };
  diharapkan: number; terekap: number; labelAwal: string | null; formBelum: number;
  /** isian lama yang masih jadi sumber kelancaran (belum dihubungkan); null = kelancaran baru */
  lama: IsianGabung | null;
  /** isian lama sudah dipindah ke kelancaran: tidak diulang di bagian Isian santri */
  isianDipindah: string | null;
}
/** Kelancaran rendah di daftar perhatian: predikat diulang, atau pilihan terendah isian lama. */
export const alasanKelancaran = (d: DataLaporan): string | null => {
  if (d.lama) return `${d.lama.label}: ${d.lama.opsi[d.lama.opsi.length - 1]}`;
  return d.perhatian.flatMap((s) => s.alasan).find((a) => a.startsWith('Kelancaran: ')) || null;
};

/** Maksimal 5 hal "Perlu tindakan" (ringkasan & PDF). `ke` = id bagian halaman. */
export function hitungTindakan(d: DataLaporan) {
  const rendah = alasanKelancaran(d);
  const n = (fn: (a: string) => boolean) => d.perhatian.filter((s) => s.alasan.some(fn)).length;
  return [
    { n: n((a) => a.startsWith('Murojaah') || a === 'Tidak murojaah'), teks: 'santri murojaahnya di bawah target atau tidak murojaah', ke: 'perhatian' },
    { n: n((a) => a === 'Belum direkap'), teks: 'santri belum direkap', ke: 'perhatian' },
    { n: d.formBelum, teks: 'form halaqah belum terkirim', ke: 'musammi' },
    { n: n((a) => a.startsWith('Kehadiran turun')), teks: 'santri kehadirannya turun 2 bulan berturut-turut', ke: 'perhatian' },
    { n: n((a) => a === 'Belum lulus ujian'), teks: 'santri belum lulus ujian bulanan terakhir', ke: 'perhatian' },
    ...(rendah ? [{ n: n((a) => a === rendah), teks: `santri ${rendah.split(': ')[0].toLowerCase()} "${rendah.split(': ')[1]}"`, ke: 'perhatian' }] : []),
  ].filter((x) => x.n > 0).slice(0, 5);
}

/** Catatan cara menghitung (halaman & PDF). */
export const catatanLaporan = (): string[] => [
  'Angka tiap periode adalah angka Rekap Periode apa adanya. Grafik murojaah dan ziyadah disetarakan per bulan: satu bulan penuh dihitung 1, sisa hari dibagi 30. Hanya halaqah utama; halaqah santri menurut rekap periode itu.',
  'Hafalan = total juz di rekap. Pertumbuhan = total juz rekap terakhir dikurangi rekap pertama di rentang; rekap 0 juz atau lebih dari 30 juz tidak dihitung.',
  'Ziyadah tidak wajib: rata-rata halaman dihitung di antara santri yang ziyadah saja, dan santri yang belum ziyadah tidak dianggap bermasalah.',
  'Murojaah wajib: target per santri mengikuti aturan murojaah lembaga (berdasarkan total hafalan) dan panjang periode: target bulanan x panjang periode. Santri di bawah target atau tidak murojaah masuk daftar perhatian.',
  'Kelancaran: rata-rata nilai predikat semua setoran santri (ziyadah dan murojaah) dalam periode itu; halaqah mode rekap memakai kelancaran yang dipilih musammi\'.',
  'Kehadiran santri per status dan kehadiran musammi\' dihitung dari absensi harian; sesi musammi\' yang digantikan badal tidak dihitung hadir. Kehadiran per kelas memakai Σ hadir ÷ Σ sesi di rekap.',
  'Ujian: nilai terbaik tiap santri per ujian; lulus bila nilai mencapai batas lulus di Pengaturan Nilai.',
  'Isian pilihan yang labelnya sama (beda huruf besar/kecil) digabung. Kelas dengan kurang dari 3 santri terekap tidak digambar.',
];
