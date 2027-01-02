/**
 * Paket 32 · Tab Statistik di Progres Evaluasi (pengganti StatistikPerkembangan lama).
 * Rumus ada di lib/statistikEvaluasi.ts (sama dengan Laporan Lembaga). Tampilan:
 *  - Grafik gabungan (mode Juz: angka asli + garis target; mode Persen: semua ukuran 0–100), legenda bisa diketuk;
 *  - Capaian target hafalan & murojaah (mode Juz/Persen), Ziyadah per santri, Perbandingan halaqah;
 *  - Isian santri: komposisi jawaban per bulan.
 * Semua grafik punya menu ⋮ → Unduh grafik (PNG).
 */
import { bulanPeriode, teksAsliPeriode } from '../../../lib/bulanPeriode';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Area, Bar, BarChart, CartesianGrid, ComposedChart, LabelList, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { Download, MoreVertical } from 'lucide-react';
import html2canvas from 'html2canvas';
import { useSupabaseData, useDataBerat } from '../../../hooks/useSupabaseData';
import { normalizeRole } from '../../../lib/permissions';
import { bacaAturanMurojaah, type SantriMasuk } from '../../../lib/analisisMudir';
import {
  isianPilihan, periodeTahun, perbandinganHalaqah, persenTerbaik, saringRekap, statistikPerPeriode,
  type BarisHalaqahStatistik, type FilterStatistik, type IsianPilihan, type TitikStatistik,
} from '../../../lib/statistikEvaluasi';

export const HIJAU = '#4a7fd6'; export const ORANYE = '#e9844a'; export const AQUA = '#2a9d8a'; const BIRU = '#6a95dc';
export const WARNA_ISIAN = ['#e0a63a', '#8a78e0', '#e48aae', '#4a7fd6', '#e0605f'];
export const RAMP_OPSI = ['#3f6fc0', '#7ea8e8', '#bfd4f5', '#e2ebfa'];
export const TINTA = '#0f172a'; const TINTA2 = '#737373'; const KISI = '#f0f0f0';
export const fmt = (v: number | null | undefined, d = 1) => (v === null || v === undefined ? '-' : Number(v).toLocaleString('id-ID', { maximumFractionDigits: d }));
export type Mode = 'juz' | 'persen';
const KUNCI_MODE = 'lq.statistik.mode';

// ------------------------------------------------------------------ kerangka kartu + unduh PNG
export const KartuGrafik: React.FC<{ judul: string; sub?: string; aksi?: React.ReactNode; children: React.ReactNode }> = ({ judul, sub, aksi, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [buka, setBuka] = useState(false);
  useEffect(() => {
    if (!buka) return;
    const tutup = (e: MouseEvent) => { if (ref.current && !ref.current.querySelector('[data-menu]')?.contains(e.target as Node)) setBuka(false); };
    document.addEventListener('mousedown', tutup);
    return () => document.removeEventListener('mousedown', tutup);
  }, [buka]);
  const unduh = async () => {
    setBuka(false);
    if (!ref.current) return;
    try {
      const kanvas = await html2canvas(ref.current, { backgroundColor: '#ffffff', scale: 2, ignoreElements: (el) => el.hasAttribute('data-html2canvas-ignore') });
      const a = document.createElement('a');
      a.download = `${judul.replace(/[^\p{L}\p{N}]+/gu, '_')}.png`;
      a.href = kanvas.toDataURL('image/png');
      a.click();
    } catch (e) { console.error('Gagal mengunduh grafik', e); }
  };
  return (
    <section ref={ref} className="card flex h-full flex-col p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h3 className="judul-bagian">{judul}</h3>{sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}</div>
        <div className="flex shrink-0 items-center gap-1" data-html2canvas-ignore="true">
          {aksi}
          <div className="relative" data-menu>
            <button type="button" className="btn-icon" aria-label={`Opsi grafik ${judul}`} aria-expanded={buka} onClick={() => setBuka((v) => !v)}><MoreVertical size={16} /></button>
            {buka && (
              <div className="absolute right-0 top-9 z-20 w-48 rounded-lg border border-slate-200 bg-white py-1 text-sm text-slate-700 shadow-lg">
                <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50" onClick={unduh}><Download size={15} /> Unduh grafik (PNG)</button>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-1 flex-col justify-end">{children}</div>
    </section>
  );
};

export const TombolMode: React.FC<{ mode: Mode; ubah: (m: Mode) => void }> = ({ mode, ubah }) => (
  <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs" role="group" aria-label="Satuan grafik">
    {(['juz', 'persen'] as const).map((m) => (
      <button key={m} type="button" aria-pressed={mode === m} onClick={() => ubah(m)}
        className={`rounded px-3 py-1 ${mode === m ? 'bg-white font-semibold text-slate-900 ring-1 ring-slate-200' : 'text-slate-500'}`}>{m === 'juz' ? 'Juz' : 'Persen'}</button>
    ))}
  </div>
);

export interface TitikLabel { /** baris tambahan di tooltip, mis. angka asli periode */ asli?: string; label: string; labelPanjang: string; n: number }
export interface Seri { kunci: string; nama: string; warna: string; putus?: boolean; satuan: string }

export const Legenda: React.FC<{ seri: Seri[]; sembunyi?: Set<string>; ketuk?: (k: string) => void }> = ({ seri, sembunyi, ketuk }) => (
  <div className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-2">
    {seri.map((s) => {
      const off = sembunyi?.has(s.kunci);
      const isi = (
        <>
          <svg width="18" height="6" aria-hidden="true"><line x1="0" x2="18" y1="3" y2="3" stroke={off ? '#d4d4d4' : s.warna} strokeWidth={s.putus ? 2 : 2.5} strokeDasharray={s.putus ? '4 3' : undefined} strokeLinecap="round" /></svg>
          <span className={off ? 'text-slate-400 line-through' : 'text-slate-700'}>{s.nama}</span>
        </>
      );
      return ketuk && !s.putus
        ? <button key={s.kunci} type="button" aria-pressed={!off} onClick={() => ketuk(s.kunci)} className="inline-flex items-center gap-1.5 text-xs">{isi}</button>
        : <span key={s.kunci} className="inline-flex items-center gap-1.5 text-xs">{isi}</span>;
    })}
  </div>
);

export const TooltipIsi: React.FC<{ active?: boolean; label?: string; payload?: { type?: string; dataKey?: string | number; value?: number | null; color?: string; name?: string }[]; seri: Seri[]; titik: TitikLabel[] }> = ({ active, label, payload, seri, titik }) => {
  if (!active || !payload?.length) return null;
  const t = titik.find((x) => x.label === label);
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 shadow-lg">
      <div className="mb-1 font-semibold text-slate-900">{t?.labelPanjang || label}</div>
      {payload.filter((p) => p.type !== 'none' && p.value !== null && p.value !== undefined).map((p) => {
        const s = seri.find((x) => x.kunci === p.dataKey);
        return (
          <div key={String(p.dataKey)} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: s?.warna || p.color }} />{s?.nama || p.name}</span>
            <b className="tabular-nums">{fmt(p.value)}{s?.satuan}</b>
          </div>
        );
      })}
      {t?.asli && <div className="mt-1 text-slate-600">{t.asli}</div>}
      {t && t.n > 0 && <div className="mt-1 text-slate-500">{t.n} santri terekap</div>}
    </div>
  );
};

export const Garis: React.FC<{ data: Record<string, unknown>[]; seri: Seri[]; sembunyi?: Set<string>; maks: number; satuan: string; titik: TitikLabel[]; tinggi?: number; labelUjung?: boolean; min?: number }> = ({ data, seri, sembunyi, maks, satuan, titik, tinggi = 300, labelUjung = true, min = 0 }) => {
  const tampil = seri.filter((s) => !sembunyi?.has(s.kunci));
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const idA = (k: string) => `ga-${uid}-${k.replace(/[^a-zA-Z0-9]/g, '_')}`;
  const bayang = tampil.filter((s) => !s.putus).length <= 4;
  // Label angka di ujung garis: geser yang berdekatan agar tidak bertumpuk
  const ujung = data[data.length - 1] || {};
  const geser = new Map<string, number>();
  const urutUjung = tampil.filter((s) => !s.putus && typeof ujung[s.kunci] === 'number')
    .map((s) => ({ k: s.kunci, v: ujung[s.kunci] as number })).sort((x, y) => y.v - x.v);
  const pxPerSatuan = (tinggi - 60) / (maks - min);
  let yLalu = -Infinity;
  for (const u of urutUjung) {
    const y = -(u.v - min) * pxPerSatuan;
    const yBaru = Math.max(y, yLalu + 13);
    geser.set(u.k, yBaru - y); yLalu = yBaru;
  }
  // label paling bawah tidak menimpa nama bulan: dorong susunan ke atas
  let batas = 0;
  for (const u of [...urutUjung].reverse()) {
    const asal = -(u.v - min) * pxPerSatuan; const y = Math.min(asal + (geser.get(u.k) || 0), batas);
    geser.set(u.k, y - asal); batas = y - 13;
  }
  return (
    <div style={{ height: tinggi }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 22, right: 44, bottom: 0, left: 0 }}>
          <defs>{tampil.map((s) => (
            <linearGradient key={s.kunci} id={idA(s.kunci)} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={s.warna} stopOpacity={0.12} /><stop offset="100%" stopColor={s.warna} stopOpacity={0} /></linearGradient>
          ))}</defs>
          <CartesianGrid vertical={false} stroke={KISI} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: TINTA2 }} axisLine={{ stroke: '#d4d4d4' }} tickLine={false} />
          <YAxis domain={[min, maks]} allowDataOverflow={min > 0} tick={{ fontSize: 11, fill: '#a1a1a1' }} axisLine={false} tickLine={false} width={44}
            tickFormatter={(v: number) => `${fmt(v, 0)}`} label={{ value: satuan, position: 'top', offset: 12, fontSize: 10, fill: '#a1a1a1' }} />
          <Tooltip content={<TooltipIsi seri={seri} titik={titik} />} cursor={{ stroke: '#a1a1a1', strokeDasharray: '2 3' }} />
          {bayang && tampil.filter((s) => !s.putus).map((s) => (
            <Area key={`a-${s.kunci}`} type="monotone" dataKey={s.kunci} stroke="none" fill={`url(#${idA(s.kunci)})`} connectNulls isAnimationActive={false} legendType="none" tooltipType="none" activeDot={false} />
          ))}
          {tampil.map((s) => (
            <Line key={s.kunci} type="monotone" dataKey={s.kunci} name={s.nama} stroke={s.warna} connectNulls
              strokeWidth={s.putus ? 1.5 : 2} strokeDasharray={s.putus ? '5 5' : undefined} strokeOpacity={s.putus ? 0.6 : 1}
              dot={s.putus ? false : { r: 2.5, fill: s.warna, strokeWidth: 0 }} activeDot={s.putus ? false : { r: 5, fill: '#fff', stroke: s.warna, strokeWidth: 2.5 }} isAnimationActive={false}>
              {!s.putus && labelUjung && (
                <LabelList dataKey={s.kunci} content={(p: { x?: number | string; y?: number | string; value?: unknown; index?: number }) => (
                  p.index === data.length - 1 && p.value !== null && p.value !== undefined
                    ? <text x={Number(p.x) + 8} y={Number(p.y) + 4 + (geser.get(s.kunci) || 0)} fontSize={11.5} fontWeight={600} fill={TINTA}>{fmt(Number(p.value))}</text>
                    : null
                )} />
              )}
            </Line>
          ))}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
};

// ------------------------------------------------------------------ halaman
export interface PropsStatistik {
  periodeId: string; marhalah: string; kelas: string; halaqah: string; cari: string;
}

const TabStatistik: React.FC<PropsStatistik> = ({ periodeId, marhalah, kelas, halaqah: filterHalaqah, cari }) => {
  useDataBerat();
  const {
    evaluationPeriods, periodRecaps, periodFormFields, santri, allSantri, classTargets, appSettings, halaqahSemua, selectedAcademicYear, userProfile,
  } = useSupabaseData();
  const [mode, setModeState] = useState<Mode>(() => { try { return (localStorage.getItem(KUNCI_MODE) as Mode) || 'juz'; } catch { return 'juz'; } });
  const setMode = (m: Mode) => { setModeState(m); try { localStorage.setItem(KUNCI_MODE, m); } catch { /* penyimpanan tidak tersedia */ } };
  const [sembunyi, setSembunyi] = useState<Set<string> | null>(null);
  const [ukuranHalaqah, setUkuranHalaqah] = useState('capaian_murojaah');
  const [halaqahKecil, setHalaqahKecil] = useState(false);

  const role = normalizeRole(userProfile?.role);
  const semester = selectedAcademicYear?.active_semester || 'Ganjil';
  const periods = useMemo(() => periodeTahun(evaluationPeriods || [], selectedAcademicYear?.id), [evaluationPeriods, selectedAcademicYear?.id]);
  const petaSantri = useMemo(() => {
    const m = new Map<number, SantriMasuk>();
    for (const s of [...(allSantri || []), ...(santri || [])]) {
      m.set(Number(s.id), { id: s.id, nama: s.nama, kelas: s.kelas, marhalah: s.marhalah, kelas_id: s.kelas_id ?? null, marhalah_id: s.marhalah_id ?? null });
    }
    return m;
  }, [allSantri, santri]);
  const halaqahSaya = useMemo(() => new Set((halaqahSemua || [])
    .filter((h) => h.musammi?.user_id && h.musammi.user_id === userProfile?.id).map((h) => Number(h.id))), [halaqahSemua, userProfile?.id]);
  const filter: FilterStatistik = { marhalah, kelas, halaqah: filterHalaqah, cari };
  const idPeriode = useMemo(() => new Set(periods.map((p) => p.id)), [periods]);
  const recaps = useMemo(() => saringRekap((periodRecaps || []).filter((r) => idPeriode.has(r.period_id)), petaSantri, filter,
    role === 'musammi' ? (_s, hid) => hid !== null && halaqahSaya.has(hid) : undefined),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [periodRecaps, idPeriode, petaSantri, marhalah, kelas, filterHalaqah, cari, role, halaqahSaya]);
  const isian = useMemo(() => isianPilihan(periodFormFields || [], recaps), [periodFormFields, recaps]);
  const aturan = useMemo(() => bacaAturanMurojaah(appSettings.find((s) => s.key === 'TARGET_MUROJAAH_GLOBAL')?.value), [appSettings]);
  const target = classTargets || [];
  const titik = useMemo(() => statistikPerPeriode({ periods, recaps, santri: petaSantri, target, semester, aturan, isian }),
    [periods, recaps, petaSantri, target, semester, aturan, isian]);

  const periodeAktif = periods.find((p) => p.id === periodeId && titik.some((t) => t.periode_id === p.id))
    || periods.find((p) => p.id === titik[titik.length - 1]?.periode_id);
  const titikAktif = titik.find((t) => t.periode_id === periodeAktif?.id);
  const namaHalaqah = useMemo(() => new Map((halaqahSemua || []).map((h) => [Number(h.id), h.nama] as const)), [halaqahSemua]);
  const barisHalaqah = useMemo(() => perbandinganHalaqah({ periode: periodeAktif, recaps, santri: petaSantri, target, semester, aturan, isian, namaHalaqah }),
    [periodeAktif, recaps, petaSantri, target, semester, aturan, isian, namaHalaqah]);

  // ----- seri persen (grafik gabungan)
  const seriPersen: Seri[] = useMemo(() => [
    { kunci: 'capaian_hafalan', nama: 'Capaian hafalan', warna: HIJAU, satuan: '%' },
    { kunci: 'capaian_murojaah', nama: 'Capaian murojaah', warna: ORANYE, satuan: '%' },
    { kunci: 'kehadiran', nama: 'Kehadiran', warna: AQUA, satuan: '%' },
    ...isian.map((f, i) => ({ kunci: `isian_${f.id}`, nama: `${f.label}: ${f.opsi[0] || ''}`, warna: WARNA_ISIAN[i % WARNA_ISIAN.length], satuan: '%' })),
  ], [isian]);
  const sembunyiAktif = sembunyi ?? new Set(seriPersen.slice(6).map((s) => s.kunci));
  const dataPersen = titik.map((t) => ({
    label: t.label, capaian_hafalan: t.capaian_hafalan, capaian_murojaah: t.capaian_murojaah, kehadiran: t.kehadiran,
    ...Object.fromEntries(isian.map((f) => [`isian_${f.id}`, persenTerbaik(t, f)])),
  }));
  const seriJuz: Seri[] = [
    { kunci: 'hafalan_juz', nama: 'Rata-rata hafalan', warna: HIJAU, satuan: ' juz' },
    { kunci: 'target_hafalan', nama: 'Target hafalan', warna: HIJAU, putus: true, satuan: ' juz' },
    { kunci: 'murojaah_juz', nama: 'Murojaah per bulan', warna: ORANYE, satuan: ' juz' },
    { kunci: 'target_murojaah', nama: 'Target murojaah', warna: ORANYE, putus: true, satuan: ' juz' },
  ];
  const dataJuz = titik.map((t) => ({ label: t.label, hafalan_juz: t.hafalan_juz, target_hafalan: t.target_hafalan, murojaah_juz: t.murojaah_bln, target_murojaah: t.target_bln }));
  const ketuk = (k: string) => setSembunyi(() => { const s = new Set(sembunyiAktif); if (s.has(k)) s.delete(k); else s.add(k); return s; });

  if (!titik.length) {
    return <div className="card p-8 text-center text-sm text-slate-500">Belum ada rekap periode pada tahun ajaran ini untuk filter yang dipilih.</div>;
  }
  const akhir = titik[titik.length - 1];
  const panjang = (id: string) => { const p = periods.find((x) => x.id === id); return p ? bulanPeriode(p.start_date, p.end_date) : 1; };
  const titikMj = titik.map((t) => ({ ...t, asli: teksAsliPeriode(t.murojaah_juz, t.target_murojaah, 'juz murojaah', t.hari, panjang(t.periode_id)) }));
  const nSub = (n: number, apa = 'santri terekap') => `${n} ${apa} bulan ${akhir.label}`;

  // ----- ukuran perbandingan halaqah
  const UKURAN: { kunci: string; nama: string; satuan: string; maks: number; ambil: (b: BarisHalaqahStatistik) => number | null; lembaga: number | null }[] = [
    { kunci: 'capaian_murojaah', nama: 'Capaian murojaah', satuan: '%', maks: 100, ambil: (b) => b.capaian_murojaah, lembaga: titikAktif?.capaian_murojaah ?? null },
    { kunci: 'capaian_hafalan', nama: 'Capaian hafalan', satuan: '%', maks: 100, ambil: (b) => b.capaian_hafalan, lembaga: titikAktif?.capaian_hafalan ?? null },
    { kunci: 'ziyadah', nama: 'Ziyadah per santri', satuan: ' hal', maks: 0, ambil: (b) => b.ziyadah, lembaga: titikAktif?.ziyadah ?? null },
    { kunci: 'kehadiran', nama: 'Kehadiran', satuan: '%', maks: 100, ambil: (b) => b.kehadiran, lembaga: titikAktif?.kehadiran ?? null },
    ...isian.map((f) => ({ kunci: `isian_${f.id}`, nama: `${f.label}: ${f.opsi[0] || ''}`, satuan: '%', maks: 100, ambil: (b: BarisHalaqahStatistik) => b.isian[f.id] ?? null, lembaga: titikAktif ? persenTerbaik(titikAktif, f) : null })),
  ];
  const uk = UKURAN.find((u) => u.kunci === ukuranHalaqah) || UKURAN[0];
  const dataHalaqah = barisHalaqah.filter((b) => halaqahKecil || b.n >= 3).map((b) => ({ nama: b.nama, nilai: uk.ambil(b), n: b.n }))
    .filter((b) => b.nilai !== null).sort((a, b) => (b.nilai as number) - (a.nilai as number));
  const kecilTersembunyi = barisHalaqah.filter((b) => b.n < 3).length;

  const komposisi = (f: IsianPilihan) => titik.filter((t) => Object.keys(t.isian[f.id] || {}).length).map((t) => {
    const hit: Record<string, number> = t.isian[f.id] || {}; const total = Object.values(hit).reduce((a: number, b: number) => a + b, 0);
    return { label: t.label, total, ...Object.fromEntries(f.opsi.map((o) => [o, total ? Math.round((1000 * (hit[o] || 0)) / total) / 10 : 0])) };
  });

  return (
    <div className="space-y-5">
      <KartuGrafik judul="Grafik gabungan"
        sub={mode === 'juz' ? 'Juz · murojaah disetarakan per bulan · garis putus-putus = target' : 'Semua ukuran dalam persen · satu sumbu 0–100 · ketuk nama di legenda untuk menampilkan/menyembunyikan'}
        aksi={<TombolMode mode={mode} ubah={setMode} />}>
        {mode === 'juz'
          ? (<><Garis data={dataJuz} seri={seriJuz} maks={30} satuan="juz" titik={titikMj} /><Legenda seri={seriJuz} /></>)
          : (<><Garis data={dataPersen} seri={seriPersen} sembunyi={sembunyiAktif} maks={100} satuan="%" titik={titik} /><Legenda seri={seriPersen} sembunyi={sembunyiAktif} ketuk={ketuk} /></>)}
      </KartuGrafik>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <KartuGrafik judul="Capaian target hafalan" aksi={<TombolMode mode={mode} ubah={setMode} />}
          sub={mode === 'juz' ? `Rata-rata total juz · garis putus = target kelas · ${nSub(akhir.n_hafalan)}` : `Rata-rata capaian per santri (maks. 100%) · ${nSub(akhir.n_hafalan)}`}>
          {mode === 'juz'
            ? <Garis tinggi={240} data={dataJuz} seri={seriJuz.slice(0, 2)} maks={30} satuan="juz" titik={titik} />
            : <Garis tinggi={240} data={dataPersen} seri={seriPersen.slice(0, 1)} maks={100} satuan="%" titik={titik} />}
        </KartuGrafik>
        <KartuGrafik judul="Capaian target murojaah" aksi={<TombolMode mode={mode} ubah={setMode} />}
          sub={mode === 'juz' ? `Juz per bulan · garis putus = target aturan murojaah · ${nSub(akhir.n_murojaah, 'santri')}` : `Rata-rata capaian per santri (maks. 100%) · ${nSub(akhir.n_murojaah, 'santri')}`}>
          {mode === 'juz'
            ? <Garis tinggi={240} data={dataJuz} seri={seriJuz.slice(2)} maks={Math.max(25, Math.ceil(Math.max(...titik.map((t) => Math.max(t.murojaah_bln || 0, t.target_bln || 0))) / 5) * 5)} satuan="juz" titik={titikMj} />
            : <Garis tinggi={240} data={dataPersen} seri={seriPersen.slice(1, 2)} maks={100} satuan="%" titik={titik} />}
        </KartuGrafik>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <KartuGrafik judul="Ziyadah per santri" sub={`Halaman, disetarakan per bulan · ${nSub(akhir.n_ziyadah, 'santri ziyadah')} (termasuk yang 0)`}>
          <div style={{ height: 240 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={titik} margin={{ top: 22, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={KISI} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: TINTA2 }} axisLine={{ stroke: '#d4d4d4' }} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#a1a1a1' }} axisLine={false} tickLine={false} width={44} label={{ value: 'hal', position: 'top', offset: 12, fontSize: 10, fill: '#a1a1a1' }} />
                <Tooltip cursor={{ fill: '#f5f5f5' }} formatter={(v: number) => [`${fmt(v)} hal`, 'Ziyadah per santri']}
                  labelFormatter={(l: string) => titik.find((t) => t.label === l)?.labelPanjang || l} />
                <Bar dataKey="ziyadah_bln" fill={BIRU} radius={[4, 4, 0, 0]} maxBarSize={44} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </KartuGrafik>

        <KartuGrafik judul={`Perbandingan halaqah · ${titikAktif?.label || ''}`}
          sub={`Urut dari tertinggi${uk.lembaga !== null ? ` · garis putus = lembaga ${fmt(uk.lembaga)}${uk.satuan}` : ''}`}
          aksi={(
            <select className="kontrol !w-48" aria-label="Ukuran perbandingan halaqah" value={uk.kunci} onChange={(e) => setUkuranHalaqah(e.target.value)}>
              {UKURAN.map((u) => <option key={u.kunci} value={u.kunci}>{u.nama}</option>)}
            </select>
          )}>
          {dataHalaqah.length ? (
            <div style={{ height: Math.max(160, dataHalaqah.length * 18 + 40) }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dataHalaqah} layout="vertical" margin={{ top: 4, right: 36, bottom: 0, left: 0 }}>
                  <CartesianGrid horizontal={false} stroke={KISI} />
                  <XAxis type="number" domain={uk.maks ? [0, uk.maks] : [0, 'auto']} tick={{ fontSize: 10, fill: '#a1a1a1' }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="nama" width={72} tick={{ fontSize: 10, fill: TINTA }} axisLine={false} tickLine={false} interval={0} />
                  <Tooltip cursor={{ fill: '#f8fafc' }} formatter={(v: number, _n: string, p: { payload?: { n?: number } }) => [`${fmt(v)}${uk.satuan} · ${p.payload?.n ?? 0} santri`, uk.nama]} />
                  {uk.lembaga !== null && <ReferenceLine x={uk.lembaga} stroke={TINTA} strokeDasharray="4 3" />}
                  <Bar dataKey="nilai" fill={ORANYE} radius={[0, 3, 3, 0]} barSize={11} isAnimationActive={false}>
                    <LabelList dataKey="nilai" position="right" fontSize={10} fill={TINTA2} formatter={(v: number) => fmt(v, 0)} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="py-8 text-center text-sm text-slate-500">Belum ada data untuk ukuran ini.</p>}
          {kecilTersembunyi > 0 && (
            <button type="button" className="mt-2 text-xs text-blue-700" data-html2canvas-ignore="true" onClick={() => setHalaqahKecil((v) => !v)}>
              {halaqahKecil ? 'Sembunyikan' : 'Tampilkan'} {kecilTersembunyi} halaqah dengan kurang dari 3 santri terekap
            </button>
          )}
        </KartuGrafik>
      </div>

      {isian.length > 0 && <h3 className="judul-bagian pt-1">Isian santri</h3>}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {isian.map((f) => {
          const data = komposisi(f);
          const terakhir = data[data.length - 1] as Record<string, number | string> | undefined;
          return (
            <KartuGrafik key={f.id} judul={f.label}
              sub={`Komposisi jawaban per bulan${terakhir ? ` · ${terakhir.total} santri dijawab bulan ${terakhir.label}` : ''}`}
              aksi={terakhir ? <span className="text-sm text-slate-700"><b className="tabular-nums">{fmt(Number(terakhir[f.opsi[0]]), 0)}%</b> {f.opsi[0]} · {terakhir.label}</span> : null}>
              <div style={{ height: 210 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid vertical={false} stroke={KISI} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: TINTA2 }} axisLine={{ stroke: '#d4d4d4' }} tickLine={false} />
                    <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tick={{ fontSize: 11, fill: '#a1a1a1' }} axisLine={false} tickLine={false} width={44} tickFormatter={(v: number) => `${v}%`} />
                    <Tooltip cursor={{ fill: '#f8fafc' }} formatter={(v: number, n: string) => [`${fmt(v)}%`, n]} />
                    {f.opsi.map((o, i) => (
                      <Bar key={o} dataKey={o} stackId="a" fill={RAMP_OPSI[Math.min(i, RAMP_OPSI.length - 1)]} stroke="#fff" strokeWidth={1}
                        radius={i === f.opsi.length - 1 ? [3, 3, 0, 0] : undefined} maxBarSize={48} isAnimationActive={false} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-600">
                {f.opsi.map((o, i) => <span key={o} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: RAMP_OPSI[Math.min(i, RAMP_OPSI.length - 1)] }} />{o}</span>)}
              </div>
            </KartuGrafik>
          );
        })}
      </div>
    </div>
  );
};

export default TabStatistik;
